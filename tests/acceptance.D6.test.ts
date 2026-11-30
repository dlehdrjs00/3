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
 *  7단계(검수 추가): E1 — 반사실 지목 반례 M6·M7·M11·M13 의 첫 지목·첫 고칠 것 [배우, 박]과 '이 행동을 빼면 … 통과'를 simulate 로 독립 확인,
 *   E2 — T2(집게 3레일·1열)는 '맞는 자리' 없이 '…도 지금 자리로는 맞지 않음(… 장치 IoU …)', 수치 = 못을 집게로 옮긴 계획의 8박 장치 IoU
 *  8단계(검수 추가): G1·G2·G4·G5·G6 — 7단계 검토관 반례 I5·U6·X1·T1-위상1·R2a(+ G3 O3, G5 (2) U8)의 첫 고칠 것 [배우, 박]과 처방 문구,
 *   그 처방대로 고친 계획(행동을 빼거나·옮겨 걸고 위상 조정·다른 부위 줄까지)을 처음부터 돌린 simulate 로 성공(또는 첫 실패가 뒤로 감)인지 확인
 *  8단계 보완(검수 2회차 추가): 처방 따라하기 검증의 막는 결함 B1(의심 처방이 교대를 앞둔 장치를 빼라고 함 — 81068)·B2(멈춘 바퀴 '교대 전 박에 가동'을
 *   계산 없이 단정 — 81037·82014·main-frozen-jaw)와 개선 I-c(81012)의 첫 고칠 것 [배우, 박]·문구, 처방대로 고친 계획의 성공, 옛 처방이 왜 틀렸는지(교대가 깨짐·홀짝)를
 *   계획을 테스트 안에 다시 적고 처음부터 돌린 simulate 로 확인
 */
import { describe, expect, it } from 'vitest';
import { initialState, legalActions, planIssues, simulate, type Action, type FailRecord, type LevelData, type Plan } from '../src/core/index';
import { SOLUTIONS, getLevel } from '../src/levels/index';
import { MAIN_A_ITEMS, MAIN_B_ITEMS, REH1_A_ITEMS, VARIANTS, editItems, planOf, type Item } from '../src/levels/solutions';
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
    // 7단계(E1 반사실 지목): 31박이 꼬리 필수 박(홀수, R-4.4)이라 '다음 박 재가동'으로는 31박 동작이 이미 빠짐 → 처방은 '빼기'
    expect(fix.text).toContain('30박 정지·32박 재가동을 빼기(31박이 꼬리 필수 박(●)이라 바퀴가 멈추면 그 박 동작이 빠짐)');
    expect(lines.find((l) => l.kind === 'cause' && l.beat === 30)?.text, seen).toBe('30박 둘째: 꼬리 바퀴 정지 — 이 행동을 빼면 31박(●) 꼬리 큐가 통과함(다시 계산해 확인)');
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
      // 7단계(E1): 첫 지목은 반사실 culprit — '그 행동을 빼면 F박 꼬리 큐가 통과'(아래 반사실 테스트가 simulate 로 독립 확인)
      expect(ptr[0]!.text, seen).toContain(`이 행동을 빼면 ${c.F}박(●) 꼬리 큐가 통과함(다시 계산해 확인)`);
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

describe('D6 (7단계 E1·E2) 반사실 지목·옮겨 걸기 문구 — 고칠 배우·박과 처방이 다시 계산과 맞는가', () => {
  const level = getLevel('main');
  const walk: Action = { type: 'move', path: [{ r: CELLS.pass.r, c: CELLS.pass.c }], gait: 'walk' };
  const walkOut: Action = { type: 'move', path: [{ exit: 'trap' }], gait: 'walk' };
  const tune = (wheel: 'tailWheel' | 'wingWheel' | 'jawWheel', period: number, phase: number): Action => ({ type: 'tune', wheel, period, phase });
  const stop = (wheel: 'tailWheel' | 'wingWheel'): Action => ({ type: 'stop', wheel });
  const start = (wheel: 'tailWheel' | 'wingWheel'): Action => ({ type: 'start', wheel });
  const m1: Item[] = editItems(MAIN_A_ITEMS, [[26, 'dul'], [27, 'dul']], [[24, 'dul', tune('tailWheel', 4, 0)], [28, 'dul', tune('tailWheel', 2, 0)], [34, 'dul', walk], [35, 'dul', walkOut]]);

  /** 그 역할의 첫 성공 교대 박 H 와, H 뒤 upto 박까지 그 역할 큐가 처음 실패한 박(없으면 null) — 처음부터 돌린 simulate(독립 계산) */
  function roleAfterHandover(items: Item[], roleId: string, upto: number): { H: number | null; failAt: number | null } {
    const r = simulate(level, planOf('main', items), { untilBeat: upto });
    const H = r.reports.find((rep) => rep.handovers.some((h) => h.roleId === roleId && h.ok))?.beat ?? null;
    if (H === null) return { H, failAt: null };
    const failAt = r.reports.find((rep) => rep.beat > H && rep.beat <= upto && rep.cueChecks.some((c) => c.roleId === roleId && !c.ok))?.beat ?? null;
    return { H, failAt };
  }

  // 손 셈(규칙): 꼬리 필수 박 = 홀수 박(R-4.4). 해법 A 꼬리 바퀴 주기 2·위상 0, 꼬리 못 pins [1] → c = n mod 2 = 1 인 홀수 박마다 발화(R-6.2·R-6.3).
  //  날개 필수 박 = n ≡ 2,3 (mod 4). 해법 A 날개 바퀴 주기 4·위상 2, 쌍못 pins [0,1] → c = (n+2) mod 4 ∈ {0,1} ⇔ n ≡ 2,3. 조정·정지·재가동은 다음 박부터(R-5.9).
  //  M6  M1 + 25박 정지·26박 재가동: 24박 조정 → 25박부터 주기 4·위상 0, 25박 c = 1 발화, 26박 멈춤(빈 박), 27박 재가동 효력 c = 27 mod 4 = 3 → 발화 없음 → F = 27.
  //      24박만 빼면 주기 2 → 27박 c = 1 발화 → 고쳐짐. 25박만 빼면 26박 재가동이 '이미 가동 중'으로 거부되고 27박 c = 3, 26박만 빼면 27박에 멈춤 → 둘 다 실패
  //  M7  M1 + 26박 같은 값(4·0) 재조정: F = 27. 24박만 빼면 26박이 2·0 → 4·0 진짜 조정이 되어 27박 c = 3 실패, 26박만 빼면 M1 → 실패, 둘 다 빼면 A 의 꼬리 → 통과
  //      → 하나만 빼서 고쳐지는 행동이 없음(culprit 없음): 첫 지목은 F 직전 마지막 장치·바퀴 행동(noop 26박 제외) = 24박
  //  M11 A + 18박 주기 4·위상 2: c = (n+2) mod 4 = 1 ⇔ n ≡ 3 (mod 4) → 19박 발화(교대 성공), 21박(21 mod 4 = 1) 발화 없음 → F = 21. 첫 실패 45박(잠금 뒤 필수 박)
  //  M13 A + 40박 맏이 날개 바퀴 정지: 39박 교대 성공, 41박부터 멈춤 → 42박(42 mod 4 = 2, 필수) 발화 없음 → F = 42. 첫 실패 46박(잠금 뒤 필수 박).
  //      처방 '바로 다음 박(41박)에 재가동': 41박(41 mod 4 = 1)은 빈 박이라 41박 재가동(42박부터 효력)이면 42박 c = 0 발화 → 성공
  const CASES: Array<{
    id: string;
    items: Item[];
    roleId: string;
    part: string;
    H: number;
    F: number;
    first: string;
    who: [string, number];
    causeIs?: string;
    causeHas: string[];
    fixHas: string[];
    never: number[];
    notText: RegExp[];
    drops: Array<[number[], boolean]>;
    fixedPlan?: Item[];
  }> = [
    {
      id: 'M6', items: [...m1, [25, 'dul', stop('tailWheel')], [26, 'dul', start('tailWheel')]], roleId: 'tail', part: '꼬리', H: 19, F: 27, first: '44박 POST_EXIT_CUE tail', who: ['dul', 24],
      causeIs: '24박 둘째: 꼬리 바퀴를 주기 4·위상 0으로 조정 — 이 행동을 빼면 27박(●) 꼬리 큐가 통과함(다시 계산해 확인)',
      causeHas: [], fixHas: ['24박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 2·위상 0)'], never: [25, 26], notText: [],
      drops: [[[24], true], [[25], false], [[26], false]],
      fixedPlan: [...m1.filter(([b]) => b !== 24 && b !== 28), [25, 'dul', stop('tailWheel')], [26, 'dul', start('tailWheel')]],
    },
    {
      id: 'M7', items: [...m1, [26, 'dul', tune('tailWheel', 4, 0)]], roleId: 'tail', part: '꼬리', H: 19, F: 27, first: '44박 POST_EXIT_CUE tail', who: ['dul', 24],
      causeHas: ['24박 둘째: 꼬리 바퀴를 주기 4·위상 0으로 조정', '(이 행동 하나만 빼서는 고쳐지지 않음 — 여러 행동이 겹쳤을 수 있음)'],
      fixHas: ['24박·26박 조정을 함께 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 2·위상 0)'], never: [], notText: [/그 전 값 주기 4·위상 0/, /^26박 /, /이 행동을 빼면/],
      drops: [[[24], false], [[26], false], [[24, 26], true]],
    },
    {
      id: 'M11', items: editItems(MAIN_A_ITEMS, [], [[18, 'dul', tune('tailWheel', 4, 2)]]), roleId: 'tail', part: '꼬리', H: 19, F: 21, first: '45박 POST_EXIT_CUE tail', who: ['dul', 18],
      causeIs: '18박 둘째: 꼬리 바퀴를 주기 4·위상 2로 조정 — 이 행동을 빼면 21박(●) 꼬리 큐가 통과함(다시 계산해 확인)',
      causeHas: [], fixHas: ['18박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 2·위상 0)'], never: [], notText: [],
      drops: [[[18], true]],
    },
    {
      id: 'M13', items: editItems(MAIN_A_ITEMS, [], [[40, 'mat', stop('wingWheel')]]), roleId: 'wing', part: '날개', H: 39, F: 42, first: '46박 POST_EXIT_CUE wing', who: ['mat', 40],
      causeIs: '40박 맏이: 날개 바퀴 정지 — 이 행동을 빼면 42박(●) 날개 큐가 통과함(다시 계산해 확인)',
      causeHas: [], fixHas: ['40박 정지를 빼거나 바로 다음 박(41박)에 재가동'], never: [], notText: [],
      drops: [[[40], true]],
      fixedPlan: editItems(MAIN_A_ITEMS, [], [[40, 'mat', stop('wingWheel')], [41, 'mat', start('wingWheel')]]),
    },
  ];

  for (const c of CASES) {
    it(`D6 (7단계 E1) ${c.id}: 교대 ${c.H}박 뒤 ${c.part} 큐 첫 실패 F = ${c.F} — 첫 지목·첫 고칠 것 [${c.who.join(', ')}], '빼면 통과' 주장 = 처음부터 다시 돌린 simulate`, () => {
      const plan = planOf('main', c.items);
      const r = simulate(level, plan);
      const rejected = r.reports.flatMap((rep) => rep.actions.filter((a) => !a.ok && !a.auto).map((a) => `${rep.beat}:${a.actorId}:${a.action.type}`));
      expect(rejected, c.id).toEqual([]);
      expect(r.reports[c.H - 1]!.handovers.find((h) => h.roleId === c.roleId)?.ok, c.id).toBe(true);
      const F = r.reports.find((rep) => rep.beat > c.H && rep.cueChecks.some((x) => x.roleId === c.roleId && !x.ok))?.beat;
      expect(F, `${c.id} F(손 셈 ${c.F})`).toBe(c.F);
      const f = r.outcome.failures[0]!;
      expect(`${f.beat}박 ${f.reason} ${f.roleId}`, c.id).toBe(c.first);
      const lines = diagFor(level, plan, f);
      const seen = `${c.id} ${JSON.stringify(lines.map((l) => `${l.kind}:${l.actorId ?? '-'}:${l.beat ?? '-'}:${l.text}`))}`;
      const ptr = lines.filter((l) => l.kind === 'cause' && l.beat !== f.beat);
      expect([ptr[0]?.actorId, ptr[0]?.beat], seen).toEqual(c.who);
      if (c.causeIs) expect(ptr[0]!.text, seen).toBe(c.causeIs);
      for (const t of c.causeHas) expect(ptr[0]!.text, seen).toContain(t);
      const fix = lines.find((l) => l.kind === 'fix')!;
      expect([fix.actorId, fix.beat], seen).toEqual(c.who);
      for (const t of c.fixHas) expect(fix.text, seen).toContain(t);
      for (const n of c.never) expect(lines.some((l) => l.beat === n || l.text.includes(`${n}박`)), `${seen} — ${n}박 지목 없어야 함`).toBe(false);
      for (const re of c.notText) expect(lines.some((l) => re.test(l.text)), `${seen} — ${re} 없어야 함`).toBe(false);
      // 반사실(독립): 그 배우의 그 박 행동을 뺀 계획을 처음부터 돌려 '교대 성공 + F 까지 그 역할 큐 통과' 여부
      for (const [beats, fixed] of c.drops) {
        const items = c.items.filter(([b, a]) => !(a === c.who[0] && beats.includes(b)));
        const x = roleAfterHandover(items, c.roleId, c.F);
        expect(x.H !== null && x.failAt === null, `${c.id} ${beats.join('·')}박 뺌 → 교대 ${x.H}·실패 ${x.failAt}`).toBe(fixed);
      }
      // 처방대로 고친 계획(M6-ctl: 24·28박 조정을 뺌 / M13: 41박 재가동을 더함)은 끝까지 성공
      if (c.fixedPlan) expect(simulate(level, planOf('main', c.fixedPlan)).outcome.success, `${c.id} 처방대로 고친 계획`).toBe(true);
    });
  }

  // E2: T2 = T1 에서 1박 빨래집게만 3레일·1열(스크린 쪽 — 배율이 작아 그림자가 턱 목표보다 작음). 못을 집게로 옮겨 걸어도 8박 장치 IoU < 0.80 → '맞는 자리' 아님
  it("D6 (7단계 E2) T2: 첫 고칠 것 [막내, 3] '창 안의 연결 안 된 장치(빨래집게(3레일·1열))도 지금 자리로는 맞지 않음(3박 못을 옮겨 걸어도 장치 IoU …)', '맞는 자리' 없음 — 수치 = 옮겨 건 계획의 8박 장치 IoU, T1 은 옮기면 성공", () => {
    const setup: Array<[number, string]> = [
      [1, 'maknae'],
      [2, 'maknae'],
      [3, 'maknae'],
      [5, 'maknae'],
    ];
    const items = (clampCell: { r: number; c: number }, nailTo: 'jawFan' | 'clamp'): Item[] =>
      editItems(MAIN_A_ITEMS, setup, [
        [1, 'maknae', { type: 'install', tool: 'clamp', cell: clampCell }],
        [2, 'maknae', { type: 'install', tool: 'jawFan', cell: { r: 1, c: 1 } }],
        [3, 'maknae', { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: nailTo }],
        [5, 'maknae', tune('jawWheel', 4, 0)],
        [6, 'maknae', { type: 'start', wheel: 'jawWheel' }],
      ]);
    const t2 = planOf('main', items({ r: 2, c: 0 }, 'jawFan'));
    const r = simulate(level, t2);
    expect(r.reports[7]!.handovers[0]!.ok).toBe(false);
    const f = r.outcome.failures[0]!;
    expect(`${f.beat}박 ${f.reason}`).toBe('20박 MISSED_BUS');
    // 옮겨 건 계획: 3박 못 → 빨래집게(3레일·1열). 8박 = (8 + 0) mod 4 = 0 → 발화해 집게가 열리지만 그림자가 작아 교대 실패
    const re = simulate(level, planOf('main', items({ r: 2, c: 0 }, 'clamp')), { untilBeat: 8 }).reports[7]!.handovers[0]!;
    expect(re.ok).toBe(false);
    expect(Math.min(...re.deviceIoU)).toBeLessThan(0.8);
    const iou = re.deviceIoU.map((x) => (Math.round(x * 100) / 100).toFixed(2)).join('/');
    const lines = diagFor(level, t2, f);
    const seen = JSON.stringify(lines.map((l) => `${l.kind}:${l.actorId ?? '-'}:${l.beat ?? '-'}:${l.text}`));
    const fix = lines.find((l) => l.kind === 'fix')!;
    expect([fix.actorId, fix.beat], seen).toEqual(['maknae', 3]);
    expect(fix.text, seen).toContain(`창 안의 연결 안 된 장치(빨래집게(3레일·1열))도 지금 자리로는 맞지 않음(3박 못을 옮겨 걸어도 장치 IoU ${iou} < 0.80) — 목표 윤곽과 겹치는 칸에 장치를 두고 못·캠 연결`);
    expect(lines.some((l) => l.text.includes('맞는 자리')), seen).toBe(false);
    // 대조 T1(집게 2레일·1열 = 해법 A 자리): 옮겨 걸면 교대 성공 → '맞는 자리의 장치' 문구가 사실
    expect(simulate(level, planOf('main', items({ r: 1, c: 0 }, 'clamp')), { untilBeat: 8 }).reports[7]!.handovers[0]!.ok).toBe(true);
    const t1 = planOf('main', items({ r: 1, c: 0 }, 'jawFan'));
    const t1fix = diagFor(level, t1, simulate(level, t1).outcome.failures[0]!).find((l) => l.kind === 'fix')!;
    expect(t1fix.text).toContain('3박 못 연결을 맞는 자리의 장치(연결 안 된 빨래집게(2레일·1열))로 옮겨 걸기');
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

describe('D6 (8단계 G1~G6) 처방 [배우, 박]을 따라 고치면 성공하거나 첫 실패가 뒤로 간다 — 계획을 다시 적고 처음부터 돌린 simulate', () => {
  const walk: Action = { type: 'move', path: [{ r: CELLS.pass.r, c: CELLS.pass.c }], gait: 'walk' };
  const walkOut: Action = { type: 'move', path: [{ exit: 'trap' }], gait: 'walk' };
  const tune = (wheel: 'tailWheel' | 'wingWheel' | 'jawWheel', period: number, phase: number): Action => ({ type: 'tune', wheel, period, phase });
  const stop = (wheel: 'tailWheel' | 'wingWheel' | 'jawWheel'): Action => ({ type: 'stop', wheel });
  const start = (wheel: 'tailWheel' | 'wingWheel' | 'jawWheel'): Action => ({ type: 'start', wheel });
  const install = (tool: string, cell: { r: number; c: number }): Action => ({ type: 'install', tool, cell });
  const latch: Action = { type: 'attach', tool: 'bowLatch', source: 'curtainCue', actuator: 'headHinge' };
  const nail = (actuator: 'clamp' | 'jawFan'): Action => ({ type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator });
  /** O-12 원 재현: A 에서 둘째 26·27박 퇴장 대신 30박 꼬리 바퀴 정지·32박 재가동·34박 통로·35박 트랩 */
  const o12: Item[] = editItems(MAIN_A_ITEMS, [[26, 'dul'], [27, 'dul']], [[30, 'dul', stop('tailWheel')], [32, 'dul', start('tailWheel')], [34, 'dul', walk], [35, 'dul', walkOut]]);
  /** T1 꼴(막내 1·2·3·5·6박): 1박 빨래집게 2레일·1열(해법 A 자리), 2박 턱 부채 2레일·2열, 3박 못 → nailTo, 5박 주기 4·위상 phase, 6박 가동 */
  const t1 = (phase: number, nailTo: 'clamp' | 'jawFan', extra: Item[] = []): Item[] =>
    editItems(MAIN_A_ITEMS, [[1, 'maknae'], [2, 'maknae'], [3, 'maknae'], [5, 'maknae']], [
      [1, 'maknae', install('clamp', { r: 1, c: 0 })],
      [2, 'maknae', install('jawFan', { r: 1, c: 1 })],
      [3, 'maknae', nail(nailTo)],
      [5, 'maknae', tune('jawWheel', 4, phase)],
      [6, 'maknae', start('jawWheel')],
      ...extra,
    ]);
  /** 리허설 2 계획(저장 해법 reh2-A 와 같은 항목을 다시 적음): 막내 6박 통로(날개가 올라가는 박) → 7박 트랩. 턱은 처음부터 장치(빨래집게 + 못, 가동 중)가 맡음 */
  const reh2: Item[] = [[6, 'maknae', walk], [7, 'maknae', walkOut]];
  const without = (items: Item[], drop: Array<[number, string]>): Item[] => items.filter(([b, a]) => !drop.some(([db, da]) => db === b && da === a));
  // 8단계 보완 계획(처방 따라하기 검증 말뭉치의 변이를 기준 해법 항목으로 다시 적음)
  /** B1 M-main-81068: 해법 B 의 둘째 2박 꼬리 바퀴 조정 4·0 → 4·3(꼬리 캠 c = (n + 3) mod 4 — 매 박 자세가 어긋남) */
  const b1Phase: Item[] = editItems(MAIN_B_ITEMS, [[2, 'dul']], [[2, 'dul', tune('tailWheel', 4, 3)]]);
  /** B2 M-main-81037: 해법 A 에서 둘째 8박 꼬리 바퀴 가동을 뺌(꼬리 회전팔 = toggle, 주기 2·위상 0) */
  const b2NoStart: Item[] = editItems(MAIN_A_ITEMS, [[8, 'dul']]);
  /** B2 M-r1-82014: 리허설 1 해법의 3박 턱 바퀴 4·0 → 4·3 + 6박 막내 턱 바퀴 정지 */
  const b2Reh1: Item[] = editItems(REH1_A_ITEMS, [[3, 'maknae']], [[3, 'maknae', tune('jawWheel', 4, 3)], [6, 'maknae', stop('jawWheel')]]);
  /** I-c M-main-81012: 해법 B + 둘째 12박 꼬리 부채를 1레일·5열로 옮기기 + 맏이 21박 턱 바퀴 정지 */
  const ic: Item[] = editItems(MAIN_B_ITEMS, [], [[12, 'dul', { type: 'shift', actuator: 'tailFan', cell: { r: 0, c: 4 } }], [21, 'mat', stop('jawWheel')]]);
  /** 교대 박 H 에 그 역할 교대가 성공했는가(시도 없으면 null) */
  const handoverOk = (levelId: string, items: Item[], H: number, roleId: string) =>
    simulate(getLevel(levelId), planOf(levelId, items), { untilBeat: H }).reports[H - 1]!.handovers.find((h) => h.roleId === roleId)?.ok ?? null;

  /** 역할의 첫 성공 교대 박 H(없으면 0 — 사전 설치 역할)와 H 뒤 그 역할 큐 첫 실패 박 F(없으면 null) */
  function roleHF(levelId: string, items: Item[], roleId: string): { H: number; F: number | null; kind: string | null } {
    const r = simulate(getLevel(levelId), planOf(levelId, items));
    const H = r.reports.find((rep) => rep.handovers.some((h) => h.roleId === roleId && h.ok))?.beat ?? 0;
    const bad = r.reports.find((rep) => rep.beat > H && rep.cueChecks.some((c) => c.roleId === roleId && !c.ok));
    return { H, F: bad?.beat ?? null, kind: bad?.cueChecks.find((c) => c.roleId === roleId && !c.ok)?.kind ?? null };
  }
  const firstOf = (levelId: string, items: Item[]) => {
    const o = simulate(getLevel(levelId), planOf(levelId, items)).outcome;
    const f = o.failures[0];
    return { success: o.success, beat: f?.beat ?? null, text: f ? `${f.beat}박 ${f.reason}${f.roleId ? ` ${f.roleId}` : ''}` : '-' };
  };

  // 손 셈(규칙): 필수 박 R-4.4(턱 n ≡ 0 mod 4, 꼬리 홀수, 날개 n ≡ 2·3 mod 4), 카운터 c = (n + 위상) mod 주기(R-6.2), 못 pins — 턱 [0]·꼬리 [1]·쌍못 [0,1](R-6.3),
  //  조정·정지·재가동은 다음 박부터(R-5.9), 교대·걸쇠 유지 장치 마스크 = 신호가 연결된 작동기만(R-12.6), 부위 큐는 창 안 모든 그림자(R-7.4).
  //  I5  10박 연결 안 한 꼬리 부채(3레일·5열): 19박 교대는 연결 장치(회전팔)만 보아 성공, 그 뒤 첫 꼬리 필수 박 21박 큐가 부채 그림자로 실패 → F = 21,
  //      첫 실패 45박(잠금 43박 뒤 첫 꼬리 필수 박; 44박 걸쇠 유지는 연결 장치만 보아 통과). 처방 [둘째, 10] '설치를 빼거나 …' → 빼면 = 해법 A → 성공
  //  U6  9박 맏이 큰 우산(통로): 우산 그림자가 꼬리 창에 → F = 21, 오차 +4 누적으로 32박 의심 100 → SUSPICION. 처방 [맏이, 9](G5 (1) 역할 큐 지목) → 빼면(래치는 12박) 성공
  //  X1  O-12 + 40박 맏이 날개 정지: 꼬리 30박 정지 → 31박 c 없음(F = 31), 날개 41박부터 멈춤 → 42박(필수) 발화 없음(F = 42). 첫 실패 44박 꼬리.
  //      첫 고칠 것 [둘째, 30] → 30·32박을 빼면 첫 실패가 46박 날개로 뒤로 감, 다른 부위 줄 [맏이, 40] 까지 따르면 성공
  //  T1P1 T1 에서 5박 위상 1: 8박 c = (8 + 1) mod 4 = 1 ≠ 0 → 못 발화 없음. 3박 못을 집게(맞는 자리)로 옮겨도 8박 교대 실패(q3 는 맞음),
  //      처방 '옮겨 걸고 위상 0(교대 전 빈 박)' = 7박 주기 4·위상 0 → 8박 c = 0 발화 → 교대 성공 → 끝까지 성공
  //  R2a 리허설 2 턱은 교대 없이 처음부터 장치(H = 0). 2박 정지 → 3박부터 멈춤 → 4박(필수) 발화 없음 → F = 4, 첫 실패 8박(7박 퇴장 → 잠금 뒤 첫 턱 필수 박).
  //      처방 [막내, 2] '정지를 빼거나 바로 다음 박(3박)에 재가동' → 둘 다 성공
  //  O3  (G3) 20박 정지 → F = 21. 20박만 빼면 22박 주기 4·위상 1 이 23박 c = (23 + 1) mod 4 = 0 ≠ 1 → 23박 실패(= 처방 끝 잔여 박), 22박도 빼면 성공
  //  U8  (G5 (2)) U6 에서 우산만 3레일·1열: 꼬리 큐 실패가 없어 의심 반사실 — 9박 설치를 빼면 32박까지 실패 0·의심 8(< 100)
  const CASES: Array<{
    id: string;
    levelId: string;
    items: Item[];
    first: string;
    roles: Array<[roleId: string, H: number, F: number | null]>;
    who: [string, number];
    fixHas: string[];
    causes: string[];
    others?: Array<{ who: [string, number]; text: string }>;
    never: RegExp[];
    follow: Array<{ label: string; items: Item[]; success: boolean; first?: string; later?: boolean; tail?: [roleId: string, F: number | null] }>;
  }> = [
    {
      id: 'I5', levelId: 'main', items: editItems(MAIN_A_ITEMS, [], [[10, 'dul', install('tailFan', CELLS.tailFan)]]), first: '45박 POST_EXIT_CUE tail',
      roles: [['tail', 19, 21]], who: ['dul', 10],
      fixHas: ['꼬리 창에 다른 장치 그림자가 들면 꼬리 큐가 어긋남 — 10박 꼬리 부채 설치를 빼거나 꼬리 창에 그림자가 닿지 않는 칸에 두기'],
      causes: ['10박 둘째: 꼬리 부채를 3레일·5열에 설치 — 이 행동을 빼면 21박(●) 꼬리 큐가 통과함(다시 계산해 확인)'],
      never: [/^8박 /, /가동 박과 바퀴 위상/],
      follow: [{ label: '10박 설치를 뺌', items: MAIN_A_ITEMS, success: true }],
    },
    {
      id: 'U6', levelId: 'main', items: editItems(MAIN_A_ITEMS, [[9, 'mat']], [[9, 'mat', install('umbrella', CELLS.pass)], [12, 'mat', latch]]), first: '32박 SUSPICION',
      roles: [['tail', 19, 21]], who: ['mat', 9],
      fixHas: ['꼬리 창에 다른 장치 그림자가 들면 꼬리 큐가 어긋남 — 9박 큰 우산 설치를 빼거나 꼬리 창에 그림자가 닿지 않는 칸에 두기'],
      causes: ['9박 맏이: 큰 우산을 2레일·3열에 설치 — 이 행동을 빼면 21박(●) 꼬리 큐가 통과함(다시 계산해 확인)'],
      never: [],
      follow: [{ label: '9박 우산 설치를 뺌(래치 12박)', items: editItems(MAIN_A_ITEMS, [[9, 'mat']], [[12, 'mat', latch]]), success: true }],
    },
    {
      id: 'X1', levelId: 'main', items: [...o12, [40, 'mat', stop('wingWheel')]], first: '44박 POST_EXIT_CUE tail',
      roles: [['tail', 19, 31], ['wing', 39, 42]], who: ['dul', 30],
      fixHas: ['30박 정지·32박 재가동을 빼기(31박이 꼬리 필수 박(●)이라 바퀴가 멈추면 그 박 동작이 빠짐)'],
      causes: ['30박 둘째: 꼬리 바퀴 정지 — 이 행동을 빼면 31박(●) 꼬리 큐가 통과함(다시 계산해 확인)'],
      others: [{ who: ['mat', 40], text: '다른 부위도 어긋남: 날개 42박(●)부터 — 40박 맏이: 날개 바퀴 정지' }],
      never: [],
      follow: [
        { label: '첫 고칠 것만(30·32박을 뺌)', items: [...without(o12, [[30, 'dul'], [32, 'dul']]), [40, 'mat', stop('wingWheel')]], success: false, first: '46박 POST_EXIT_CUE wing', later: true, tail: ['tail', null] },
        { label: '다른 부위 줄까지(30·32·40박을 뺌)', items: without(o12, [[30, 'dul'], [32, 'dul']]), success: true },
      ],
    },
    {
      id: 'T1P1', levelId: 'main', items: t1(1, 'jawFan'), first: '20박 MISSED_BUS',
      roles: [], who: ['maknae', 3],
      fixHas: ['창 안의 연결 안 된 장치(빨래집게(2레일·1열))는 자리는 맞음 — 3박 못을 그 장치로 옮겨 걸고 턱 바퀴 위상을 0으로 조정(교대 전 빈 박)'],
      causes: [],
      never: [/지금 자리로는 맞지 않음/, /맞는 자리의 장치/],
      follow: [{ label: '3박 못 → 빨래집게 + 7박 주기 4·위상 0', items: t1(1, 'clamp', [[7, 'maknae', tune('jawWheel', 4, 0)]]), success: true }],
    },
    {
      id: 'R2a', levelId: 'rehearsal2', items: [...reh2, [2, 'maknae', stop('jawWheel')]], first: '8박 POST_EXIT_CUE jaw',
      roles: [['jaw', 0, 4]], who: ['maknae', 2],
      fixHas: ['2박 정지를 빼거나 바로 다음 박(3박)에 재가동'],
      causes: ['2박 막내: 턱 바퀴 정지 — 이 행동을 빼면 4박(●) 턱 큐가 통과함(다시 계산해 확인)', '처음부터 장치가 맡은 턱(교대 없음) — 4박(●) 턱 큐부터 어긋남'],
      never: [/0박/],
      follow: [
        { label: '2박 정지를 뺌', items: reh2, success: true },
        { label: '3박 재가동을 더함', items: [...reh2, [2, 'maknae', stop('jawWheel')], [3, 'maknae', start('jawWheel')]], success: true },
      ],
    },
    {
      id: 'O3', levelId: 'main', items: editItems(MAIN_A_ITEMS, [], [[20, 'dul', stop('tailWheel')], [22, 'dul', tune('tailWheel', 4, 1)]]), first: '45박 POST_EXIT_CUE tail',
      roles: [['tail', 19, 21]], who: ['dul', 20],
      fixHas: ['20박 정지를 빼기(21박이 꼬리 필수 박(●)이라 바퀴가 멈추면 그 박 동작이 빠짐) (이것만 고치면 23박(●) 꼬리 큐에서 다시 어긋남 — 고친 뒤 다시 진행해 확인)'],
      causes: ['20박 둘째: 꼬리 바퀴 정지 — 이 행동을 빼면 21박(●) 꼬리 큐가 통과함(다시 계산해 확인)'],
      never: [],
      follow: [
        { label: '20박만 뺌(잔여 23박)', items: editItems(MAIN_A_ITEMS, [], [[22, 'dul', tune('tailWheel', 4, 1)]]), success: false, tail: ['tail', 23] },
        { label: '20·22박을 뺌', items: MAIN_A_ITEMS, success: true },
      ],
    },
    {
      id: 'U8', levelId: 'main', items: editItems(MAIN_A_ITEMS, [[9, 'mat']], [[9, 'mat', install('umbrella', { r: 2, c: 0 })], [12, 'mat', latch]]), first: '32박 SUSPICION',
      roles: [['tail', 19, null]], who: ['mat', 9],
      fixHas: ['의심(오차 +4·노출 +10)이 한도에 닿지 않게 — 9박 큰 우산 설치를 빼거나 그림자가 목표 윤곽·부위 창을 가리지 않는 칸에 두기'],
      causes: ['9박 맏이: 큰 우산을 3레일·1열에 설치 — 이 행동을 빼면 32박까지 의심 8 < 100(다시 계산해 확인)'],
      never: [/다른 부위도/],
      follow: [{ label: '9박 우산 설치를 뺌(래치 12박)', items: editItems(MAIN_A_ITEMS, [[9, 'mat']], [[12, 'mat', latch]]), success: true }],
    },
    // ── 8단계 보완(B1·B2·I-c) ──
    {
      id: 'B1-81068', levelId: 'main', items: b1Phase, first: '32박 SUSPICION',
      roles: [], who: ['dul', 2],
      fixHas: ['의심(오차 +4·노출 +10)이 한도에 닿지 않게 — 2박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 3) — 15박 꼬리 교대도 성립'],
      causes: ['2박 둘째: 꼬리 바퀴를 주기 4·위상 3으로 조정 — 조정을 주기 4·위상 0으로 바꾸면 32박까지 의심 12 < 100, 15박 꼬리 교대도 성공(다시 계산해 확인)'],
      never: [/4박 꼬리 부채 설치를 빼/, /다른 부위도 어긋남: 꼬리/],
      follow: [{ label: '2박 조정을 주기 4·위상 0 으로(= 해법 B)', items: editItems(b1Phase, [[2, 'dul']], [[2, 'dul', tune('tailWheel', 4, 0)]]), success: true }],
    },
    {
      id: 'B2-81037', levelId: 'main', items: b2NoStart, first: '35박 MISSED_BUS',
      roles: [], who: ['dul', 16],
      fixHas: ['꼬리 회전팔(1레일·5열)의 바퀴가 멈춰 있음: 16박에 둘째가 꼬리 바퀴 ‘가동’(다음 박부터 효력 — 그러면 19박 교대 성공, 다시 계산해 확인)'],
      causes: ['19박 둘째 교대 실패 — 꼬리: 장치 그림자 q1 IoU 0.30 < 0.80 · 꼬리 창 안 장치: 바퀴가 멈춘 꼬리 회전팔(1레일·5열) — 바퀴 가동(다음 박부터 효력)'],
      never: [/교대 전 박에 바퀴 ‘가동’/],
      follow: [{ label: '16박 둘째 꼬리 바퀴 가동', items: [...b2NoStart, [16, 'dul', start('tailWheel')]], success: true }],
    },
    {
      id: 'B2-82014', levelId: 'rehearsal1', items: b2Reh1, first: '16박 MISSED_BUS',
      roles: [], who: ['maknae', 3],
      fixHas: ['빨래집게(2레일·1열)의 바퀴가 멈춰 있고 위상도 맞지 않음: 3박 조정을 주기 4·위상 0으로 바꾸고 7박에 막내가 턱 바퀴 ‘가동’(그러면 8박 교대 성공 — 다시 계산해 확인)'],
      causes: ['8박 막내 교대 실패 — 턱: 장치 그림자 q1 IoU 0.13 < 0.80 · 턱 창 안 장치: 바퀴가 멈춘 빨래집게(2레일·1열) — 바퀴 가동(다음 박부터 효력)'],
      never: [/교대 전 박에 바퀴 ‘가동’/],
      follow: [{ label: '3박 4·0 + 7박 막내 가동', items: [...editItems(b2Reh1, [[3, 'maknae']], [[3, 'maknae', tune('jawWheel', 4, 0)]]), [7, 'maknae', start('jawWheel')]], success: true }],
    },
    {
      id: 'IC-81012', levelId: 'main', items: ic, first: '34박 SUSPICION',
      roles: [['jaw', 8, 24]], who: ['dul', 12],
      fixHas: ['의심(오차 +4·노출 +10)이 한도에 닿지 않게 — 12박 꼬리 부채 옮기기를 빼거나 원래 자리(3레일·5열)로 되돌리기 — 15박 꼬리 교대도 성립'],
      causes: ['12박 둘째: 꼬리 부채를 1레일·5열로 옮기기(원래 3레일·5열) — 이 행동을 빼면 34박까지 의심 24 < 100, 15박 꼬리 교대도 성공(다시 계산해 확인)'],
      others: [{ who: ['mat', 21], text: '다른 부위도 어긋남: 턱 24박(●)부터 — 21박 맏이: 턱 바퀴 정지' }],
      never: [/^21박 정지를 빼/],
      follow: [
        { label: '첫 고칠 것만(12박 옮기기를 뺌)', items: without(ic, [[12, 'dul']]), success: false, first: '36박 POST_EXIT_CUE jaw', later: true },
        { label: '다른 부위 줄까지(12·21박을 뺌 = 해법 B)', items: without(ic, [[12, 'dul'], [21, 'mat']]), success: true },
      ],
    },
  ];

  for (const c of CASES) {
    it(`D6 (8단계) ${c.id}: 첫 실패 ${c.first} — 첫 고칠 것 [${c.who.join(', ')}], 그 처방대로 고친 계획을 처음부터 돌리면 ${c.follow.map((x) => (x.success ? '성공' : x.later ? `첫 실패가 뒤로(${x.first})` : `${x.tail?.[0]} 큐 ${x.tail?.[1]}박 실패(잔여)`)).join(' / ')}`, () => {
      const level = getLevel(c.levelId);
      const plan = planOf(c.levelId, c.items);
      const r = simulate(level, plan);
      const f = r.outcome.failures[0]!;
      expect(`${f.beat}박 ${f.reason}${f.roleId ? ` ${f.roleId}` : ''}`, c.id).toBe(c.first);
      for (const [roleId, H, F] of c.roles) expect(roleHF(c.levelId, c.items, roleId), `${c.id} ${roleId} H·F(손 셈)`).toMatchObject({ H, F });
      const lines = diagFor(level, plan, f);
      const seen = `${c.id} ${JSON.stringify(lines.map((l) => `${l.kind}:${l.actorId ?? '-'}:${l.beat ?? '-'}:${l.text}`))}`;
      const fix = lines.find((l) => l.kind === 'fix')!;
      expect([fix.actorId, fix.beat], seen).toEqual(c.who);
      for (const t of c.fixHas) expect(fix.text, seen).toContain(t);
      for (const t of c.causes) expect(lines.some((l) => l.kind === 'cause' && l.text === t), `${seen} — 원인 줄 「${t}」`).toBe(true);
      for (const o of c.others ?? []) {
        const hit = lines.find((l) => l.kind === 'cause' && l.text === o.text);
        expect([hit?.actorId, hit?.beat], `${seen} — 다른 부위 줄`).toEqual(o.who);
      }
      for (const re of c.never) expect(lines.some((l) => re.test(l.text)), `${seen} — ${re} 없어야 함`).toBe(false);
      // 처방을 따른 계획(독립 계산): 성공, 아니면 첫 실패가 원래보다 뒤
      for (const x of c.follow) {
        const o = firstOf(c.levelId, x.items);
        expect(o.success, `${c.id} ${x.label} → ${o.text}`).toBe(x.success);
        if (!x.success) {
          // 첫 고칠 것만 따른 경우(X1)는 첫 실패가 뒤로 감. O3 '20박만 뺌'은 처방이 스스로 밝힌 잔여 원인(23박)을 확인하는 대조(첫 실패 박은 따지지 않음)
          if (x.later) expect(o.beat!, `${c.id} ${x.label} 첫 실패 ${o.text} > ${f.beat}`).toBeGreaterThan(f.beat);
          if (x.first) expect(o.text, `${c.id} ${x.label}`).toBe(x.first);
        }
        if (x.tail) expect(roleHF(c.levelId, x.items, x.tail[0]).F, `${c.id} ${x.label} ${x.tail[0]} F`).toBe(x.tail[1]);
      }
    });
  }

  it('D6 (8단계 G4) T1-위상1: 3박 못을 맞는 자리(빨래집게 2레일·1열)로 옮겨 걸기만 하면 8박 교대 실패하지만 지정 서브포즈 하나는 ≥ 0.80(자리는 맞음) — 7박 위상 0 조정을 더해야 성공', () => {
    const main = getLevel('main');
    const only = simulate(main, planOf('main', t1(1, 'clamp')), { untilBeat: 8 }).reports[7]!.handovers[0]!;
    expect(only.ok).toBe(false);
    expect(Math.max(...only.deviceIoU)).toBeGreaterThanOrEqual(0.8);
    expect(Math.min(...only.deviceIoU)).toBeLessThan(0.8);
    const fixed = simulate(main, planOf('main', t1(1, 'clamp', [[7, 'maknae', tune('jawWheel', 4, 0)]])), { untilBeat: 8 }).reports[7]!.handovers[0]!;
    expect(fixed.ok).toBe(true);
  });

  it('D6 (8단계 G5 (2)) U8: 9박 설치를 뺀 계획은 32박까지 실패 0·32박 의심 8 — 원인 줄의 「32박까지 의심 8 < 100」과 같음', () => {
    const r = simulate(getLevel('main'), planOf('main', editItems(MAIN_A_ITEMS, [[9, 'mat']], [[12, 'mat', latch]])), { untilBeat: 32 });
    expect(r.reports.flatMap((x) => x.failures)).toEqual([]);
    expect(r.reports[31]!.suspicionAfter).toBe(8);
  });

  // 손 셈(8단계 보완): 해법 B 꼬리 = 꼬리 부채 + 꼬리 캠(절대 자세 — 위상이 틀리면 매 박 자세가 어긋남), 15박 교대. 해법 A 꼬리 = 회전팔(toggle) + 꼬리 못, 주기 2·위상 0
  //  → 가동 뒤 홀수 박마다 발화, 19박 교대는 19박 발화로 목표 자세(가동 박 s 의 s+1..19 홀수 박 발화 수가 짝수여야 함 — s = 18·14·10 홀수 번, 16·12·8 짝수 번, 17·15 는 꼬리 필수 박이라 작업 거부).
  //  리허설 1 턱 = 빨래집게 + 못(pins [0]): 위상 3 이면 c = (n + 3) mod 4 = 0 ⇔ n ≡ 1 → 8박엔 발화 없음 → 가동만으로는 안 됨, 위상 0 이면 8박 발화.
  it('D6 (8단계 보완 B1) 81068: 옛 처방(4박 꼬리 부채 설치 빼기)은 32박까지 실패는 없애지만 15박 꼬리 교대 장치가 없어져 35박 MISSED_BUS — 새 처방(2박 조정 위상 0)은 32박까지 실패 0·의심 12·15박 교대 성공', () => {
    const old = without(b1Phase, [[4, 'dul']]);
    const ro = simulate(getLevel('main'), planOf('main', old));
    expect(ro.reports.slice(0, 32).flatMap((x) => x.failures)).toEqual([]);
    expect(handoverOk('main', old, 15, 'tail')).toBe(false);
    expect(firstOf('main', old).text).toBe('35박 MISSED_BUS');
    const fixed = editItems(b1Phase, [[2, 'dul']], [[2, 'dul', tune('tailWheel', 4, 0)]]);
    const rf = simulate(getLevel('main'), planOf('main', fixed), { untilBeat: 32 });
    expect(rf.reports.flatMap((x) => x.failures)).toEqual([]);
    expect(rf.reports[31]!.suspicionAfter).toBe(12);
    expect(handoverOk('main', fixed, 15, 'tail')).toBe(true);
    expect(handoverOk('main', b1Phase, 15, 'tail')).toBe(false);
  });

  it('D6 (8단계 보완 B2) 81037: 가동 박 홀짝 — 18·14·10박 가동은 19박 교대 실패, 17·15박은 꼬리 필수 박이라 거부, 16·12박은 성공 → 처방 박 16 = 가장 늦은 성공 박(옛 [18박 보기]는 따라도 실패)', () => {
    const main = getLevel('main');
    const at = (s: number) => {
      const items: Item[] = [...b2NoStart, [s, 'dul', start('tailWheel')]];
      const r = simulate(main, planOf('main', items), { untilBeat: 19 });
      const a = r.reports[s - 1]!.actions.find((x) => x.actorId === 'dul' && x.action.type === 'start')!;
      return a.ok ? (r.reports[18]!.handovers.find((h) => h.roleId === 'tail')!.ok ? 'ok' : 'fail') : `rejected:${a.reason}`;
    };
    expect([18, 17, 16, 15, 14, 12, 10].map((s) => `${s}:${at(s)}`)).toEqual([
      '18:fail',
      '17:rejected:REQUIRED_BEAT_CONFLICT',
      '16:ok',
      '15:rejected:REQUIRED_BEAT_CONFLICT',
      '14:fail',
      '12:ok',
      '10:fail',
    ]);
  });

  it('D6 (8단계 보완 B2) 82014: 7박 가동만 넣으면 8박 교대 실패(위상 3) — 3박 조정을 위상 0으로 바꾸고 7박 가동을 더해야 8박 교대 성공·리허설 통과', () => {
    expect(handoverOk('rehearsal1', [...b2Reh1, [7, 'maknae', start('jawWheel')]], 8, 'jaw')).toBe(false);
    const fixed: Item[] = [...editItems(b2Reh1, [[3, 'maknae']], [[3, 'maknae', tune('jawWheel', 4, 0)]]), [7, 'maknae', start('jawWheel')]];
    expect(handoverOk('rehearsal1', fixed, 8, 'jaw')).toBe(true);
    expect(firstOf('rehearsal1', fixed).success).toBe(true);
  });

  it("D6 (8단계 보완 B2) main-frozen-jaw: 첫 고칠 것 [막내, 7] '…어느 빈 박에 가동해도(다음 박부터 효력) 8박 교대가 성립하지 않음(계산해 봄)' — 1~7박 세 배우 빈 칸마다 턱 바퀴 가동을 넣어도 8박 교대 성공 없음(받아들여진 가동은 막내 6·7박)", () => {
    const level = getLevel('main');
    const fz = VARIANTS.frozenJaw;
    const plan = planOf('main', fz);
    const f = simulate(level, plan).outcome.failures[0]!;
    const lines = diagFor(level, plan, f);
    const fix = lines.find((l) => l.kind === 'fix')!;
    expect([fix.actorId, fix.beat]).toEqual(['maknae', 7]);
    expect(fix.text).toContain('빨래집게(2레일·1열)의 바퀴가 멈춰 있음 — 그러나 교대 전 어느 빈 박에 가동해도(다음 박부터 효력) 8박 교대가 성립하지 않음(계산해 봄)');
    expect(fix.text).not.toContain('교대 전 박에 바퀴 ‘가동’');
    const accepted: string[] = [];
    for (const a of ['maknae', 'dul', 'mat']) {
      for (let s = 1; s <= 7; s++) {
        if (fz.some(([b, x]) => b === s && x === a)) continue;
        const r = simulate(level, planOf('main', [...fz, [s, a, start('jawWheel')]]), { untilBeat: 8 });
        if (!r.reports[s - 1]!.actions.find((x) => x.actorId === a && x.action.type === 'start')!.ok) continue;
        accepted.push(`${s}:${a}`);
        expect(r.reports[7]!.handovers.find((h) => h.roleId === 'jaw')!.ok, `${s}박 ${a} 가동`).toBe(false);
      }
    }
    expect(accepted).toEqual(['6:maknae', '7:maknae']);
  });
});
