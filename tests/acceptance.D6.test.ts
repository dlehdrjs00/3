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
 *  9단계(검수 추가): 8단계 완결성 검토관 공백 H1(교대 보존 위상 무관 — R144·R31·R155)·H3(교대 실패 편집 처방 blameHandover — wingphase 대표·main-wrong-phase)·
 *   H4(위상 처방 실제 편집 phaseFixAt — T1P1·꼬리 D1·main-A 날개 4·0)·H5(걸쇠 유지 '움직임' 반사실 — R1b·R1d·R2b·main-double-yawn)의 첫 고칠 것 [배우, 박]·문구,
 *   처방대로 고친 계획을 처음부터 돌린 simulate 로 그 교대 성공·첫 실패 해소(또는 뒤로). 계약 변경으로 D6 (O-9)·D6-i T1P1 기대를 새 문구로 갱신
 *  9단계 보완(검수 2회차 추가): 처방 따라하기 막는 결함 R211(교대 실패 처방 '33박 조정을 주기 4·위상 1로 바꾸기'가 교대는 고치지만 40박 의심을 92 → 100 으로 올려
 *   첫 실패를 앞당김)이 '6박 조정을 빼기'[막내, 6]로 바뀌었는지, 따르면 성공·옛 처방은 40박 SUSPICION 인지 simulate 로 확인
 *  10단계(검수 추가): J1~J4 — 연결 바퀴 바꾸기·단정 없는 단서·후보 확장·값 순서·같은 박 동반 실패(D6-l)
 *  11단계(검수 추가): K3(대기 역할 후보 장치 보호·동반 꼬리 — Q8·R153·Q44)·K4(공유 바퀴 retune 금지·연결 바퀴 우선 — Q53·Q72·Y220·Y259)·K5(인사 래치 자리 뺏김 — R57·R89·R114·R159)·
 *   K6(퇴장 이동 계산 처방 — S0·S7·S9·S2·S17·S114·S119)·K7(부작용 꼬리·부작용 없는 처방 우선 — X10·O47)의 첫 고칠 것 [배우, 박]·문구, 처방대로 고친 계획을 처음부터 돌린 simulate 로
 *   목표 달성(교대·탑승·인사)·교대 잃음 0·첫 실패 해소 또는 뒤로, 10단계 처방이 막다른 길(꼬리 장치를 지움·날개 바퀴 박자를 바꿈)·부작용에 기대는지. 계약 변경 K3 으로 R80·R24 의
 *   동반 꼬리가 '…따로 고침' → '…처방이 바뀔 수 있음 — 고친 뒤 다시 진행해 확인'(예산 48), 예산 96 이면 '따로 고침'과 그 사실(두 처방을 함께 따르면 목표 달성)
 *  11단계 보완(검수 2회차 추가): 처방 따라하기 막는 결함 R185(첫 처방을 따르면 원래 거부되던 33박 큰 우산 설치가 받아들여져 인사를 잃음)를 K7′ newlyAccepted 로 밝히는지 —
 *   R185·T14 의 '(그러면 {b}박 {배우} {행동}이 새로 받아들여짐)' 꼬리와 그 사실(원래 거부 → 따르면 받아들여짐·R185 인사 1 → 0 → 다음 처방까지 따르면 성공),
 *   대조 Q29(목표 박 이하의 새 받아들여짐 = 처방의 수단 — 꼬리 없음)(D6-n)
 *  12단계(검수 추가 — 팀장 결정 L1~L8·패널 예산 64): L1 YY42(부작용 없는 다른 고쳐짐 — 인사 유지, 11단계 처방의 숨은 부작용 사실)·R15(목표 뒤 새 거부 밝힘)·
 *   L2 W6·W26(K4 과차단 바로잡기 — 계산 처방·거짓 단서 없음·연쇄 성공)·L3 main-late-maknae·dul·mat(마감 박 이동을 달려서 퇴장으로)·L4 Y33(계산 처방 승격)·
 *   L5 X89(딸린 거부 '…도 대상이 없어 거부됨', 11단계 처방의 예고 없는 45박 실패)의 첫 고칠 것 [배우, 박]·문구와, 밝힌 부작용이 따르면 실제로 일어나는지(D6-o).
 *   계약 변경으로 바뀐 기대: X1·IC 다른 부위 줄 끝 '(이 행동을 빼면 통과 — 다시 계산해 확인)'(L8 a), Y210 첫 고칠 것 = 올린 처방 [둘째, 6](L4 — 단서는 다음 줄),
 *   Y27 '(그러면 4박 맏이 날개 캠 연결이 새로 받아들여짐)'(L1 a)·Q44·R153 '(그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐)', R80·R24 기본 예산 64 에서 '…따로 고침'(48 은 단서),
 *   R153 둘째 항목 처방 [둘째, 18](64), K5 '…래치로 바꾸기(그러면 …)'('빼기' 없음 — L8 b), X10 '…도 대상이 없어 거부됨'(L5)
 *  13단계(검수 추가 — 팀장 결정 M1~M8): M1 MM756(승격 확인 몫 — 35박 실패 둘 다 해소)·M1·M2·M4 Q107(승격 줄 '제자리' 꼬리 '(이것만 고치면 29박 의심 한도 도달은 그대로 남음 — …)'·
 *   인사 4·47 → 1·0)·M7 MM4945·R145(반증된 처방 뒤 승격 — 반증 단서도 참)·M4 Y117·YY65('(그러면 인사 0회·이른 인사 0회가 됨 — 계산해 봄)' — 따르면 그대로)·M5(빼도 래치 거부 — 계산한
 *   사실, 예산 단서)·M6 DEP3·DEP4('외 1개'·'외 2개 이상도 대상이 없어 거부됨')·L2 BLOCKED·LOST('고칠 길이 막힘'·'잃음')·FRESH(잔여 예고 freshFailure)·K5 REJECT·LOST 의
 *   [배우, 박]·문구 전문과 그 줄이 밝힌 사실(인사 수·이른 인사 수·거부·교대)을 계획을 다시 적고 처음부터 돌린 simulate 로 확인(QA §5 D6-r).
 *   계약 변경(M2·M4)으로 바뀐 기대: Y210·Y33 승격 줄 끝 M2 꼬리, Y210·R153·Q44·X10·R185·R185 다음 패널 줄 끝 M4 인사 꼬리(따르면 밝힌 인사 수 — 각 테스트에서 다시 계산), YY42 인사 꼬리 없음
 *  14단계(검수 추가 — 팀장 결정 N1~N8): N1 Y187·YY68·BB10(인사 래치 연결 자신의 값 바꾸기 [맏이, 9] — 따르면 래치 받아들여짐·교대 잃음 0·끝까지 성공, BB10 대조: 13단계 명령대로 2박 연결을
 *   다른 작동기로 옮기면 어느 것이든 20박 막차 놓침)·N1 (b) BB10+7박(잃음 사실 단서·반증 사실)·N2 WW0·WW5·WW13·YY42 3단계·Y250 2단계·T19 2단계(두 편집 묶음 [배우, 박]·함께 고칠 것 줄 —
 *   두 편집을 함께 따르면 그 교대 성공·교대 잃음 0·끝까지 성공, 하나씩만은 그 교대 실패, 꼬리가 밝힌 새로 받아들여짐·인사 수)·N2·N6 M5(인사 래치 묶음 + N6 꼬리 사실)를 계획을 다시 적고
 *   처음부터 돌린 simulate 로 확인(QA §5 D6-s). 계약 변경(N2·N6)으로 바뀐 기대: E2 T2 첫 고칠 것 = 묶음 [막내, 1](7단계 줄은 다음 [막내, 3]), 13단계 M5 첫 고칠 것 = 래치 묶음 [막내, 6]·[둘째, 8]·N6 꼬리
 */
import { describe, expect, it } from 'vitest';
import { initialState, legalActions, planIssues, simulate, type Action, type FailRecord, type LevelData, type Plan } from '../src/core/index';
import { SOLUTIONS, getLevel } from '../src/levels/index';
import { MAIN_A_ITEMS, MAIN_B_ITEMS, REH1_A_ITEMS, VARIANTS, editItems, planOf, type Item } from '../src/levels/solutions';
import { CELLS } from '../src/levels/stage';
import { clearBlameCache, diagnoseFailure } from '../src/ui/diagnose';
import { diagDisplayOrder, diagReadyText } from '../src/ui/a11y';

function diagFor(level: LevelData, plan: Plan, f: FailRecord) {
  const full = simulate(level, plan);
  return diagnoseFailure(level, f, {
    reports: full.reports,
    struct: simulate(level, plan, { judge: false }),
    plan,
    issues: planIssues(level, plan),
  });
}

/**
 * 독립 검수 RV3: 인사(BOW) 항목의 판정 관측 원인 줄 [kind, 배우, 박, 글] — 래치 처방과 따로, 엔진 기록(창 안 인사 수·박, 이른 인사 수·첫 시작,
 * 끝나지 않은 인사, 105박 커튼콜 네 세부 자세 bowClass)을 그대로 말한다. OBS0 = 인사 0회·이른 0회(래치가 없거나 거부 — 머리 경첩에 신호 없음),
 * OBS_WING(첫 시작) = 머리 경첩이 날개 바퀴 신호를 받는 계획(창 안 1회 106~107박 · 이른 24회 · 110박 시작 미완).
 */
const RV3_OBS0 = ['cause', null, 105, '인사 판정: 103~110박 창 안 인사 0회 · 이른 인사 0회 — 105박 커튼콜에 머리가 숙여지지 않음(세부 자세 1~4 머리 모두 안 숙임)'];
const RV3_OBS_WING = (first: number) => ['cause', null, 105, `인사 판정: 103~110박 창 안 인사 1회(106~107박) · 이른 인사 24회(첫 시작 ${first}박) · 110박에 시작한 인사는 끝나지 않음 — 105박 커튼콜에 머리가 숙여지지 않음(세부 자세 1~4 머리 모두 안 숙임)`];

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
  // 9단계(H3 계약 변경): 처방은 일반 문구('교대 전 박에 … 바퀴 주기·위상(조정)이나 장치 자리를 확인')·[7박 보기] 대신 교대 실패 지목(blameHandover)이
  //  계산으로 찾은 편집 '3박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 1)' [3박·막내]. 손 셈: 턱 못 pins [0]·snap → 8박(턱 필수)에 c = (8 + p) mod 4 = 0 ⇔ p = 0.
  //  후보(박 내림차순) 5박 가동 빼기 → 불발, 3박 조정 빼기 → 기본 4·2(n ≡ 2 발화) → 불발, 3박 값 바꾸기 위상 0(1·기본 2 제외 오름차순 첫째) → 해법 A → 성공
  it('D6 (O-9·9단계 H3) 잘못된 위상 + 6박 예비 턱 부채(연결 안 함): 8박 교대 실패 꼬리 = 가동 중인 빨래집게(2레일·1열)만, 첫 고칠 것 = 3박 막내 조정 값 바꾸기(못·캠 없음) — 따르면 8박 교대 성공·끝까지 성공', () => {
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
    const fix = lines.find((l) => l.kind === 'fix')!;
    expect([fix.actorId, fix.beat], seen).toEqual(['maknae', 3]);
    expect(fix.text, seen).toBe('막내: 턱 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — 3박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 1) — 그러면 8박 턱 교대 성공(다시 계산해 확인)');
    expect(lines.some((l) => /장치 자리를 확인 — 목표 윤곽과 겹치게/.test(l.text)), seen).toBe(false);
    expect(lines.some((l) => l.text.includes('못·캠')), seen).toBe(false);
    // 처방대로(3박 조정 4·1 → 4·0) 고친 계획을 처음부터: 8박 교대 성공, 예비 부채가 남아도 끝까지 성공
    const fixed = planOf('main', editItems(items, [[3, 'maknae']], [[3, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 0 }]]));
    const rf = simulate(level, fixed);
    expect(rf.reports[7]!.handovers.find((h) => h.roleId === 'jaw')!.ok).toBe(true);
    expect(rf.outcome.success).toBe(true);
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
  // 14단계 N2(바뀐 기대): 본 계산이 이 항목에 계산 처방을 내지 못해(7단계 줄은 단서) 묶음 몫 Q 로 찾은 두 편집 묶음이 첫 고칠 것 [막내, 1] — 7단계 줄은 그다음 고칠 것 [막내, 3].
  //  묶음대로(1박 집게 2레일·1열 + 3박 못 → 빨래집게) = T1 의 다시 걸기 계획 → 끝까지 성공, 하나씩만이면 8박 교대 실패
  it("D6 (7단계 E2 · 14단계 N2) T2: 첫 고칠 것 [막내, 1] '턱 8박(●) 교대 실패 — 두 곳을 함께 고치기: 1박 빨래집게 설치 칸을 2레일·1열로 바꾸기(지금 3레일·1열) · 3박 못 연결 작동기를 빨래집게로 바꾸기(지금 턱 부채) — …', 그다음 고칠 것 [막내, 3] '창 안의 연결 안 된 장치(빨래집게(3레일·1열))도 지금 자리로는 맞지 않음(3박 못을 옮겨 걸어도 장치 IoU …)', '맞는 자리' 없음 — 수치 = 옮겨 건 계획의 8박 장치 IoU, T1 은 옮기면 성공, 묶음대로면 끝까지 성공", () => {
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
    const fixes = lines.filter((l) => l.kind === 'fix');
    expect([fixes[0]!.actorId, fixes[0]!.beat, fixes[0]!.text], seen).toEqual([
      'maknae',
      1,
      '턱 8박(●) 교대 실패 — 두 곳을 함께 고치기: 1박 빨래집게 설치 칸을 2레일·1열로 바꾸기(지금 3레일·1열) · 3박 못 연결 작동기를 빨래집게로 바꾸기(지금 턱 부채) — 그러면 8박 턱 교대 성공(다시 계산해 확인)',
    ]);
    expect(lines.some((l) => l.text.startsWith('함께 고칠 것(')), seen).toBe(false); // 같은 배우
    const fix = fixes[1]!;
    expect([fix.actorId, fix.beat], seen).toEqual(['maknae', 3]);
    expect(fix.text, seen).toContain(`창 안의 연결 안 된 장치(빨래집게(3레일·1열))도 지금 자리로는 맞지 않음(3박 못을 옮겨 걸어도 장치 IoU ${iou} < 0.80) — 목표 윤곽과 겹치는 칸에 장치를 두고 못·캠 연결`);
    expect(lines.some((l) => l.text.includes('맞는 자리')), seen).toBe(false);
    // 묶음대로 = T1 다시 걸기 계획(집게 2레일·1열 + 3박 못 → 빨래집게) — 끝까지 성공 · 1박 칸만(= T1)·3박 다시 걸기만(위 re)은 8박 교대 실패
    expect(simulate(level, planOf('main', items({ r: 1, c: 0 }, 'clamp'))).outcome.success).toBe(true);
    expect(simulate(level, planOf('main', items({ r: 1, c: 0 }, 'jawFan')), { untilBeat: 8 }).reports[7]!.handovers[0]!.ok).toBe(false);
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
  //      8단계 처방 '옮겨 걸고 위상 0(교대 전 빈 박)' = 7박 주기 4·위상 0 → 8박 c = 0 발화 → 교대 성공 → 끝까지 성공.
  //      9단계(H4) 처방 '3박 못을 옮겨 걸고 5박 조정을 주기 4·위상 0으로 바꾸기' = T1 다시 걸기(5박 4·0 → 6박 가동 → 8박 c = 0 발화) → 끝까지 성공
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
      // 12단계 L8 (a): 다른 부위 줄의 빼기 지목은 계산 표지를 가짐
      others: [{ who: ['mat', 40], text: '다른 부위도 어긋남: 날개 42박(●)부터 — 40박 맏이: 날개 바퀴 정지(이 행동을 빼면 통과 — 다시 계산해 확인)' }],
      never: [],
      follow: [
        { label: '첫 고칠 것만(30·32박을 뺌)', items: [...without(o12, [[30, 'dul'], [32, 'dul']]), [40, 'mat', stop('wingWheel')]], success: false, first: '46박 POST_EXIT_CUE wing', later: true, tail: ['tail', null] },
        { label: '다른 부위 줄까지(30·32·40박을 뺌)', items: without(o12, [[30, 'dul'], [32, 'dul']]), success: true },
      ],
    },
    {
      // 9단계(H4 계약 변경): 위상 처방은 실제 계획 편집(phaseFixAt)으로 확인된 것 — '턱 바퀴 위상을 0으로 조정(교대 전 빈 박)'(가정) 대신
      //  '5박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 1)'(5박 조정 값을 바꿔 다시 계산해 8박 교대 성공). 5박 줄은 아래 9단계 H4 에서 따로 본다
      id: 'T1P1', levelId: 'main', items: t1(1, 'jawFan'), first: '20박 MISSED_BUS',
      roles: [], who: ['maknae', 3],
      fixHas: ['창 안의 연결 안 된 장치(빨래집게(2레일·1열))는 자리는 맞음 — 3박 못을 그 장치로 옮겨 걸고 5박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 1) — 그러면 8박 턱 교대 성공(다시 계산해 확인)'],
      causes: [],
      never: [/지금 자리로는 맞지 않음/, /맞는 자리의 장치/, /턱 바퀴 위상을 0으로 조정\(교대 전 빈 박\)/],
      follow: [
        { label: '3박 못 → 빨래집게 + 5박 주기 4·위상 0(= T1 다시 걸기)', items: t1(0, 'clamp'), success: true },
        { label: '(8단계 처방) 3박 못 → 빨래집게 + 7박 주기 4·위상 0', items: t1(1, 'clamp', [[7, 'maknae', tune('jawWheel', 4, 0)]]), success: true },
      ],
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
      others: [{ who: ['mat', 21], text: '다른 부위도 어긋남: 턱 24박(●)부터 — 21박 맏이: 턱 바퀴 정지(이 행동을 빼면 통과 — 다시 계산해 확인)' }], // 12단계 L8 (a)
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

// ═════════════════════════════════════════════════════════════════════════════
// 9단계(검수 추가): 8단계 완결성 검토관 공백 H1·H3·H4·H5 — 대표 사례의 첫 고칠 것 [배우, 박]·처방 문구를 화면 순수 함수(diagnoseFailure)로 고정하고,
//  그 처방대로 고친 계획을 처음부터 돌린 simulate 로 '그 교대 성공'·'첫 실패 해소 또는 뒤로'를 독립 확인한다. 계획은 기준 해법 항목을 고쳐 여기 다시 적는다
//  (tests/fixtures/blamePlans.ts 를 읽지 않음). 저장 대조군(main-wrong-phase·main-double-yawn)은 다시 적은 항목이 저장본과 같은지도 본다.
// 손 셈(규칙): 필수 박 R-4.4(턱 n ≡ 0 mod 4, 꼬리 홀수, 날개 n ≡ 2·3 mod 4), 카운터 c = (n + 위상) mod 주기(R-6.2), 못 pins 턱 [0]·꼬리 [1]·쌍못 [0,1](R-6.3),
//  턱 못 snap·쌍못(날개 회전팔) toggle, 캠은 profile[c] 절대 자세(R-6.4), 조정·정지·재가동은 다음 박부터(R-5.9), 종합 무대 바퀴 기본값 턱 4·2·꼬리 4·1·날개 4·0,
//  허용 주기 [2, 4], 같은 박 같은 작동기 연결은 배우 순(막내 → 둘째 → 맏이)으로 앞선 배우가 이김(R-12.9). 교대 실패 → 그 배우가 손을 못 떼 마감 박에 MISSED_BUS.
// ═════════════════════════════════════════════════════════════════════════════
describe('D6 (9단계 H1·H3·H4·H5) 처방 [배우, 박]을 따라 고치면 그 교대가 성공하고 첫 실패가 풀린다 — 계획을 다시 적고 처음부터 돌린 simulate', () => {
  const tune = (wheel: 'tailWheel' | 'wingWheel' | 'jawWheel', period: number, phase: number): Action => ({ type: 'tune', wheel, period, phase });
  const walk: Action = { type: 'move', path: [{ r: CELLS.pass.r, c: CELLS.pass.c }], gait: 'walk' };
  const walkOut: Action = { type: 'move', path: [{ exit: 'trap' }], gait: 'walk' };
  const HO = (holder: string, part: string) => `${holder}: ${part} 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — `;
  const SUSP = '의심(오차 +4·노출 +10)이 한도에 닿지 않게 — ';
  const JAW_HOLD = '턱 장치는 필수 박(●)마다 움직이고 빈 박(○)엔 그 자세를 지켜야 함 — ';
  const panel = (levelId: string, items: Item[]) => {
    const level = getLevel(levelId);
    const plan = planOf(levelId, items);
    const f = simulate(level, plan).outcome.failures[0]!;
    const lines = diagFor(level, plan, f);
    const seen = JSON.stringify(lines.map((l) => `${l.kind}:${l.actorId ?? '-'}:${l.beat ?? '-'}:${l.text}`));
    return { level, plan, f, lines, seen, fixes: lines.filter((l) => l.kind === 'fix') };
  };
  /** T 박에 그 역할 교대 성공? (처음부터, 판정 포함) */
  const handoverAt = (levelId: string, items: Item[], T: number, roleId: string) =>
    simulate(getLevel(levelId), planOf(levelId, items), { untilBeat: T }).reports[T - 1]!.handovers.find((h) => h.roleId === roleId)?.ok ?? null;
  const outcome = (levelId: string, items: Item[]) => {
    const r = simulate(getLevel(levelId), planOf(levelId, items));
    const f = r.outcome.failures[0];
    return { success: r.outcome.success, beat: f?.beat ?? null, text: f ? `${f.beat}박 ${f.reason}${f.roleId ? ` ${f.roleId}` : ''}${f.actorId ? ` ${f.actorId}` : ''}` : '-', r };
  };
  const sameAsSaved = (solId: string, items: Item[]) => {
    const key = (p: Plan) => p.entries.map((e) => JSON.stringify([e.beat, e.actor, e.action])).sort();
    expect(key(planOf('main', items))).toEqual(key(SOLUTIONS.find((s) => s.id === solId)!.plan));
  };

  // ── H3: 교대 실패(막차 놓침) 처방 = 교대 실패 지목(blameHandover)이 계산으로 찾은 편집 하나 ──
  //  WP_A_JAW3  해법 A 3박 턱 4·0 → 4·3: 8박 c = 11 mod 4 = 3 → 불발 → 8박 교대 실패 → 20박 MISSED_BUS(막내).
  //             후보: 5박 가동 빼기(바퀴 멈춤 → 불발) ✗, 3박 조정 빼기(기본 4·2 → 8박 c = 2) ✗, 3박 값 위상 0(3·기본 2 제외 오름차순 첫째) → 해법 A ✓
  //  WP_A_WING1 해법 A 5박 날개 4·2 → 4·1: 쌍못 발화 c = (n + 1) mod 4 ∈ {0,1} ⇔ n ≡ 3,0(해법 A 는 n ≡ 2,3 — 날개 필수 박) → 39박에 교대 자세가 아님 → 실패 → 45박 MISSED_BUS(맏이).
  //             8박 가동 빼기 ✗, 5박 조정 빼기(기본 4·0) ✗(그 계획은 31박 의심으로 먼저 끝남), 5박 값 위상 2(1·기본 0 제외 오름차순 첫째) → 해법 A ✓
  //  WP_B_W7    해법 B + 7박 막내 날개 4·3(5박 맏이 4·2 를 덮음): 날개 캠 profile[(n+3) mod 4] 가 한 칸 어긋나 31박 날개 교대 실패 → 45박 MISSED_BUS(맏이).
  //             가장 늦은 후보 7박 조정 빼기 → 5박 4·2 가 남아 해법 B ✓ (지목 배우 = 막내 — 교대하지 못한 맏이가 아님)
  //  WP_B_TAIL2 해법 B 2박 꼬리 4·0 → 4·2: 꼬리 캠이 반 주기 어긋나 15박 꼬리 교대 실패 → 35박 MISSED_BUS(둘째). 2박 값 위상 0(2·기본 1 제외) → 해법 B ✓
  //  WP_R1_JAW1 리허설 1 해법 3박 턱 4·0 → 4·1: 8박 c = 1 → 불발 → 16박(막내 마감) MISSED_BUS. 3박 값 위상 0 → 리허설 1 해법 ✓
  //  WRONG_PHASE 저장 대조군 main-wrong-phase(= 해법 A 3박 턱 4·1): WP_A_JAW3 과 같은 순서 → 3박 값 위상 0
  const H3: Array<{ id: string; levelId: string; items: Item[]; first: string; holder: string; part: string; roleId: 'jaw' | 'tail' | 'wing'; T: number; who: [string, number]; edit: string; fixed: Item[]; saved?: string }> = [
    {
      id: 'WP_A_JAW3', levelId: 'main', items: editItems(MAIN_A_ITEMS, [[3, 'maknae']], [[3, 'maknae', tune('jawWheel', 4, 3)]]), first: '20박 MISSED_BUS maknae',
      holder: '막내', part: '턱', roleId: 'jaw', T: 8, who: ['maknae', 3], edit: '3박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 3)', fixed: MAIN_A_ITEMS,
    },
    {
      id: 'WP_A_WING1', levelId: 'main', items: editItems(MAIN_A_ITEMS, [[5, 'mat']], [[5, 'mat', tune('wingWheel', 4, 1)]]), first: '45박 MISSED_BUS mat',
      holder: '맏이', part: '날개', roleId: 'wing', T: 39, who: ['mat', 5], edit: '5박 조정을 주기 4·위상 2로 바꾸기(지금 주기 4·위상 1)', fixed: MAIN_A_ITEMS,
    },
    {
      id: 'WP_B_W7', levelId: 'main', items: editItems(MAIN_B_ITEMS, [], [[7, 'maknae', tune('wingWheel', 4, 3)]]), first: '45박 MISSED_BUS mat',
      holder: '맏이', part: '날개', roleId: 'wing', T: 31, who: ['maknae', 7], edit: '7박 조정을 빼기', fixed: MAIN_B_ITEMS,
    },
    {
      id: 'WP_B_TAIL2', levelId: 'main', items: editItems(MAIN_B_ITEMS, [[2, 'dul']], [[2, 'dul', tune('tailWheel', 4, 2)]]), first: '35박 MISSED_BUS dul',
      holder: '둘째', part: '꼬리', roleId: 'tail', T: 15, who: ['dul', 2], edit: '2박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 2)', fixed: MAIN_B_ITEMS,
    },
    {
      id: 'WP_R1_JAW1', levelId: 'rehearsal1', items: editItems(REH1_A_ITEMS, [[3, 'maknae']], [[3, 'maknae', tune('jawWheel', 4, 1)]]), first: '16박 MISSED_BUS maknae',
      holder: '막내', part: '턱', roleId: 'jaw', T: 8, who: ['maknae', 3], edit: '3박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 1)', fixed: REH1_A_ITEMS,
    },
    {
      id: 'WRONG_PHASE', levelId: 'main', items: editItems(MAIN_A_ITEMS, [[3, 'maknae']], [[3, 'maknae', tune('jawWheel', 4, 1)]]), first: '20박 MISSED_BUS maknae',
      holder: '막내', part: '턱', roleId: 'jaw', T: 8, who: ['maknae', 3], edit: '3박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 1)', fixed: MAIN_A_ITEMS, saved: 'main-wrong-phase',
    },
  ];
  for (const c of H3) {
    it(`D6 (9단계 H3) ${c.id}: 첫 실패 ${c.first} — 첫 고칠 것 [${c.who.join(', ')}] '${c.edit} — 그러면 ${c.T}박 ${c.part} 교대 성공(다시 계산해 확인)', 따르면 ${c.T}박 교대 성공·끝까지 성공`, () => {
      if (c.saved) sameAsSaved(c.saved, c.items);
      const { f, lines, seen, fixes } = panel(c.levelId, c.items);
      expect(`${f.beat}박 ${f.reason} ${f.actorId}`).toBe(c.first);
      expect(handoverAt(c.levelId, c.items, c.T, c.roleId), `${c.id} 원래 ${c.T}박 교대`).toBe(false);
      const fix = fixes[0]!;
      expect([fix.actorId, fix.beat], seen).toEqual(c.who);
      expect(fix.text, seen).toBe(`${HO(c.holder, c.part)}${c.edit} — 그러면 ${c.T}박 ${c.part} 교대 성공(다시 계산해 확인)`);
      // 일반 문구('교대 전 박에 … 바퀴 주기·위상(조정)이나 장치 자리를 확인 — 목표 윤곽과 겹치게')·'장치 레일'은 없다(8단계 wingphase 26건 중 22건이 일반 문구였음)
      expect(lines.some((l) => /장치 자리를 확인 — 목표 윤곽과 겹치게|장치 레일/.test(l.text)), seen).toBe(false);
      // 처방대로 고친 계획(독립 계산): 그 교대 성공, 끝까지 성공(= 기준 해법)
      expect(handoverAt(c.levelId, c.fixed, c.T, c.roleId)).toBe(true);
      expect(outcome(c.levelId, c.fixed).success).toBe(true);
    });
  }

  it('D6 (9단계 H3) WP_A_WING1: 빼기는 답이 아님 — 5박 조정을 빼면(기본 4·0) 39박 교대 실패·31박 의심으로 먼저 끝남, 8박 가동을 빼도 39박 교대 실패(값 바꾸기가 처음 고쳐지는 편집)', () => {
    const items = editItems(MAIN_A_ITEMS, [[5, 'mat']], [[5, 'mat', tune('wingWheel', 4, 1)]]);
    const drop5 = editItems(items, [[5, 'mat']]);
    expect(handoverAt('main', drop5, 39, 'wing')).toBe(false);
    expect(outcome('main', drop5).text).toBe('31박 SUSPICION');
    expect(handoverAt('main', editItems(items, [[8, 'mat']]), 39, 'wing')).toBe(false);
  });

  // ── 9단계 보완(검수 2회차): 처방 따라하기 막는 결함 R211 — 교대 실패 처방이 의심을 늘려 패널 실패 박 전에 새 실패를 만드는 편집을 고르지 않음 ──
  //  R211 해법 A + 6박 막내 날개 2·0 + 33박 맏이 날개 4·2: 쌍못(toggle) 6박부터 매 박 발화 → 빈 박 오차, 33박 4·2 로 발화 박은 돌아오지만 토글 홀짝이 뒤집혀
  //       39박(날개 ●) 교대 자세가 반대 → 교대 실패 → 45박 MISSED_BUS(맏이). 원래 판정 의심 40박 92.
  //       보완 전 첫 고칠 것 '33박 조정을 주기 4·위상 1로 바꾸기'는 39박 교대는 고치지만(발화 n ≡ 3,0 → 홀짝 맞음) 빈 박 36·40·44 에 날개가 움직여
  //       40박 의심 100 → 40박 SUSPICION(첫 실패가 5박 앞당겨짐 = 편집이 만든 실패). 보완 뒤 = 6박 조정 빼기 → 5박 4·2 가 남아 해법 A
  it("D6 (9단계 보완) R211: 첫 고칠 것 [막내, 6] '6박 조정을 빼기 — 그러면 39박 날개 교대 성공(다시 계산해 확인)' — 따르면 끝까지 성공 / 보완 전 처방(33박 4·1)은 39박 교대는 성공하지만 40박 의심 92 → 100 으로 첫 실패를 앞당김", () => {
    const R211: Item[] = editItems(MAIN_A_ITEMS, [], [[6, 'maknae', tune('wingWheel', 2, 0)], [33, 'mat', tune('wingWheel', 4, 2)]]);
    const { f, lines, seen, fixes } = panel('main', R211);
    expect(`${f.beat}박 ${f.reason} ${f.actorId}`).toBe('45박 MISSED_BUS mat');
    const orig = outcome('main', R211);
    expect(orig.r.reports[39]!.suspicionAfter).toBe(92);
    expect(handoverAt('main', R211, 39, 'wing')).toBe(false);
    expect([fixes[0]!.text, fixes[0]!.actorId, fixes[0]!.beat], seen).toEqual([`${HO('맏이', '날개')}6박 조정을 빼기 — 그러면 39박 날개 교대 성공(다시 계산해 확인)`, 'maknae', 6]);
    // 보완 전 처방과 그 잔여 예고는 어느 줄에도 없다
    expect(lines.some((l) => /33박 조정을 주기 4·위상 1|40박 의심 한도/.test(l.text) || (l.kind === 'fix' && l.beat === 33)), seen).toBe(false);
    // 처방대로(6박 막내 조정 빼기 = 해법 A): 39박 교대 성공·끝까지 성공
    const fixed = editItems(R211, [[6, 'maknae']]);
    expect(handoverAt('main', fixed, 39, 'wing')).toBe(true);
    expect(outcome('main', fixed).success).toBe(true);
    // 대조(보완 전 처방): 33박 4·1 — 교대 단정 자체는 참이지만 40박 의심이 원래 92 에서 100 이 되어 첫 실패가 45 → 40박으로 앞당겨짐
    const old = editItems(R211, [[33, 'mat']], [[33, 'mat', tune('wingWheel', 4, 1)]]);
    expect(handoverAt('main', old, 39, 'wing')).toBe(true);
    const o = outcome('main', old);
    expect(o.text).toBe('40박 SUSPICION');
    expect(o.r.reports[39]!.suspicionAfter).toBe(100);
  });

  // ── H4: 옮겨 걸기 위상 처방은 실제 계획 편집(phaseFixAt)으로 확인된 것 — 연결 박 줄 + 조정 박 줄 ──
  //  T1P1  T1(3박 못 → 턱 부채, 집게 2레일·1열) + 5박 턱 4·1: 3박 못을 집게로 옮겨 걸고 5박 조정을 4·0 으로 바꾸면 T1 다시 걸기 → 8박 c = 0 발화 → 성공.
  //        옮겨 걸기만 하면 8박 c = 1 → 불발 → 실패(조정 박 줄이 필요한 까닭)
  //  TAIL_D1 해법 A 에서 둘째 꼬리 2·6·8박을 빼고 6박 꼬리 부채(2레일·3열) 설치 + 8박 꼬리 못 → 꼬리 부채 + 10박 꼬리 4·0 + 12박 가동:
  //        꼬리 회전팔(1레일·5열)은 자리는 맞지만 연결 안 됨 → 19박 교대 실패 → 35박 MISSED_BUS(둘째). 꼬리 못 pins [1]·toggle, 주기 4 →
  //        발화 n ≡ 1 − p (mod 4). 옮겨 걸기만(위상 0 → 21·25…박 발화, 13·17박 발화로 토글 홀짝이 19박에 반대) 실패, 10박 조정 위상 2 → 19박 교대 성공
  //  PF_A_WING0 해법 A 5박 날개 4·2 → 4·0: 31박 SUSPICION 이 먼저(날개 빈 박에 움직임). 8단계 가정 위상(39박 시작에서만 위상 1)은 실제 5박 조정 값으로 바꾸면 실패,
  //        처방 = 5박 조정을 위상 2 로(= 해법 A) → 성공. 버튼 = 조정을 바꿀 박(5박 맏이)
  const t1 = (phase: number, nailTo: 'clamp' | 'jawFan'): Item[] =>
    editItems(MAIN_A_ITEMS, [[1, 'maknae'], [2, 'maknae'], [3, 'maknae'], [5, 'maknae']], [
      [1, 'maknae', { type: 'install', tool: 'clamp', cell: { r: 1, c: 0 } }],
      [2, 'maknae', { type: 'install', tool: 'jawFan', cell: { r: 1, c: 1 } }],
      [3, 'maknae', { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: nailTo }],
      [5, 'maknae', tune('jawWheel', 4, phase)],
      [6, 'maknae', { type: 'start', wheel: 'jawWheel' }],
    ]);
  const tailNail = (actuator: 'tailFan' | 'tailArm'): Action => ({ type: 'attach', tool: 'tailNail', source: 'tailWheel', actuator });
  const tailD1 = (nailTo: 'tailFan' | 'tailArm', phase: number): Item[] =>
    editItems(MAIN_A_ITEMS, [[2, 'dul'], [6, 'dul'], [8, 'dul']], [
      [6, 'dul', { type: 'install', tool: 'tailFan', cell: { r: 1, c: 2 } }],
      [8, 'dul', tailNail(nailTo)],
      [10, 'dul', tune('tailWheel', 4, phase)],
      [12, 'dul', { type: 'start', wheel: 'tailWheel' }],
    ]);

  it("D6 (9단계 H4) T1P1: 첫 고칠 것 [막내, 3] '3박 못을 그 장치로 옮겨 걸고 5박 조정을 주기 4·위상 0으로 바꾸기 … 그러면 8박 턱 교대 성공', 다음 고칠 것 [막내, 5] — 둘 다 따르면 성공, 옮겨 걸기만은 실패", () => {
    const { lines, seen, fixes } = panel('main', t1(1, 'jawFan'));
    expect([fixes[0]!.actorId, fixes[0]!.beat], seen).toEqual(['maknae', 3]);
    expect(fixes[0]!.text, seen).toContain('3박 못을 그 장치로 옮겨 걸고 5박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 1) — 그러면 8박 턱 교대 성공(다시 계산해 확인)');
    expect([fixes[1]!.text, fixes[1]!.actorId, fixes[1]!.beat], seen).toEqual(['함께 고칠 것(3박 옮겨 걸기와 함께) — 5박 막내: 턱 바퀴 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 1)', 'maknae', 5]);
    expect(lines.some((l) => /턱 바퀴 위상을 0으로 조정\(교대 전 빈 박\)/.test(l.text)), seen).toBe(false);
    expect(handoverAt('main', t1(1, 'clamp'), 8, 'jaw')).toBe(false); // 옮겨 걸기만
    expect(handoverAt('main', t1(0, 'clamp'), 8, 'jaw')).toBe(true); // 두 줄 모두
    expect(outcome('main', t1(0, 'clamp')).success).toBe(true);
  });

  it("D6 (9단계 H4) 꼬리 D1(토글 역할): 첫 고칠 것 [둘째, 8] '8박 꼬리 못을 그 장치로 옮겨 걸고 10박 조정을 주기 4·위상 2로 바꾸기 …', 다음 고칠 것 [둘째, 10] — 둘 다 따르면 19박 교대 성공·첫 실패가 35박 뒤로, 옮겨 걸기만은 실패", () => {
    const { f, seen, fixes } = panel('main', tailD1('tailFan', 0));
    expect(`${f.beat}박 ${f.reason} ${f.actorId}`).toBe('35박 MISSED_BUS dul');
    expect([fixes[0]!.actorId, fixes[0]!.beat], seen).toEqual(['dul', 8]);
    expect(fixes[0]!.text, seen).toBe(
      `${HO('둘째', '꼬리')}연결된 장치가 목표와 거의 겹치지 않음: 창 안의 연결 안 된 장치(꼬리 회전팔(1레일·5열))는 자리는 맞음 — ` +
        '8박 꼬리 못을 그 장치로 옮겨 걸고 10박 조정을 주기 4·위상 2로 바꾸기(지금 주기 4·위상 0) — 그러면 19박 꼬리 교대 성공(다시 계산해 확인) / ' +
        '또는 교대 전 박에 꼬리 부채(2레일·3열)의 바퀴 주기·위상(조정)이나 장치 자리를 확인 — 목표 윤곽과 겹치게',
    );
    expect([fixes[1]!.text, fixes[1]!.actorId, fixes[1]!.beat], seen).toEqual(['함께 고칠 것(8박 옮겨 걸기와 함께) — 10박 둘째: 꼬리 바퀴 조정을 주기 4·위상 2로 바꾸기(지금 주기 4·위상 0)', 'dul', 10]);
    expect(handoverAt('main', tailD1('tailArm', 0), 19, 'tail')).toBe(false); // 옮겨 걸기만
    expect(handoverAt('main', tailD1('tailArm', 2), 19, 'tail')).toBe(true); // 두 줄 모두
    const o = outcome('main', tailD1('tailArm', 2));
    expect(o.beat!, o.text).toBeGreaterThan(f.beat); // 처방이 약속한 것(19박 교대)은 성립, 첫 실패는 뒤로(관측: 45박 꼬리 — 주기 4 꼬리 못이 잠금 뒤 큐를 못 맞춤)
  });

  it("D6 (9단계 H4) main-A 날개 4·0(PF_A_WING0): 31박 의심 패널 첫 고칠 것 [맏이, 5] '5박 조정을 주기 4·위상 2로 바꾸기(지금 주기 4·위상 0) — 39박 날개 교대도 성립' — 따르면 성공, 가정 위상 1 을 5박에 넣으면 39박 교대 실패", () => {
    const items = editItems(MAIN_A_ITEMS, [[5, 'mat']], [[5, 'mat', tune('wingWheel', 4, 0)]]);
    const { f, seen, fixes } = panel('main', items);
    expect(`${f.beat}박 ${f.reason}`).toBe('31박 SUSPICION');
    expect([fixes[0]!.text, fixes[0]!.actorId, fixes[0]!.beat], seen).toEqual([`${SUSP}5박 조정을 주기 4·위상 2로 바꾸기(지금 주기 4·위상 0) — 39박 날개 교대도 성립`, 'mat', 5]);
    expect(outcome('main', MAIN_A_ITEMS).success).toBe(true); // 처방 = 해법 A
    const hypo = editItems(items, [[5, 'mat']], [[5, 'mat', tune('wingWheel', 4, 1)]]);
    expect(handoverAt('main', hypo, 39, 'wing')).toBe(false);
    expect(outcome('main', hypo).text).toBe('45박 MISSED_BUS mat');
  });

  // ── H1: 의심 패널은 교대를 앞둔 장치(위상만 틀려 교대 박에 창 밖)의 연결·설치를 빼라고 하지 않는다 ──
  //  R144 해법 B + 6박 막내 못(턱 바퀴 → 꼬리 부채, 같은 박 둘째 꼬리 캠 연결은 R-12.9 로 거부) + 7박 막내 날개 4·3 + 13박 맏이 턱 4·1 → 30박 의심 100.
  //       31박 날개 교대를 앞둔 날개 부채는 날개 캠으로 날개 바퀴에 연결된 채(위상만 틀림) — 그 연결(4박 맏이)을 빼면 7박을 고쳐도 31박 교대가 영영 실패(8단계 B1 재발).
  //       첫 고칠 것 = 6박 연결 빼기: 30박까지 실패 0·의심 88, 15박 꼬리 교대 성공, 첫 실패 33박으로 뒤로. 6·7박을 빼면 31박 날개 교대 성공(교대를 잃지 않음)
  //  R31  해법 B + 9박 막내 날개 4·3 + 14박 둘째 꼬리 부채 1레일·5열로 옮기기 + 17박 맏이 날개 4·0 → 33박 의심. 첫 고칠 것 = 14박 옮기기 빼기(15박 꼬리 교대 성공)
  //  R155 해법 B + 7박 막내 날개 4·3 + 29박 맏이 턱 4·1 → 41박 의심. 날개 캠 연결 빼기 처방 없음, 7박 막내 날개 조정 줄
  const nailTail: Action = { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'tailFan' };
  const R144: Item[] = editItems(MAIN_B_ITEMS, [], [[6, 'maknae', nailTail], [7, 'maknae', tune('wingWheel', 4, 3)], [13, 'mat', tune('jawWheel', 4, 1)]]);
  const R31: Item[] = editItems(MAIN_B_ITEMS, [], [[9, 'maknae', tune('wingWheel', 4, 3)], [14, 'dul', { type: 'shift', actuator: 'tailFan', cell: { r: 0, c: 4 } }], [17, 'mat', tune('wingWheel', 4, 0)]]);
  const R155: Item[] = editItems(MAIN_B_ITEMS, [], [[7, 'maknae', tune('wingWheel', 4, 3)], [29, 'mat', tune('jawWheel', 4, 1)]]);
  const noWingCamDrop = (lines: Array<{ kind: string; beat: number | null; actorId: string | null; text: string }>) =>
    !lines.some((l) => /4박 (?:날개 캠 )?연결을 빼|날개 캠 연결을 빼/.test(l.text) || (l.kind === 'fix' && l.beat === 4 && l.actorId === 'mat'));

  it("D6 (9단계 H1) R144: 첫 고칠 것 [막내, 6] '6박 연결을 빼거나 못·캠 연결(…)을 바꾸기 — 15박 꼬리 교대도 성립'(4박 날개 캠 연결 빼기 없음) — 따르면 30박까지 실패 0·의심 88·첫 실패 33박, 31박 날개 교대를 잃지 않음", () => {
    const { f, lines, seen, fixes } = panel('main', R144);
    expect(`${f.beat}박 ${f.reason}`).toBe('30박 SUSPICION');
    expect([fixes[0]!.text, fixes[0]!.actorId, fixes[0]!.beat], seen).toEqual([`${SUSP}6박 연결을 빼거나 못·캠 연결(어느 바퀴·어느 장치)을 바꾸기 — 15박 꼬리 교대도 성립`, 'maknae', 6]);
    expect(lines.some((l) => l.kind === 'cause' && l.text === '6박 막내: 못을 턱 바퀴에 고정하고 꼬리 부채에 연결 — 이 행동을 빼면 30박까지 의심 88 < 100, 15박 꼬리 교대도 성공(다시 계산해 확인)'), seen).toBe(true);
    expect(noWingCamDrop(lines), seen).toBe(true);
    const fixed = editItems(R144, [[6, 'maknae']]);
    const o = outcome('main', fixed);
    expect(o.r.reports.slice(0, 30).flatMap((x) => x.failures)).toEqual([]);
    expect(o.r.reports[29]!.suspicionAfter).toBe(88);
    expect(o.text).toBe('33박 SUSPICION');
    expect(handoverAt('main', fixed, 15, 'tail')).toBe(true);
    // 31박 날개 교대를 잃지 않음: 처방 + 7박 날개 조정까지 빼면 31박 교대 성공 / 옛 처방(4박 날개 캠 연결 빼기) + 7박을 빼면 31박 교대 실패(장치가 연결 안 됨)
    expect(handoverAt('main', editItems(R144, [[6, 'maknae'], [7, 'maknae']]), 31, 'wing')).toBe(true);
    expect(handoverAt('main', editItems(R144, [[4, 'mat'], [7, 'maknae']]), 31, 'wing')).toBe(false);
    expect(outcome('main', editItems(R144, [[6, 'maknae'], [7, 'maknae'], [13, 'mat']])).success).toBe(true); // 더한 실수 셋을 모두 빼면 = 해법 B
  });

  it("D6 (9단계 H1) R31: 첫 고칠 것 [둘째, 14] '14박 꼬리 부채 옮기기를 빼거나 원래 자리(3레일·5열)로 되돌리기 — 15박 꼬리 교대도 성립' — 따르면 33박까지 의심 실패 없음·15박 꼬리 교대 성공 / R155: 날개 캠 연결 빼기 처방 없음", () => {
    const r31 = panel('main', R31);
    expect(`${r31.f.beat}박 ${r31.f.reason}`).toBe('33박 SUSPICION');
    expect([r31.fixes[0]!.text, r31.fixes[0]!.actorId, r31.fixes[0]!.beat], r31.seen).toEqual([`${SUSP}14박 꼬리 부채 옮기기를 빼거나 원래 자리(3레일·5열)로 되돌리기 — 15박 꼬리 교대도 성립`, 'dul', 14]);
    expect(noWingCamDrop(r31.lines), r31.seen).toBe(true);
    const fixed = editItems(R31, [[14, 'dul']]);
    expect(outcome('main', fixed).r.outcome.failures.some((x) => x.reason === 'SUSPICION' && x.beat <= 33)).toBe(false);
    expect(handoverAt('main', fixed, 15, 'tail')).toBe(true);
    const r155 = panel('main', R155);
    expect(`${r155.f.beat}박 ${r155.f.reason}`).toBe('41박 SUSPICION');
    expect(noWingCamDrop(r155.lines), r155.seen).toBe(true);
    expect(r155.lines.some((l) => l.kind === 'fix' && l.beat === 7 && l.actorId === 'maknae' && /날개/.test(l.text)), r155.seen).toBe(true);
  });

  // ── H5: 잠금 뒤 걸쇠 유지 '움직임'(moved=true) 갈래도 반사실 지목 ──
  //  R1b 리허설 1 해법 − 9박 퇴장 + 9박 막내 턱 2·0 + 10박 퇴장: 10박부터 c = n mod 2 = 0 ⇔ 짝수 박마다 snap → 10박(턱 빈 박) 발화 → F = 10(hold), 잠금 뒤 14박 첫 실패.
  //      9박 조정을 빼면 4·0 그대로 → 통과. R1d 는 9박 4·1 → n ≡ 3 → 11박(잠금 뒤 빈 박) 발화 → 첫 실패 11.
  //  R2b 리허설 2 해법 + 2박 막내 턱 2·0: 사전 설치 턱(가동 중 4·0)이 3박부터 짝수 박마다 발화 → 6박(빈 박) F, 잠금 뒤 10박 첫 실패. 2박을 빼면 통과
  //  DOUBLE_YAWN 저장 대조군 main-double-yawn(= 해법 A 3박 턱 2·0): 어떤 빼기도 8박 교대를 깸 → 값 바꾸기 '3박 조정을 주기 4·위상 0으로'(해법 설명의 조정 박)
  const H5: Array<{ id: string; levelId: string; items: Item[]; first: string; cause: string; fix: string; who: [string, number]; fixed: Item[]; saved?: string }> = [
    {
      id: 'R1b', levelId: 'rehearsal1', items: editItems(REH1_A_ITEMS, [[9, 'maknae']], [[9, 'maknae', tune('jawWheel', 2, 0)], [10, 'maknae', walkOut]]), first: '14박 POST_EXIT_CUE jaw',
      cause: '9박 막내: 턱 바퀴를 주기 2·위상 0으로 조정 — 이 행동을 빼면 10박(○) 턱 제자리가 통과함(다시 계산해 확인)',
      fix: `${JAW_HOLD}9박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 4·위상 0)`, who: ['maknae', 9],
      fixed: editItems(REH1_A_ITEMS, [[9, 'maknae']], [[10, 'maknae', walkOut]]),
    },
    {
      id: 'R1d', levelId: 'rehearsal1', items: editItems(REH1_A_ITEMS, [[9, 'maknae']], [[9, 'maknae', tune('jawWheel', 4, 1)], [10, 'maknae', walkOut]]), first: '11박 POST_EXIT_CUE jaw',
      cause: '9박 막내: 턱 바퀴를 주기 4·위상 1로 조정 — 이 행동을 빼면 11박(○) 턱 제자리가 통과함(다시 계산해 확인)',
      fix: `${JAW_HOLD}9박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 4·위상 0)`, who: ['maknae', 9],
      fixed: editItems(REH1_A_ITEMS, [[9, 'maknae']], [[10, 'maknae', walkOut]]),
    },
    {
      id: 'R2b', levelId: 'rehearsal2', items: [[6, 'maknae', walk], [7, 'maknae', walkOut], [2, 'maknae', tune('jawWheel', 2, 0)]], first: '10박 POST_EXIT_CUE jaw',
      cause: '2박 막내: 턱 바퀴를 주기 2·위상 0으로 조정 — 이 행동을 빼면 6박(○) 턱 제자리가 통과함(다시 계산해 확인)',
      fix: `${JAW_HOLD}2박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 4·위상 0)`, who: ['maknae', 2],
      fixed: [[6, 'maknae', walk], [7, 'maknae', walkOut]],
    },
    {
      id: 'DOUBLE_YAWN', levelId: 'main', items: editItems(MAIN_A_ITEMS, [[3, 'maknae']], [[3, 'maknae', tune('jawWheel', 2, 0)]]), first: '46박 POST_EXIT_CUE jaw', saved: 'main-double-yawn',
      cause: '3박 막내: 턱 바퀴를 주기 2·위상 0으로 조정 — 조정을 주기 4·위상 0으로 바꾸면 10박(○) 턱 제자리가 통과함(다시 계산해 확인)',
      fix: `${JAW_HOLD}3박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 2·위상 0)`, who: ['maknae', 3],
      fixed: MAIN_A_ITEMS,
    },
  ];
  for (const c of H5) {
    it(`D6 (9단계 H5) ${c.id}: 첫 실패 ${c.first}(걸쇠 유지 '움직임') — 첫 고칠 것 [${c.who.join(', ')}] 계산된 지목(일반 문구 '바퀴 주기·위상·못 확인' 아님), 따르면 성공`, () => {
      if (c.saved) sameAsSaved(c.saved, c.items);
      const { f, lines, seen, fixes } = panel(c.levelId, c.items);
      expect(`${f.beat}박 ${f.reason} ${f.roleId}`).toBe(c.first);
      expect(lines[0]!.text, seen).toMatch(new RegExp(`^${f.beat}박\\(턱 빈 박\\)에 턱 장치가 제자리를 지키지 못함 — 엉뚱한 박에 움직임`));
      expect(lines.some((l) => l.kind === 'cause' && l.text === c.cause && l.actorId === c.who[0] && l.beat === c.who[1]), seen).toBe(true);
      expect([fixes[0]!.text, fixes[0]!.actorId, fixes[0]!.beat], seen).toEqual([c.fix, ...c.who]);
      expect(lines.some((l) => /바퀴 주기·위상·못 확인/.test(l.text)), seen).toBe(false);
      expect(outcome(c.levelId, c.fixed).success).toBe(true);
    });
  }
});

describe('D6 (10단계 J1·J2·J3·J4) 처방 [배우, 박]을 따라 고치면 목표가 고쳐지고 원래 성공하던 교대를 잃지 않으며 첫 실패가 풀리거나 뒤로 간다 — 계획을 다시 적고 처음부터 돌린 simulate', () => {
  const tune = (wheel: 'tailWheel' | 'wingWheel' | 'jawWheel', period: number, phase: number): Action => ({ type: 'tune', wheel, period, phase });
  const attach = (tool: string, source: string, actuator: string): Action => ({ type: 'attach', tool, source, actuator }) as Action;
  const start = (wheel: 'wingWheel' | 'jawWheel'): Action => ({ type: 'start', wheel });
  const HO = (holder: string, part: string) => `${holder}: ${part} 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — `;
  const INTRUDER = (part: string) => `${part} 창에 다른 장치 그림자가 들면 ${part} 큐가 어긋남 — `;
  const JAW_HOLD = '턱 장치는 필수 박(●)마다 움직이고 빈 박(○)엔 그 자세를 지켜야 함 — ';
  const REH2_A: Item[] = SOLUTIONS.find((s) => s.id === 'reh2-A')!.plan.entries.map((e) => [e.beat, e.actor, e.action] as Item);
  const panel = (levelId: string, items: Item[]) => {
    const level = getLevel(levelId);
    const plan = planOf(levelId, items);
    const f = simulate(level, plan).outcome.failures[0]!;
    const lines = diagFor(level, plan, f);
    const seen = JSON.stringify(lines.map((l) => `${l.kind}:${l.actorId ?? '-'}:${l.beat ?? '-'}:${l.text}`));
    return { f, lines, seen, fix: lines.find((l) => l.kind === 'fix')! };
  };
  const run = (levelId: string, items: Item[]) => simulate(getLevel(levelId), planOf(levelId, items));
  /** 11단계 K2·K3: 예산을 정한 패널(첫 항목 + 같은 박 둘째 항목) — 캐시를 비우고 항목 순서대로 계산 */
  const panelAt = (levelId: string, items: Item[], budget: number) => {
    const level = getLevel(levelId);
    const plan = planOf(levelId, items);
    const full = simulate(level, plan);
    const ctx = { reports: full.reports, struct: simulate(level, plan, { judge: false }), plan, issues: planIssues(level, plan) };
    const fs = full.reports[full.outcome.failures[0]!.beat - 1]!.failures;
    const one = (f: FailRecord) => {
      const lines = diagnoseFailure(level, f, ctx, { budget });
      return { lines, seen: JSON.stringify(lines.map((l) => `${l.kind}:${l.actorId ?? '-'}:${l.beat ?? '-'}:${l.text}`)), fix: lines.find((l) => l.kind === 'fix')! };
    };
    clearBlameCache(); // 패널 하나 = 캐시를 비운 뒤 항목 순서대로(play.ts·Worker 와 같은 순서)
    const first = one(fs[0]!);
    return { ...first, co: one(fs[1]!) };
  };
  /** 그 박 그 역할 교대 성공? */
  const ho = (r: ReturnType<typeof run>, beat: number, roleId: string) => r.reports[beat - 1]?.handovers.find((h) => h.roleId === roleId)?.ok ?? null;
  /** 원래 진행에서 성공하던 교대(역할@박) */
  const okHandovers = (r: ReturnType<typeof run>) => r.reports.flatMap((rep, i) => rep.handovers.filter((h) => h.ok).map((h) => `${h.roleId}@${i + 1}`));
  /** 원래 성공하던 교대 가운데 고친 계획에서 성공하지 않는 것(교대 잃음) */
  const lostHandovers = (orig: ReturnType<typeof run>, fixed: ReturnType<typeof run>) =>
    okHandovers(orig).filter((k) => {
      const [role, b] = k.split('@');
      return ho(fixed, Number(b), role!) !== true;
    });
  const firstText = (r: ReturnType<typeof run>) => {
    const f = r.outcome.failures[0];
    return f ? `${f.beat}박 ${f.reason}${f.roleId ? ` ${f.roleId}` : ''}${f.actorId ? ` ${f.actorId}` : ''}` : '-';
  };
  /** 처방대로 고친 계획: 목표 교대 성공·교대 잃음 0·첫 실패 해소 또는 뒤로 */
  const followHandover = (levelId: string, items: Item[], fixed: Item[], T: number, roleId: string) => {
    const a = run(levelId, items);
    const b = run(levelId, fixed);
    expect(ho(a, T, roleId), `원래 ${T}박 ${roleId} 교대`).toBe(false);
    expect(ho(b, T, roleId), `고친 계획 ${T}박 ${roleId} 교대`).toBe(true);
    expect(lostHandovers(a, b), '교대 잃음').toEqual([]);
    const fa = a.outcome.failures[0]!.beat;
    const fb = b.outcome.failures[0]?.beat ?? Infinity;
    expect(b.outcome.success || fb > fa, `첫 실패 ${firstText(a)} → ${firstText(b)}`).toBe(true);
    return { a, b };
  };

  // ── J1·J2: 연결 바퀴를 잘못 고른 단일 실수(검토관 9단계 wheelsrc.ts·wheelsrcB.ts, 새 적대 말뭉치 Y219·Y236·Y261, 날개 바퀴를 7박에 미리 가동한 A_RUN·B_RUN) ──
  //  턱 장치의 못·캠을 날개 바퀴에 걸면 8박 시작에 날개 바퀴가 멈춰(8박 맏이 가동 → 9박부터) 턱 교대 실패 → 20박 MISSED_BUS(막내).
  //  9단계 첫 고칠 것 '5박 조정을 주기 4·위상 0으로 바꾸고 7박에 막내가 날개 바퀴 ‘가동’'은 8박 턱은 살리지만 같은 날개 바퀴의 쌍못·날개 캠 발화를
  //  날개 빈 박으로 옮겨 원래 성공하던 날개 교대(A 39박·B 31박)를 잃음 → J1 (ii) 에 걸려 버림. J2 (a) 연결 값 바꾸기: 동력원을 그 배우가 맞춘 턱 바퀴로 = 해법 그대로
  const WRONG_WHEEL: Array<{ id: string; items: Item[]; who: [string, number]; edit: string; fixed: Item[]; wing: number; endSuccess: boolean }> = [
    {
      id: 'WHEEL_A', items: editItems(MAIN_A_ITEMS, [[2, 'maknae']], [[2, 'maknae', attach('jawNail', 'wingWheel', 'clamp')]]), who: ['maknae', 2],
      edit: '2박 못 연결 바퀴를 턱 바퀴로 바꾸기(지금 날개 바퀴)', fixed: MAIN_A_ITEMS, wing: 39, endSuccess: true,
    },
    {
      id: 'WHEEL_B', items: editItems(MAIN_B_ITEMS, [[3, 'maknae']], [[3, 'maknae', attach('jawCam', 'wingWheel', 'jawFan')]]), who: ['maknae', 3],
      edit: '3박 하품 캠 연결 바퀴를 턱 바퀴로 바꾸기(지금 날개 바퀴)', fixed: MAIN_B_ITEMS, wing: 31, endSuccess: true,
    },
    {
      id: 'A_RUN',
      items: editItems(MAIN_A_ITEMS, [[2, 'maknae']], [[2, 'maknae', attach('jawNail', 'wingWheel', 'clamp')], [7, 'maknae', start('wingWheel')]]), who: ['maknae', 2],
      edit: '2박 못 연결 바퀴를 턱 바퀴로 바꾸기(지금 날개 바퀴)', fixed: editItems(MAIN_A_ITEMS, [], [[7, 'maknae', start('wingWheel')]]), wing: 39, endSuccess: true,
    },
    {
      id: 'B_RUN',
      items: editItems(MAIN_B_ITEMS, [[3, 'maknae']], [[3, 'maknae', attach('jawCam', 'wingWheel', 'jawFan')], [7, 'maknae', start('wingWheel')]]), who: ['maknae', 3],
      edit: '3박 하품 캠 연결 바퀴를 턱 바퀴로 바꾸기(지금 날개 바퀴)', fixed: editItems(MAIN_B_ITEMS, [], [[7, 'maknae', start('wingWheel')]]), wing: 31, endSuccess: true,
    },
    {
      id: 'Y219',
      items: editItems(MAIN_A_ITEMS, [[2, 'maknae'], [4, 'dul'], [6, 'dul']], [
        [2, 'maknae', attach('jawCam', 'wingWheel', 'clamp')],
        [4, 'dul', { type: 'install', tool: 'tailArm', cell: { r: 2, c: 4 } }],
        [6, 'dul', attach('tailCam', 'jawWheel', 'tailArm')],
      ]),
      who: ['maknae', 2], edit: '2박 하품 캠 연결 바퀴를 턱 바퀴로 바꾸기(지금 날개 바퀴)',
      fixed: editItems(MAIN_A_ITEMS, [[2, 'maknae'], [4, 'dul'], [6, 'dul']], [
        [2, 'maknae', attach('jawCam', 'jawWheel', 'clamp')],
        [4, 'dul', { type: 'install', tool: 'tailArm', cell: { r: 2, c: 4 } }],
        [6, 'dul', attach('tailCam', 'jawWheel', 'tailArm')],
      ]),
      wing: 39, endSuccess: false,
    },
    {
      id: 'Y236',
      items: editItems(MAIN_B_ITEMS, [[3, 'maknae'], [6, 'dul']], [[3, 'maknae', attach('jawNail', 'wingWheel', 'jawFan')], [6, 'dul', attach('tailNail', 'jawWheel', 'tailFan')]]),
      who: ['maknae', 3], edit: '3박 못 연결 바퀴를 턱 바퀴로 바꾸기(지금 날개 바퀴)',
      fixed: editItems(MAIN_B_ITEMS, [[3, 'maknae'], [6, 'dul']], [[3, 'maknae', attach('jawNail', 'jawWheel', 'jawFan')], [6, 'dul', attach('tailNail', 'jawWheel', 'tailFan')]]),
      wing: 31, endSuccess: false,
    },
    {
      id: 'Y261',
      items: editItems(MAIN_A_ITEMS, [[2, 'maknae'], [2, 'dul'], [6, 'dul']], [
        [2, 'dul', tune('tailWheel', 2, 1)],
        [2, 'maknae', attach('jawNail', 'wingWheel', 'clamp')],
        [6, 'dul', attach('tailCam', 'jawWheel', 'headHinge')],
      ]),
      who: ['maknae', 2], edit: '2박 못 연결 바퀴를 턱 바퀴로 바꾸기(지금 날개 바퀴)',
      fixed: editItems(MAIN_A_ITEMS, [[2, 'maknae'], [2, 'dul'], [6, 'dul']], [
        [2, 'dul', tune('tailWheel', 2, 1)],
        [2, 'maknae', attach('jawNail', 'jawWheel', 'clamp')],
        [6, 'dul', attach('tailCam', 'jawWheel', 'headHinge')],
      ]),
      wing: 39, endSuccess: false,
    },
  ];
  for (const c of WRONG_WHEEL) {
    it(`D6 (10단계 J1·J2) ${c.id}: 첫 고칠 것 [${c.who.join(', ')}] '${c.edit} — 그러면 8박 턱 교대 성공(다시 계산해 확인)'(9단계 '5박 조정 … 7박 날개 바퀴 가동' 아님) — 따르면 8박 턱 교대 성공·${c.wing}박 날개 교대 유지·첫 실패 해소 또는 뒤로`, () => {
      const { f, lines, seen, fix } = panel('main', c.items);
      expect(`${f.beat}박 ${f.reason} ${f.actorId}`).toBe('20박 MISSED_BUS maknae');
      expect([fix.actorId, fix.beat], seen).toEqual(c.who);
      expect(fix.text, seen).toBe(`${HO('막내', '턱')}${c.edit} — 그러면 8박 턱 교대 성공(다시 계산해 확인)`);
      // 다른 교대를 잃는 9단계 처방은 어느 줄에도 단정으로 나오지 않는다
      expect(lines.some((l) => /날개 바퀴 ‘가동’\(그러면/.test(l.text)), seen).toBe(false);
      const orig = run('main', c.items);
      expect(ho(orig, c.wing, 'wing'), `원래 ${c.wing}박 날개 교대`).toBe(true);
      const { b } = followHandover('main', c.items, c.fixed, 8, 'jaw');
      expect(ho(b, c.wing, 'wing')).toBe(true);
      expect(b.outcome.success).toBe(c.endSuccess);
      // 대조: 9단계 처방(5박 맏이 날개 4·0 + 7박 막내 날개 가동)은 8박 턱 교대는 살리지만 날개 교대를 잃음 — J1 (ii) 가 버린 까닭
      const old = editItems(c.items, [[5, 'mat'], [7, 'maknae']], [[5, 'mat', tune('wingWheel', 4, 0)], [7, 'maknae', start('wingWheel')]]);
      const ro = run('main', old);
      expect(ho(ro, 8, 'jaw')).toBe(true);
      expect(ho(ro, c.wing, 'wing')).toBe(false);
    });
  }

  //  Y210(실수 셋 — 2박 턱 4·3 까지 틀려 턱 바퀴로 옮겨도 8박 c = 3 불발): 편집 하나로 고쳐지지 않음 → 첫 고칠 것은 단정 없이 단서만.
  //  단서 '5박 조정을 주기 4·위상 0으로 바꾸고 7박에 막내가 날개 바퀴 ‘가동’하면 8박 교대는 되지만 31박 날개 교대를 잃음(계산해 봄)'의 사실을 처음부터 다시 계산
  it("D6 (10단계 J1·12단계 L4) Y210: 첫 고칠 것은 다른 부위 줄의 확인된 교대 편집 [둘째, 6] '꼬리 15박(●) 교대 실패 — 6박 꼬리 캠 연결 작동기를 꼬리 부채로·바퀴를 꼬리 바퀴로 바꾸기 … (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐)'(L4 승격), 이 항목 자신의 단서 [막내, 7] '…‘가동’하면 8박 교대는 되지만 31박 날개 교대를 잃음(계산해 봄)'('그러면'·'다시 계산해 확인' 없음)은 그다음 고칠 것 — 올린 처방을 따르면 15박 꼬리 교대·9박 래치 받아들여짐(밝힌 대로)·교대 잃음 0·20박 앞 새 실패 없음, 단서의 편집을 처음부터 돌리면 8박 턱 교대 성공·31박 날개 교대 실패", () => {
    const Y210 = editItems(MAIN_B_ITEMS, [[2, 'maknae'], [3, 'maknae'], [6, 'dul']], [
      [2, 'maknae', tune('jawWheel', 4, 3)],
      [3, 'maknae', attach('jawNail', 'wingWheel', 'jawFan')],
      [6, 'dul', attach('tailCam', 'jawWheel', 'headHinge')],
    ]);
    const { f, lines, seen, fix } = panel('main', Y210);
    expect(`${f.beat}박 ${f.reason} ${f.actorId}`).toBe('20박 MISSED_BUS maknae');
    // L4: 첫 고칠 것 = 올린 처방, 원래 첫 고칠 것(단서)은 그다음 고칠 것
    expect([fix.actorId, fix.beat], seen).toEqual(['dul', 6]);
    expect(fix.text, seen).toBe(
      // 13단계 M4: 그 편집이 머리 경첩을 비워 9박 래치가 받아들여지면 인사가 원래(경첩이 꼬리 캠 박자로 움직임)와 달라짐 — 계산한 인사 수를 밝힘.
      // 13단계 M2: 올린 처방을 따라도 패널 박(20)의 막내 막차 놓침은 남음(승격 확인 진행이 계산) — 줄 끝에 밝힘
      '꼬리 15박(●) 교대 실패 — 6박 꼬리 캠 연결 작동기를 꼬리 부채로·바퀴를 꼬리 바퀴로 바꾸기(지금 머리 경첩·턱 바퀴) — 그러면 15박 꼬리 교대 성공(다시 계산해 확인) (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐) (그러면 인사 1회·이른 인사 0회가 됨 — 계산해 봄) (이것만 고치면 20박 막내 막차 놓침은 그대로 남음 — 그다음 고칠 것 참고)',
    );
    const hintLine = lines.filter((l) => l.kind === 'fix')[1]!;
    expect([hintLine.actorId, hintLine.beat], seen).toEqual(['maknae', 7]);
    expect(hintLine.text, seen).toBe(
      `${HO('막내', '턱')}턱 부채(3레일·1열)의 바퀴가 멈춰 있음 — 그러나 교대 전 어느 빈 박에 가동해도(다음 박부터 효력) 8박 교대가 성립하지 않음(계산해 봄) — 5박 조정을 주기 4·위상 0으로 바꾸고 7박에 막내가 날개 바퀴 ‘가동’하면 8박 교대는 되지만 31박 날개 교대를 잃음(계산해 봄): 바퀴 주기·위상(조정)과 장치 자리·연결을 함께 확인`,
    );
    expect(hintLine.text).not.toMatch(/그러면|다시 계산해 확인/);
    const orig = run('main', Y210);
    expect(ho(orig, 8, 'jaw')).toBe(false);
    expect(ho(orig, 31, 'wing')).toBe(true);
    // 올린 처방을 따름: 15박 꼬리 교대 · 9박 맏이 인사 래치 연결이 실제로 새로 받아들여짐(원래 ACTUATOR_ALREADY_LINKED) · 교대 잃음 0 · 20박 앞 새 실패 없음(20박 실패는 원래 것뿐)
    const promo = run('main', editItems(Y210, [[6, 'dul']], [[6, 'dul', attach('tailCam', 'tailWheel', 'tailFan')]]));
    expect(ho(promo, 15, 'tail')).toBe(true);
    const latchOk = (r: ReturnType<typeof run>) => r.reports[8]!.actions.find((a) => a.actorId === 'mat' && !a.auto)!;
    expect([latchOk(orig).ok, latchOk(orig).reason, latchOk(promo).ok]).toEqual([false, 'ACTUATOR_ALREADY_LINKED', true]);
    expect(lostHandovers(orig, promo)).toEqual([]);
    expect(promo.reports.slice(0, 20).flatMap((r) => r.failures.map((x) => `${x.beat}:${x.reason}:${x.actorId ?? ''}`))).toEqual(['20:MISSED_BUS:maknae']);
    // M4 밝힘이 사실: 원래 인사·이른 인사 수와 다르고, 따르면 인사 1회·이른 인사 0회
    expect([orig.outcome.bowCount, orig.outcome.earlyBows]).not.toEqual([1, 0]);
    expect([promo.outcome.bowCount, promo.outcome.earlyBows]).toEqual([1, 0]);
    const hint = run('main', editItems(Y210, [[5, 'mat']], [[5, 'mat', tune('wingWheel', 4, 0)], [7, 'maknae', start('wingWheel')]]));
    expect(ho(hint, 8, 'jaw')).toBe(true);
    expect(ho(hint, 31, 'wing')).toBe(false);
  });

  // ── J2: 교대 실패 후보 확장(검토관 새 적대 말뭉치 대표 — 9단계에는 일반 문구·I-g) — (b) 창 밖 장치 칸·(a) 연결 대상·(c) 빠진 연결·설치·옮기기 넣기 ──
  const J2: Array<{ id: string; levelId: string; items: Item[]; holder: string; part: string; roleId: string; T: number; who: [string, number]; edit: string; fixed: Item[]; tail?: string; accepted?: [number, string] }> = [
    {
      id: 'Y127 설치 칸', levelId: 'main', items: editItems(MAIN_A_ITEMS, [[4, 'dul']], [[4, 'dul', { type: 'install', tool: 'tailArm', cell: { r: 1, c: 2 } }]]),
      holder: '둘째', part: '꼬리', roleId: 'tail', T: 19, who: ['dul', 4], edit: '4박 꼬리 회전팔 설치 칸을 1레일·5열로 바꾸기(지금 2레일·3열)', fixed: MAIN_A_ITEMS,
    },
    {
      id: 'Y27 연결 작동기', levelId: 'main', items: editItems(MAIN_B_ITEMS, [[3, 'maknae']], [[3, 'maknae', attach('jawCam', 'jawWheel', 'wingFan')]]),
      holder: '막내', part: '턱', roleId: 'jaw', T: 8, who: ['maknae', 3], edit: '3박 하품 캠 연결 작동기를 턱 부채로 바꾸기(지금 날개 부채)', fixed: MAIN_B_ITEMS,
      // 12단계 L1 (a): 목표(8박) 이하·턱 길 밖 새 받아들여짐(맏이의 제 계획 — 날개 캠)을 밝힘 — 따르면 실제로 4박 연결이 받아들여짐
      tail: ' (그러면 4박 맏이 날개 캠 연결이 새로 받아들여짐)', accepted: [4, 'mat'],
    },
    {
      id: 'Y43 연결 바퀴', levelId: 'main', items: editItems(MAIN_A_ITEMS, [[6, 'dul']], [[6, 'dul', attach('tailNail', 'jawWheel', 'tailArm')]]),
      holder: '둘째', part: '꼬리', roleId: 'tail', T: 19, who: ['dul', 6], edit: '6박 꼬리 못 연결 바퀴를 꼬리 바퀴로 바꾸기(지금 턱 바퀴)', fixed: MAIN_A_ITEMS,
    },
    {
      id: 'Z50 빠진 연결', levelId: 'main', items: editItems(MAIN_A_ITEMS, [[2, 'maknae']]),
      holder: '막내', part: '턱', roleId: 'jaw', T: 8, who: ['maknae', 7], edit: '7박에 막내가 못을 턱 바퀴에 고정하고 빨래집게에 연결(그 박 빈 칸에 넣기)',
      fixed: editItems(MAIN_A_ITEMS, [[2, 'maknae']], [[7, 'maknae', attach('jawNail', 'jawWheel', 'clamp')]]),
    },
    {
      id: 'Z241 빠진 설치', levelId: 'main', items: editItems(MAIN_A_ITEMS, [[4, 'dul']]),
      holder: '둘째', part: '꼬리', roleId: 'tail', T: 19, who: ['dul', 4], edit: '4박에 둘째가 꼬리 회전팔을 1레일·5열에 설치(그 박 빈 칸에 넣기)', fixed: MAIN_A_ITEMS,
    },
  ];
  for (const c of J2) {
    it(`D6 (10단계 J2) ${c.id}: 첫 고칠 것 [${c.who.join(', ')}] '${c.edit} — 그러면 ${c.T}박 ${c.part} 교대 성공(다시 계산해 확인)' — 따르면 ${c.T}박 교대 성공·교대 잃음 0·첫 실패 해소 또는 뒤로`, () => {
      const { f, lines, seen, fix } = panel(c.levelId, c.items);
      expect(f.reason).toBe('MISSED_BUS');
      expect([fix.actorId, fix.beat], seen).toEqual(c.who);
      expect(fix.text, seen).toBe(`${HO(c.holder, c.part)}${c.edit} — 그러면 ${c.T}박 ${c.part} 교대 성공(다시 계산해 확인)${c.tail ?? ''}`);
      // 9단계의 일반 문구·I-g 문구가 아니다
      expect(lines.some((l) => l.kind === 'fix' && /장치 자리를 확인 — 목표 윤곽과 겹치게|신호가 없어 장치로 치지 않음/.test(l.text)), seen).toBe(false);
      const { a, b } = followHandover(c.levelId, c.items, c.fixed, c.T, c.roleId);
      if (c.accepted) {
        const okAt = (r: typeof a) => r.reports[c.accepted![0] - 1]!.actions.find((x) => x.actorId === c.accepted![1] && !x.auto)!.ok;
        expect([okAt(a), okAt(b)], '밝힌 새 받아들여짐').toEqual([false, true]);
      }
    });
  }

  // ── J3: 값 바꾸기 선택 — 같은 항목의 고쳐진 값 가운데 잔여 없음 > 잔여 박이 가장 늦음 > 먼저 시험, 조정 주기는 그 역할 필수 박 최소 주기(턱 4)의 배수 먼저 ──
  //  X74 리허설 1 해법 + 6박 막내 턱 4·1 + 7박 막내 턱 2·1: 7박 2·1 → 8박(턱 필수) 불발 → 16박 MISSED_BUS. 4·0 이면 끝까지 성공, 9단계 값 2·0 은 교대는 되지만
  //      짝수 박마다 발화해 10박(턱 빈 박, 잠금 뒤) POST_EXIT_CUE(잔여)
  //  X105 X74 + 13박 막내 4·1 + 15박 막내 빨래집게 옮기기(교대 성공이면 퇴장 뒤라 효력 없음) — 같은 결론
  //  R149 리허설 2 해법 + 2박 막내 4·2 + 3박 막내 2·1 + 4박 막내 빨래집게 0레일·0열: 역할 큐 지목 값 바꾸기 — 4·0(잔여 8박) > 2·0(잔여 6박)
  const X74: Item[] = editItems(REH1_A_ITEMS, [], [[6, 'maknae', tune('jawWheel', 4, 1)], [7, 'maknae', tune('jawWheel', 2, 1)]]);
  const X105: Item[] = editItems(REH1_A_ITEMS, [], [
    [6, 'maknae', tune('jawWheel', 4, 2)],
    [7, 'maknae', tune('jawWheel', 2, 1)],
    [13, 'maknae', tune('jawWheel', 4, 1)],
    [15, 'maknae', { type: 'shift', actuator: 'clamp', cell: { r: 1, c: 1 } }],
  ]);
  for (const [id, items] of [['X74', X74], ['X105', X105]] as Array<[string, Item[]]>) {
    it(`D6 (10단계 J3) ${id}: 첫 고칠 것 [막내, 7] '7박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 2·위상 1) — 그러면 8박 턱 교대 성공(다시 계산해 확인)' — 따르면 끝까지 성공, 9단계 값 2·0 은 10박 POST_EXIT_CUE`, () => {
      const { f, lines, seen, fix } = panel('rehearsal1', items);
      expect(`${f.beat}박 ${f.reason} ${f.actorId}`).toBe('16박 MISSED_BUS maknae');
      expect([fix.actorId, fix.beat], seen).toEqual(['maknae', 7]);
      expect(fix.text, seen).toBe(`${HO('막내', '턱')}7박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 2·위상 1) — 그러면 8박 턱 교대 성공(다시 계산해 확인)`);
      expect(lines.some((l) => /주기 2·위상 0으로 바꾸기/.test(l.text)), seen).toBe(false);
      const { b } = followHandover('rehearsal1', items, editItems(items, [[7, 'maknae']], [[7, 'maknae', tune('jawWheel', 4, 0)]]), 8, 'jaw');
      expect(b.outcome.success).toBe(true);
      const old = run('rehearsal1', editItems(items, [[7, 'maknae']], [[7, 'maknae', tune('jawWheel', 2, 0)]]));
      expect(ho(old, 8, 'jaw')).toBe(true);
      expect(firstText(old)).toBe('10박 POST_EXIT_CUE jaw');
    });
  }

  it("D6 (10단계 J3) R149: 첫 고칠 것 [막내, 3] '3박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 2·위상 1) (이것만 고치면 8박(●) 턱 큐에서 다시 어긋남 …)' — 따르면 4박 턱 큐 통과·턱 큐 첫 실패 8박(예고한 잔여), 9단계 값 2·0 은 6박에서 먼저 어긋남", () => {
    const R149: Item[] = [
      ...REH2_A,
      [2, 'maknae', tune('jawWheel', 4, 2)],
      [3, 'maknae', tune('jawWheel', 2, 1)],
      [4, 'maknae', { type: 'shift', actuator: 'clamp', cell: { r: 0, c: 0 } }],
    ];
    const { f, seen, fix } = panel('rehearsal2', R149);
    expect(`${f.beat}박 ${f.reason} ${f.roleId}`).toBe('8박 POST_EXIT_CUE jaw');
    expect([fix.actorId, fix.beat], seen).toEqual(['maknae', 3]);
    expect(fix.text, seen).toBe(`${JAW_HOLD}3박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 2·위상 1) (이것만 고치면 8박(●) 턱 큐에서 다시 어긋남 — 고친 뒤 다시 진행해 확인)`);
    const jawFirstFail = (items: Item[]) => {
      const r = run('rehearsal2', items);
      for (let n = 1; n <= r.reports.length; n++) if (r.reports[n - 1]!.cueChecks.some((x) => x.roleId === 'jaw' && !x.ok)) return n;
      return null;
    };
    expect(jawFirstFail(R149)).toBe(4); // F = 4(●)
    const fixed = editItems(R149, [[3, 'maknae']], [[3, 'maknae', tune('jawWheel', 4, 0)]]);
    expect(jawFirstFail(fixed)).toBe(8); // F 통과, 예고한 잔여 8박
    expect(jawFirstFail(editItems(R149, [[3, 'maknae']], [[3, 'maknae', tune('jawWheel', 2, 0)]]))).toBe(6); // 9단계 값은 잔여가 더 이름
  });

  // ── J4: 같은 박 동반 실패 — 패널 실패 박에 원래도 있던 같은 사유·역할·배우의 실패(그 패널의 다른 항목)는 '새 실패'로 세지 않음 ──
  //  R80 해법 B + 12박 둘째 꼬리 회전팔(신호 없는 예비 장치, 꼬리 창 침입) + 16박 맏이 턱 4·2 → 36박 의심 한도 + 턱 퇴장 뒤 큐.
  //      12박을 빼면 꼬리 큐 통과·36박 의심 52 — 남는 36박 턱 POST_EXIT_CUE 는 원래 패널의 다른 항목(동반) → 9단계는 이를 새 실패로 세어 일반 문구로 떨어졌음
  //  R24 해법 B + 12박 맏이 날개 4·1 + 17박 둘째 꼬리 회전팔 → 45박 의심 + 맏이 막차 놓침. 17박을 빼면 45박 의심 44, 남는 45박 맏이 MISSED_BUS 는 동반
  const coFollow = (items: Item[], F: number, drop: Array<[number, string]>, susp: number) => {
    const a = run('main', items);
    const b = run('main', editItems(items, drop));
    const origAtF = a.reports[F - 1]!.failures.map((x) => `${x.reason}:${x.roleId ?? x.actorId}`);
    const fixedAtF = b.reports[F - 1]!.failures.map((x) => `${x.reason}:${x.roleId ?? x.actorId}`);
    // F 앞 박에 새 실패 없음, F 박 의심 한도 실패는 풀림, F 박에 남은 실패는 원래 패널의 다른 항목(동반)뿐, 교대 잃음 0
    expect(b.outcome.failures.filter((x) => x.beat < F)).toEqual([]);
    expect(fixedAtF.includes('SUSPICION:undefined')).toBe(false);
    expect(fixedAtF.every((k) => origAtF.includes(k)), `${F}박 ${origAtF.join(',')} → ${fixedAtF.join(',')}`).toBe(true);
    expect(b.reports[F - 1]!.suspicionAfter).toBe(susp);
    expect(lostHandovers(a, b)).toEqual([]);
    return { a, b };
  };
  it("D6 (10단계 J4·11단계 K3·12단계 예산 64) R80: 첫 고칠 것 [둘째, 12] '…12박 꼬리 회전팔 설치를 빼거나 … (같은 박(36박) 턱 퇴장 뒤 부위 큐 실패는 이 패널의 다른 항목 — 따로 고침)'(기본 예산 64 — 동반 처방 [맏이, 16] 과 함께 확인, 9단계 '오차 박을 탭해 …') — 따르면 36박 의심 100 → 52·남는 실패는 동반 실패뿐, 16박까지 빼면 성공 / 예산 48 이면 단서 '…처방이 바뀔 수 있음 — 고친 뒤 다시 진행해 확인'", () => {
    const R80: Item[] = editItems(MAIN_B_ITEMS, [], [[12, 'dul', { type: 'install', tool: 'tailArm', cell: { r: 0, c: 3 } }], [16, 'mat', tune('jawWheel', 4, 2)]]);
    const { f, lines, seen, fix } = panel('main', R80);
    expect(`${f.beat}박 ${f.reason}`).toBe('36박 SUSPICION');
    expect([fix.actorId, fix.beat], seen).toEqual(['dul', 12]);
    expect(fix.text, seen).toBe(`${INTRUDER('꼬리')}12박 꼬리 회전팔 설치를 빼거나 꼬리 창에 그림자가 닿지 않는 칸에 두기 (같은 박(36박) 턱 퇴장 뒤 부위 큐 실패는 이 패널의 다른 항목 — 따로 고침)`);
    expect(lines.some((l) => /오차 박을 탭해/.test(l.text)), seen).toBe(false);
    expect(run('main', R80).reports[35]!.suspicionAfter).toBe(100);
    const { b } = coFollow(R80, 36, [[12, 'dul']], 52);
    expect(firstText(b)).toBe('36박 POST_EXIT_CUE jaw');
    // '따로 고침'의 사실: 동반 항목의 처방(16박 조정 빼기)과 함께 따르면 성공
    const w = panelAt('main', R80, 64);
    expect([w.co.fix.actorId, w.co.fix.beat], w.co.seen).toEqual(['mat', 16]);
    expect(run('main', editItems(R80, [[12, 'dul'], [16, 'mat']])).outcome.success).toBe(true);
    // 예산 48(11단계 K2): 동반 처방을 예산 안에서 함께 확인하지 못해 단서(단정 없음)
    const w48 = panelAt('main', R80, 48);
    expect(w48.fix.text, w48.seen).toBe(`${INTRUDER('꼬리')}12박 꼬리 회전팔 설치를 빼거나 꼬리 창에 그림자가 닿지 않는 칸에 두기 (같은 박(36박) 턱 퇴장 뒤 부위 큐 실패의 처방이 바뀔 수 있음 — 고친 뒤 다시 진행해 확인)`);
  });

  it("D6 (10단계 J4·11단계 K3·12단계 예산 64) R24: 첫 고칠 것 [둘째, 17] '…17박 꼬리 회전팔 설치를 빼거나 … (같은 박(45박) 맏이 막차 놓침은 이 패널의 다른 항목 — 따로 고침)'(기본 예산 64) — 따르면 45박 의심 100 → 44·남는 실패는 맏이 막차 놓침(동반)뿐, 맏이 처방 [맏이, 12] 과 함께 따르면 31박 날개 교대 성공·끝까지 성공 / 예산 48 이면 단서 '…처방이 바뀔 수 있음 — …'", () => {
    const R24: Item[] = editItems(MAIN_B_ITEMS, [], [[12, 'mat', tune('wingWheel', 4, 1)], [17, 'dul', { type: 'install', tool: 'tailArm', cell: { r: 0, c: 3 } }]]);
    const { f, seen, fix } = panel('main', R24);
    expect(`${f.beat}박 ${f.reason}`).toBe('45박 SUSPICION');
    expect([fix.actorId, fix.beat], seen).toEqual(['dul', 17]);
    expect(fix.text, seen).toBe(`${INTRUDER('꼬리')}17박 꼬리 회전팔 설치를 빼거나 꼬리 창에 그림자가 닿지 않는 칸에 두기 (같은 박(45박) 맏이 막차 놓침은 이 패널의 다른 항목 — 따로 고침)`);
    const { b } = coFollow(R24, 45, [[17, 'dul']], 44);
    expect(firstText(b)).toBe('45박 MISSED_BUS mat');
    // 예산 48: 단서(단정 없음)
    const w48 = panelAt('main', R24, 48);
    expect(w48.fix.text, w48.seen).toBe(`${INTRUDER('꼬리')}17박 꼬리 회전팔 설치를 빼거나 꼬리 창에 그림자가 닿지 않는 칸에 두기 (같은 박(45박) 맏이 막차 놓침의 처방이 바뀔 수 있음 — 고친 뒤 다시 진행해 확인)`);
    // 기본 예산 64: 맏이 항목의 처방 '12박 조정을 빼기 — 그러면 31박 날개 교대 성공'을 함께 확인해 '따로 고침'
    const w = panelAt('main', R24, 64);
    expect(w.fix.text, w.seen).toBe(fix.text);
    expect([w.co.fix.actorId, w.co.fix.beat], w.co.seen).toEqual(['mat', 12]);
    expect(w.co.fix.text, w.co.seen).toMatch(/12박 조정을 빼기 — 그러면 31박 날개 교대 성공\(다시 계산해 확인\)/);
    const both = run('main', editItems(R24, [[17, 'dul'], [12, 'mat']]));
    expect(ho(both, 31, 'wing')).toBe(true);
    expect(both.outcome.success).toBe(true);
  });
});

describe('D6 (11단계 K3·K4·K5·K6·K7) 처방 [배우, 박]을 따라 고치면 목표가 이뤄지고(교대·탑승·인사) 다른 교대를 잃지 않으며 첫 실패가 풀리거나 뒤로 간다 — 계획을 다시 적고 처음부터 돌린 simulate', () => {
  const tune = (wheel: 'tailWheel' | 'wingWheel' | 'jawWheel', period: number, phase: number): Action => ({ type: 'tune', wheel, period, phase });
  const attach = (tool: string, source: string, actuator: string): Action => ({ type: 'attach', tool, source, actuator }) as Action;
  const start = (wheel: 'wingWheel' | 'jawWheel' | 'tailWheel'): Action => ({ type: 'start', wheel });
  const install = (tool: string, r: number, c: number): Action => ({ type: 'install', tool, cell: { r, c } }) as Action;
  const shift = (actuator: string, r: number, c: number): Action => ({ type: 'shift', actuator, cell: { r, c } }) as Action;
  const walkTo = (r: number, c: number): Action => ({ type: 'move', path: [{ r, c }], gait: 'walk' });
  const walkExit: Action = { type: 'move', path: [{ exit: 'trap' }], gait: 'walk' };
  const runExit: Action = { type: 'move', path: [{ r: 1, c: 2 }, { exit: 'trap' }], gait: 'run' };
  const LATCH: Action = attach('bowLatch', 'curtainCue', 'headHinge');
  const HO = (holder: string, part: string) => `${holder}: ${part} 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — `;
  const INTRUDER = (part: string) => `${part} 창에 다른 장치 그림자가 들면 ${part} 큐가 어긋남 — `;
  const CAVEAT = (F: number, what: string) => ` (같은 박(${F}박) ${what}의 처방이 바뀔 수 있음 — 고친 뒤 다시 진행해 확인)`;
  /** 저장 해법 하나의 항목(바탕 해법 + 실수 편집으로 사례를 적는다) */
  const SOL = (id: string): Item[] => SOLUTIONS.find((s) => s.id === id)!.plan.entries.map((e) => [e.beat, e.actor, e.action] as Item);
  const run = (levelId: string, items: Item[]) => simulate(getLevel(levelId), planOf(levelId, items));
  /** 기본 예산(DIAG_PANEL_BUDGET — 12단계 L7 c 로 64) 패널 — 첫 실패 박의 항목들을 캐시를 비운 뒤 순서대로(play.ts·Worker 와 같은 입력) */
  const panel = (levelId: string, items: Item[]) => {
    const level = getLevel(levelId);
    const plan = planOf(levelId, items);
    const full = simulate(level, plan);
    const f0 = full.outcome.failures[0]!;
    const ctx = { reports: full.reports.slice(0, f0.beat), struct: simulate(level, plan, { judge: false }), plan, issues: planIssues(level, plan) };
    clearBlameCache();
    const items2 = full.reports[f0.beat - 1]!.failures.map((f) => {
      const lines = diagnoseFailure(level, f, ctx);
      return { f, lines, fix: lines.find((l) => l.kind === 'fix')! };
    });
    const all = items2.flatMap((x) => x.lines);
    return { f: f0, items: items2, lines: items2[0]!.lines, fix: items2[0]!.fix, all, seen: JSON.stringify(all.map((l) => `${l.kind}:${l.actorId ?? '-'}:${l.beat ?? '-'}:${l.text}`)) };
  };
  const ho = (r: ReturnType<typeof run>, beat: number, roleId: string) => r.reports[beat - 1]?.handovers.find((h) => h.roleId === roleId)?.ok ?? null;
  const okHandovers = (r: ReturnType<typeof run>) => r.reports.flatMap((rep, i) => rep.handovers.filter((h) => h.ok).map((h) => `${h.roleId}@${i + 1}`));
  const lostHandovers = (orig: ReturnType<typeof run>, fixed: ReturnType<typeof run>) =>
    okHandovers(orig).filter((k) => {
      const [role, b] = k.split('@');
      return ho(fixed, Number(b), role!) !== true;
    });
  const firstText = (r: ReturnType<typeof run>) => {
    const f = r.outcome.failures[0];
    return f ? `${f.beat}박 ${f.reason}${f.roleId ? ` ${f.roleId}` : ''}${f.actorId ? ` ${f.actorId}` : ''}` : '-';
  };
  /** 첫 실패가 풀리거나(성공) 뒤로 감 */
  const laterOrSolved = (a: ReturnType<typeof run>, b: ReturnType<typeof run>) => b.outcome.success || (b.outcome.failures[0]?.beat ?? Infinity) > a.outcome.failures[0]!.beat;
  /** 그 박 그 배우의 그 종류 행동 결과('ok' 또는 거부 사유, 없으면 '-') */
  const act = (r: ReturnType<typeof run>, beat: number, actor: string, type: string) => {
    const a = r.reports[beat - 1]?.actions.find((x) => x.actorId === actor && x.action.type === type);
    return a ? (a.ok ? 'ok' : a.reason) : '-';
  };

  // ── K3: 대기 역할 후보 장치 보호·동반 꼬리 유효성(검토관 corpus10c Q8·R153·Q44) ──
  const DEADLINE = SOL('main-deadline-exact');
  const Q8: Item[] = editItems(DEADLINE, [[6, 'dul'], [1, 'mat']], [[1, 'mat', install('wingArm', 1, 2)], [11, 'dul', attach('tailNail', 'tailWheel', 'tailArm')]]);
  it("D6 (11단계 K3) Q8: 35박 의심 + 둘째 막차 놓침 — 첫 고칠 것 [맏이, 1] '1박 날개 회전팔 설치 칸을 1레일·2열로 바꾸기 … (같은 박(35박) 둘째 막차 놓침의 처방이 바뀔 수 있음 — …)'(10단계 '4박 꼬리 회전팔 설치를 빼거나 …' 아님), 의심 원인 줄에도 같은 꼬리 — 따르면 둘째 꼬리 장치가 남고 35박 실패는 둘째 막차 놓침뿐(의심 74), 그 패널 [둘째, 12] 를 따르면 성공 / 10단계 처방 + 같은 둘째 처방은 19박 꼬리 교대 실패(막다른 길)", () => {
    const p = panel('main', Q8);
    expect(`${p.f.beat}박 ${p.f.reason}`).toBe('35박 SUSPICION');
    expect(p.items.length).toBe(2);
    expect([p.fix.actorId, p.fix.beat], p.seen).toEqual(['mat', 1]);
    expect(p.fix.text, p.seen).toBe(`의심(오차 +4·노출 +10)이 한도에 닿지 않게 — 1박 날개 회전팔 설치 칸을 1레일·2열로 바꾸기(지금 2레일·3열) — 39박 날개 교대도 성립${CAVEAT(35, '둘째 막차 놓침')}`);
    const cause = p.lines.find((l) => l.kind === 'cause' && l.beat === 1 && l.actorId === 'mat');
    expect(cause?.text, p.seen).toBe(`1박 맏이: 날개 회전팔을 2레일·3열에 설치 — 설치 칸을 1레일·2열로 바꾸면 35박까지 의심 74 < 100, 39박 날개 교대도 성공(다시 계산해 확인)${CAVEAT(35, '둘째 막차 놓침')}`);
    expect(p.all.some((l) => /4박 꼬리 회전팔 설치를 빼|따로 고침/.test(l.text) || (l.kind === 'fix' && l.beat === 4)), p.seen).toBe(false);
    const a = run('main', Q8);
    const fixed = editItems(Q8, [[1, 'mat']], [[1, 'mat', install('wingArm', 0, 1)]]);
    const b = run('main', fixed);
    expect(act(b, 4, 'dul', 'install'), '4박 둘째 꼬리 회전팔 설치(둘째 꼬리 장치)').toBe('ok');
    expect(ho(b, 39, 'wing')).toBe(true);
    expect(lostHandovers(a, b)).toEqual([]);
    expect(b.reports.slice(0, 35).flatMap((r) => r.failures.map((f) => `${f.beat}:${f.reason}:${f.actorId ?? ''}`))).toEqual(['35:MISSED_BUS:dul']);
    expect(b.reports[34]!.suspicionAfter).toBe(74);
    // 둘째 패널 → 11박 연결을 12박으로 → 성공
    const p2 = panel('main', fixed);
    expect([p2.fix.actorId, p2.fix.beat], p2.seen).toEqual(['dul', 12]);
    expect(p2.fix.text, p2.seen).toBe(`${HO('둘째', '꼬리')}11박 꼬리 못 연결을 12박으로 옮기기(지금 11박에서는 거부됨: 11박은 꼬리 필수 박 — 작업과 연기를 동시에 예약할 수 없음) — 그러면 19박 꼬리 교대 성공(다시 계산해 확인)`);
    const fixed2 = editItems(fixed, [[11, 'dul']], [[12, 'dul', attach('tailNail', 'tailWheel', 'tailArm')]]);
    expect(run('main', fixed2).outcome.success).toBe(true);
    // 10단계 첫 고칠 것(4박 꼬리 회전팔 설치 빼기) + 같은 둘째 처방: 12박 연결 대상이 없어 거부·19박 꼬리 교대 실패
    const old = run('main', editItems(Q8, [[4, 'dul'], [11, 'dul']], [[12, 'dul', attach('tailNail', 'tailWheel', 'tailArm')]]));
    expect(act(old, 12, 'dul', 'attach')).toBe('NO_SUCH_ACTUATOR');
    expect(ho(old, 19, 'tail')).toBe(false);
  });

  it("D6 (11단계 K3·12단계 예산 64·L1) R153: 35박 의심 + 둘째 막차 놓침 — 패널 어디에도 '4박 꼬리 회전팔 설치를 빼' 없음(둘째가 설치한 꼬리 장치 = 그 교대를 고칠 길), 첫 항목 첫 고칠 것 [둘째, 6] '6박 연결을 빼거나 … (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐) (같은 박(35박) …)'(12단계 예산 64 — 11단계 48 은 '오차 박을 탭해 …'), 둘째 항목 첫 고칠 것 [둘째, 18] '18박에 둘째가 꼬리 캠을 턱 바퀴에 고정하고 꼬리 회전팔에 연결(그 박 빈 칸에 넣기) — 그러면 19박 꼬리 교대 성공' — 각각 따르면 밝힌 대로(9박 래치 받아들여짐·35박 의심 74 / 19박 꼬리 교대·교대 잃음 0·첫 실패가 뒤로)", () => {
    const R153: Item[] = editItems(DEADLINE, [[6, 'dul']], [[6, 'dul', attach('tailNail', 'jawWheel', 'headHinge')]]);
    const p = panel('main', R153);
    expect(`${p.f.beat}박 ${p.f.reason}`).toBe('35박 SUSPICION');
    expect(p.all.some((l) => /4박 꼬리 회전팔 설치를 빼/.test(l.text) || (l.kind === 'fix' && l.beat === 4)), p.seen).toBe(false);
    expect([p.fix.actorId, p.fix.beat], p.seen).toEqual(['dul', 6]);
    // 13단계 M4: 6박 연결을 빼면 머리 경첩이 비어 9박 래치가 받아들여짐 → 인사 수가 바뀜(계산한 사실 — 아래 b1 로 확인)
    expect(p.fix.text, p.seen).toBe(`의심(오차 +4·노출 +10)이 한도에 닿지 않게 — 6박 연결을 빼거나 못·캠 연결(어느 바퀴·어느 장치)을 바꾸기 (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐) (그러면 인사 1회·이른 인사 0회가 됨 — 계산해 봄)${CAVEAT(35, '둘째 막차 놓침')}`);
    const co = p.items[1]!;
    expect(`${co.f.reason}:${co.f.actorId}`).toBe('MISSED_BUS:dul');
    expect([co.fix.actorId, co.fix.beat], p.seen).toEqual(['dul', 18]);
    expect(co.fix.text, p.seen).toBe(`${HO('둘째', '꼬리')}18박에 둘째가 꼬리 캠을 턱 바퀴에 고정하고 꼬리 회전팔에 연결(그 박 빈 칸에 넣기) — 그러면 19박 꼬리 교대 성공(다시 계산해 확인)`);
    const a = run('main', R153);
    // 첫 고칠 것(6박 연결 빼기): 9박 맏이 인사 래치 연결이 새로 받아들여짐(밝힌 대로) · 35박 의심 74 · 35박 실패는 둘째 막차 놓침뿐
    const b1 = run('main', editItems(R153, [[6, 'dul']]));
    expect([act(a, 9, 'mat', 'attach'), act(b1, 9, 'mat', 'attach')]).toEqual(['ACTUATOR_ALREADY_LINKED', 'ok']);
    expect(b1.reports[34]!.suspicionAfter).toBe(74);
    expect(b1.reports.slice(0, 35).flatMap((r) => r.failures.map((f) => `${f.beat}:${f.reason}:${f.actorId ?? ''}`))).toEqual(['35:MISSED_BUS:dul']);
    expect([a.outcome.bowCount, a.outcome.earlyBows], 'M4 — 원래 인사 수는 다름').not.toEqual([1, 0]);
    expect([b1.outcome.bowCount, b1.outcome.earlyBows], 'M4 — 밝힌 인사 수').toEqual([1, 0]);
    // 둘째 항목 처방(18박 꼬리 캠 넣기): 19박 꼬리 교대 · 교대 잃음 0 · 첫 실패가 뒤로(남는 110박 인사 실패는 원래 9박 래치 거부 — 이 처방이 만든 것 아님)
    const b2 = run('main', [...R153, [18, 'dul', attach('tailCam', 'jawWheel', 'tailArm')]]);
    expect(ho(b2, 19, 'tail')).toBe(true);
    expect(lostHandovers(a, b2)).toEqual([]);
    expect(laterOrSolved(a, b2), firstText(b2)).toBe(true);
    expect(act(b2, 9, 'mat', 'attach')).toBe('ACTUATOR_ALREADY_LINKED');
    // 해법(정각 탑승)으로 되돌리면 성공
    const sol = run('main', DEADLINE);
    expect(sol.outcome.success).toBe(true);
  });

  it("D6 (11단계 K3·12단계 L1) Q44: 의심 원인 줄 '4박 맏이: … 이 행동을 빼면 35박까지 의심 74 < 100(다시 계산해 확인)'에도 첫 고칠 것과 같은 동반 꼬리 '(같은 박(35박) 둘째 막차 놓침의 처방이 바뀔 수 있음 — …)', 첫 고칠 것에 '(그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐)' — 4박 연결을 빼면 9박 래치 받아들여짐·35박 의심 74·35박 실패는 둘째 막차 놓침뿐", () => {
    const Q44: Item[] = editItems(DEADLINE, [[8, 'dul'], [4, 'mat']], [[4, 'mat', attach('wingCam', 'wingWheel', 'headHinge')], [5, 'dul', start('tailWheel')]]);
    const p = panel('main', Q44);
    expect([p.fix.actorId, p.fix.beat], p.seen).toEqual(['mat', 4]);
    // 12단계 L1 (a): 4박 연결을 빼면 머리 경첩이 비어 9박 맏이 인사 래치 연결(목표 35 이하·의심 목표 길 밖 — 인사의 제 계획)이 새로 받아들여짐을 밝힘
    // 13단계 M4: 그러면 인사 수도 바뀜(계산한 사실 — 아래 b 로 확인). 원인 줄(같은 편집 '이 행동을 빼면 …')은 꼬리 자리가 아니라 인사 꼬리 없음
    expect(p.fix.text, p.seen).toBe(`의심(오차 +4·노출 +10)이 한도에 닿지 않게 — 4박 연결을 빼거나 못·캠 연결(어느 바퀴·어느 장치)을 바꾸기 (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐) (그러면 인사 1회·이른 인사 0회가 됨 — 계산해 봄)${CAVEAT(35, '둘째 막차 놓침')}`);
    const cause = p.lines.find((l) => l.kind === 'cause' && l.beat === 4 && l.actorId === 'mat');
    expect(cause?.text, p.seen).toBe(`4박 맏이: 날개 캠을 날개 바퀴에 고정하고 머리 경첩에 연결 — 이 행동을 빼면 35박까지 의심 74 < 100(다시 계산해 확인)${CAVEAT(35, '둘째 막차 놓침')}`);
    const b = run('main', editItems(Q44, [[4, 'mat']]));
    const a = run('main', Q44);
    expect([act(a, 9, 'mat', 'attach'), act(b, 9, 'mat', 'attach')], '밝힌 새 받아들여짐').toEqual(['ACTUATOR_ALREADY_LINKED', 'ok']);
    expect([a.outcome.bowCount, a.outcome.earlyBows], 'M4 — 원래 인사 수는 다름').not.toEqual([1, 0]);
    expect([b.outcome.bowCount, b.outcome.earlyBows], 'M4 — 밝힌 인사 수').toEqual([1, 0]);
    expect(b.reports[34]!.suspicionAfter).toBe(74);
    expect(b.reports.slice(0, 35).flatMap((r) => r.failures.map((f) => `${f.beat}:${f.reason}:${f.actorId ?? ''}`))).toEqual(['35:MISSED_BUS:dul']);
  });

  // ── K4: 공유 바퀴 retune 금지·연결 바퀴 우선(검토관 corpus10c Q53·Q72, 9단계 corpus9 Y220·Y259) ──
  //  막내의 못·캠이 맏이가 5박에 처음 맞춘 날개 바퀴에 걸림(8박 턱 교대 실패 → 20박 막차 놓침), 맏이의 날개 교대는 다른 실수로 원래 실패.
  //  10단계 첫 고칠 것 '5박 조정을 주기 4·위상 0으로 바꾸고 7박에 막내가 날개 바퀴 ‘가동’'은 날개 바퀴 박자를 바꿔 맏이 실수를 해법대로 되돌려도 날개 교대가 실패(막다른 길)
  const MAIN_A_ = MAIN_A_ITEMS;
  const K4: Array<{ id: string; items: Item[]; link: [number, string]; edit: string; fixed: Item[]; solved: Item[]; wing: number; old?: Item[] }> = [
    {
      id: 'Q53', items: editItems(MAIN_A_, [[2, 'maknae'], [1, 'mat']], [[2, 'maknae', attach('jawCam', 'wingWheel', 'clamp')]]), link: [2, 'jawCam'],
      edit: '2박 하품 캠 연결 바퀴를 턱 바퀴로 바꾸기(지금 날개 바퀴)', fixed: editItems(MAIN_A_, [[2, 'maknae'], [1, 'mat']], [[2, 'maknae', attach('jawCam', 'jawWheel', 'clamp')]]), solved: editItems(MAIN_A_, [[2, 'maknae']], [[2, 'maknae', attach('jawCam', 'jawWheel', 'clamp')]]), wing: 39,
      old: editItems(MAIN_A_, [[2, 'maknae'], [5, 'mat']], [[2, 'maknae', attach('jawCam', 'wingWheel', 'clamp')], [5, 'mat', tune('wingWheel', 4, 0)], [7, 'maknae', start('wingWheel')]]),
    },
    {
      id: 'Q72', items: editItems(MAIN_B_ITEMS, [[3, 'maknae'], [4, 'mat']], [[3, 'maknae', attach('jawCam', 'wingWheel', 'jawFan')]]), link: [3, 'jawCam'],
      edit: '3박 하품 캠 연결 바퀴를 턱 바퀴로 바꾸기(지금 날개 바퀴)', fixed: editItems(MAIN_B_ITEMS, [[4, 'mat']]), solved: MAIN_B_ITEMS, wing: 31,
      old: editItems(MAIN_B_ITEMS, [[3, 'maknae'], [5, 'mat']], [[3, 'maknae', attach('jawCam', 'wingWheel', 'jawFan')], [5, 'mat', tune('wingWheel', 4, 0)], [7, 'maknae', start('wingWheel')]]),
    },
    {
      id: 'Y220', items: editItems(MAIN_A_, [[2, 'maknae'], [1, 'mat']], [[2, 'maknae', attach('jawNail', 'wingWheel', 'clamp')], [1, 'mat', install('wingArm', 1, 1)]]), link: [2, 'jawNail'],
      edit: '2박 못 연결 바퀴를 턱 바퀴로 바꾸기(지금 날개 바퀴)', fixed: editItems(MAIN_A_, [[1, 'mat']], [[1, 'mat', install('wingArm', 1, 1)]]), solved: MAIN_A_, wing: 39,
      old: editItems(MAIN_A_, [[2, 'maknae'], [5, 'mat']], [[2, 'maknae', attach('jawNail', 'wingWheel', 'clamp')], [5, 'mat', tune('wingWheel', 4, 0)], [7, 'maknae', start('wingWheel')]]),
    },
    {
      id: 'Y259',
      items: editItems(MAIN_B_ITEMS, [[3, 'maknae'], [4, 'mat'], [5, 'mat']], [[3, 'maknae', attach('jawNail', 'wingWheel', 'jawFan')], [4, 'mat', attach('bowLatch', 'curtainCue', 'wingFan')], [5, 'mat', tune('wingWheel', 4, 1)]]),
      link: [3, 'jawNail'], edit: '3박 못 연결 바퀴를 턱 바퀴로 바꾸기(지금 날개 바퀴)',
      fixed: editItems(MAIN_B_ITEMS, [[3, 'maknae'], [4, 'mat'], [5, 'mat']], [[3, 'maknae', attach('jawNail', 'jawWheel', 'jawFan')], [4, 'mat', attach('bowLatch', 'curtainCue', 'wingFan')], [5, 'mat', tune('wingWheel', 4, 1)]]),
      solved: editItems(MAIN_B_ITEMS, [[3, 'maknae']], [[3, 'maknae', attach('jawNail', 'jawWheel', 'jawFan')]]), wing: 31,
    },
  ];
  for (const c of K4) {
    it(`D6 (11단계 K4) ${c.id}: 20박 막차 놓침 — 첫 고칠 것 [막내, ${c.link[0]}] '${c.edit} — 그러면 8박 턱 교대 성공(다시 계산해 확인)'(10단계 '5박 조정 … 7박에 막내가 날개 바퀴 ‘가동’' 아님) — 따르면 8박 턱 교대 성공·교대 잃음 0, 맏이 실수까지 고치면 ${c.wing}박 날개 교대 성공·끝까지 성공${c.old ? ' / 10단계 retune 은 맏이 실수를 되돌려도 날개 교대 실패' : ''}`, () => {
      const p = panel('main', c.items);
      expect(`${p.f.beat}박 ${p.f.reason} ${p.f.actorId}`).toBe('20박 MISSED_BUS maknae');
      expect([p.fix.actorId, p.fix.beat], p.seen).toEqual(['maknae', c.link[0]]);
      expect(p.fix.text, p.seen).toBe(`${HO('막내', '턱')}${c.edit} — 그러면 8박 턱 교대 성공(다시 계산해 확인)`);
      expect(p.all.some((l) => /날개 바퀴 ‘가동’|5박 조정을 주기 4·위상 0으로 바꾸고/.test(l.text)), p.seen).toBe(false);
      const a = run('main', c.items);
      expect(ho(a, c.wing, 'wing'), `원래 ${c.wing}박 날개 교대(원래 실패)`).toBe(false);
      const b = run('main', c.fixed);
      expect(ho(b, 8, 'jaw')).toBe(true);
      expect(lostHandovers(a, b)).toEqual([]);
      expect(laterOrSolved(a, b), `${firstText(a)} → ${firstText(b)}`).toBe(true);
      const s = run('main', c.solved);
      expect(ho(s, c.wing, 'wing')).toBe(true);
      expect(s.outcome.success).toBe(true);
      if (c.old) {
        const o = run('main', c.old);
        expect(ho(o, 8, 'jaw'), '10단계 retune — 8박 턱은 됨').toBe(true);
        expect(ho(o, c.wing, 'wing'), '10단계 retune + 맏이 실수 되돌림 — 날개 교대 실패').toBe(false);
      }
    });
  }

  // ── K5: 인사 래치 자리 뺏김(검토관 corpus10c R57·R89·R114·R159 — 저장 해법의 9박 맏이 인사 래치 자리에 날개 바퀴 → 머리 경첩 연결) ──
  const K5: Array<{ id: string; sol: string; tool: string; name: string }> = [
    { id: 'R57', sol: 'main-run-straight', tool: 'wingCam', name: '날개 캠' },
    { id: 'R89', sol: 'main-rest-walk', tool: 'wingCam', name: '날개 캠' },
    { id: 'R114', sol: 'main-early-double-yawn', tool: 'wingCam', name: '날개 캠' },
    { id: 'R159', sol: 'main-B', tool: 'wingNail', name: '쌍못' },
  ];
  for (const c of K5) {
    it(`D6 (11단계 K5·12단계 L8 b) ${c.id}: 110박 인사 실패 — 첫 고칠 것 [맏이, 9] '9박 맏이의 ${c.name} 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 걸 수 없음 — 그 연결을 래치로 바꾸기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)'(계산하지 않은 '빼기' 없음) — 래치로 바꾸면 9박 래치 연결 받아들여짐·인사 성공(끝까지 성공), 빼기만 하면 인사 실패 그대로`, () => {
      const items = editItems(SOL(c.sol), [[9, 'mat']], [[9, 'mat', attach(c.tool, 'wingWheel', 'headHinge')]]);
      const p = panel('main', items);
      expect(`${p.f.beat}박 ${p.f.reason}`).toBe('110박 BOW');
      expect([p.fix.actorId, p.fix.beat], p.seen).toEqual(['mat', 9]);
      expect(p.fix.text, p.seen).toBe(`9박 맏이의 ${c.name} 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 걸 수 없음 — 그 연결을 래치로 바꾸기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)`);
      expect(p.fix.text, p.seen).not.toMatch(/빼기/);
      expect(p.all.some((l) => /퇴장 전 빈 박에/.test(l.text)), p.seen).toBe(false);
      const a = run('main', items);
      expect(act(a, 9, 'mat', 'attach'), '원래 9박 연결은 받아들여져 머리 경첩 자리를 차지').toBe('ok');
      const b = run('main', editItems(items, [[9, 'mat']], [[9, 'mat', LATCH]]));
      expect(act(b, 9, 'mat', 'attach')).toBe('ok');
      expect(lostHandovers(a, b)).toEqual([]);
      expect(b.outcome.success, firstText(b)).toBe(true);
      // QA O-53: '빼기'만 따르면 래치 예약이 없어 인사는 그대로 실패 — 계산하지 않은 편집이라 12단계 문구에서 뺌
      expect(firstText(run('main', editItems(items, [[9, 'mat']])))).toBe('110박 BOW');
    });
  }

  // ── K6: 퇴장 이동 실수의 계산 처방(검토관 (s) 묶음 대표 — 교대를 마친 배우의 막차 놓침) ──
  const REST = SOL('main-rest-walk');
  const K6: Array<{ id: string; levelId: 'main' | 'rehearsal1'; items: Item[]; actor: string; who: string; deadline: string; go: number; edit: string; fixed: Item[]; board: number; solved: boolean }> = [
    {
      id: 'S0', levelId: 'rehearsal1', items: editItems(REH1_A_ITEMS, [[9, 'maknae']], [[6, 'maknae', walkExit]]), actor: 'maknae', who: '막내', deadline: '16박(20:55:18)', go: 9,
      edit: '6박 막내 퇴장 이동을 9박으로 미루기(지금 6박에서는 거부됨: 턱 역할 소품을 쥔 채로는 나갈 수 없음 — 먼저 턱 필수 박에 자리에서 교대해 손을 떼야 함) — 그러면 9박 탑승(다시 계산해 확인)',
      fixed: REH1_A_ITEMS, board: 9, solved: true,
    },
    {
      id: 'S7', levelId: 'main', items: editItems(MAIN_B_ITEMS, [[34, 'mat']], [[36, 'mat', walkTo(1, 2)]]), actor: 'mat', who: '맏이', deadline: '45박(20:56:45)', go: 34,
      edit: '36박 맏이 이동(‘걸어서 2레일·3열로 이동’)을 34박으로 당기기 — 그러면 35박 탑승(다시 계산해 확인)', fixed: MAIN_B_ITEMS, board: 35, solved: true,
    },
    {
      id: 'S9', levelId: 'main', items: editItems(MAIN_B_ITEMS, [[35, 'mat']]), actor: 'mat', who: '맏이', deadline: '45박(20:56:45)', go: 35,
      edit: '35박에 맏이가 ‘걸어서 트랩으로 퇴장’(그 박 빈 칸에 넣기) — 그러면 35박 탑승(다시 계산해 확인)', fixed: MAIN_B_ITEMS, board: 35, solved: true,
    },
    {
      id: 'S2', levelId: 'main', items: editItems(REST, [[2, 'dul'], [12, 'maknae']], [[2, 'dul', tune('tailWheel', 2, 1)]]), actor: 'maknae', who: '막내', deadline: '20박(20:55:30)', go: 13,
      edit: '13박 막내 퇴장 이동을 ‘달려서 2레일·3열 → 트랩으로 퇴장’으로 바꾸기(지금 ‘걸어서 트랩으로 퇴장’ — 거부됨: 3레일·2열에서는 트랩으로 나갈 수 없음) — 그러면 13박 탑승(다시 계산해 확인)',
      fixed: editItems(REST, [[2, 'dul'], [12, 'maknae'], [13, 'maknae']], [[2, 'dul', tune('tailWheel', 2, 1)], [13, 'maknae', runExit]]), board: 13, solved: false,
    },
    {
      id: 'S17', levelId: 'main', items: editItems(REST, [[42, 'mat']], [[44, 'mat', walkTo(1, 2)]]), actor: 'mat', who: '맏이', deadline: '45박(20:56:45)', go: 42,
      edit: '44박 맏이 이동(‘걸어서 2레일·3열로 이동’)을 42박으로 당기기 — 그러면 43박 탑승(다시 계산해 확인)', fixed: REST, board: 43, solved: true,
    },
    {
      id: 'S114', levelId: 'main', items: editItems(DEADLINE, [[35, 'dul']], [[36, 'dul', walkExit]]), actor: 'dul', who: '둘째', deadline: '35박(20:56:15)', go: 35,
      edit: '36박 둘째 퇴장 이동을 35박으로 당기기 — 그러면 35박 탑승(다시 계산해 확인)', fixed: DEADLINE, board: 35, solved: true,
    },
    {
      id: 'S119', levelId: 'main', items: editItems(MAIN_B_ITEMS, [[35, 'mat']], [[32, 'mat', walkExit]]), actor: 'mat', who: '맏이', deadline: '45박(20:56:45)', go: 35,
      edit: '32박 맏이 퇴장 이동을 35박으로 미루기(지금 32박에서는 거부됨: 2레일·2열에서는 트랩으로 나갈 수 없음) — 그러면 35박 탑승(다시 계산해 확인)', fixed: MAIN_B_ITEMS, board: 35, solved: true,
    },
  ];
  for (const c of K6) {
    it(`D6 (11단계 K6) ${c.id}: ${c.who} 막차 놓침(교대는 마침) — 첫 고칠 것 [${c.who}, ${c.go}] '…${c.edit}', '더 일찍 교대하고' 없음 — 따르면 ${c.board}박 탑승·교대 잃음 0·${c.solved ? '끝까지 성공' : '첫 실패가 뒤로'}`, () => {
      const p = panel(c.levelId, c.items);
      expect(`${p.f.reason} ${p.f.actorId}`).toBe(`MISSED_BUS ${c.actor}`);
      expect([p.fix.actorId, p.fix.beat], p.seen).toEqual([c.actor, c.go]);
      expect(p.fix.text, p.seen).toBe(`${c.who}: ${c.deadline}까지 출구에 닿도록 ${c.edit}`);
      expect(p.all.some((l) => /더 일찍 교대하고/.test(l.text)), p.seen).toBe(false);
      const a = run(c.levelId, c.items);
      expect(a.outcome.boarded[c.actor as 'mat'] === true, '원래 탑승 못 함').toBe(false);
      const b = run(c.levelId, c.fixed);
      expect(b.outcome.exitBeats[c.actor as 'mat']).toBe(c.board);
      expect(b.outcome.boarded[c.actor as 'mat']).toBe(true);
      expect(lostHandovers(a, b)).toEqual([]);
      expect(laterOrSolved(a, b), `${firstText(a)} → ${firstText(b)}`).toBe(true);
      expect(b.outcome.success).toBe(c.solved);
    });
  }

  // ── K7: 부작용 꼬리·부작용 없는 처방 우선(검토관 X10, QA O-47 = M-r1-82001) ──
  it("D6 (11단계 K7·12단계 L5) X10: 36박 의심 — 첫 고칠 것 [맏이, 13] '꼬리 창에 … — 13박 큰 우산 설치를 빼거나 … (그러면 18박 둘째 큰 우산 옮기기도 대상이 없어 거부됨)'(딸린 거부) — 따르면 18박 옮기기가 실제로 거부(NO_SUCH_ACTUATOR)되고 36박까지 실패 0·21박 꼬리 큐 통과", () => {
    const X10: Item[] = editItems(MAIN_A_ITEMS, [], [[13, 'mat', install('umbrella', 2, 2)], [17, 'mat', shift('clamp', 2, 0)], [18, 'dul', shift('umbrella', 2, 3)]]);
    const p = panel('main', X10);
    expect(`${p.f.beat}박 ${p.f.reason}`).toBe('36박 SUSPICION');
    expect([p.fix.actorId, p.fix.beat], p.seen).toEqual(['mat', 13]);
    // 13단계 M4: 13박 큰 우산을 빼면 머리 창을 가리던 그림자도 사라져 인사(창 안) 수가 바뀜 — 이른 인사 수는 그대로라 '인사가 n회'
    expect(p.fix.text, p.seen).toBe(`${INTRUDER('꼬리')}13박 큰 우산 설치를 빼거나 꼬리 창에 그림자가 닿지 않는 칸에 두기 (그러면 18박 둘째 큰 우산 옮기기도 대상이 없어 거부됨) (그러면 인사가 1회가 됨 — 계산해 봄)`);
    const a = run('main', X10);
    expect(act(a, 18, 'dul', 'shift')).toBe('ok');
    const b = run('main', editItems(X10, [[13, 'mat']]));
    expect(act(b, 18, 'dul', 'shift')).toBe('NO_SUCH_ACTUATOR');
    expect(b.reports.slice(0, 36).flatMap((r) => r.failures)).toEqual([]);
    expect(b.reports[20]!.cueChecks.filter((q) => q.roleId === 'tail').every((q) => q.ok)).toBe(true);
    expect(lostHandovers(a, b)).toEqual([]);
    expect(a.outcome.bowCount, 'M4 — 원래 인사 수는 다름').not.toBe(1);
    expect([b.outcome.bowCount, b.outcome.earlyBows], 'M4 — 밝힌 인사 수·이른 인사 그대로').toEqual([1, a.outcome.earlyBows]);
  });

  it("D6 (11단계 K7) O-47: 리허설 1 + 6박 막내 집게 2레일·2열로 — 첫 고칠 것 [막내, 6] '6박 빨래집게 옮기기를 빼기 — 그러면 8박 턱 교대 성공'(부작용 꼬리 없음 — 10단계 '1박 빨래집게 옮기기를 7박으로 옮기기'는 6박 옮기기가 BAD_SHIFT 로 거부되는 부작용에 기댐) — 따르면 성공", () => {
    const O47: Item[] = editItems(REH1_A_ITEMS, [], [[6, 'maknae', shift('clamp', 1, 1)]]);
    const p = panel('rehearsal1', O47);
    expect([p.fix.actorId, p.fix.beat], p.seen).toEqual(['maknae', 6]);
    expect(p.fix.text, p.seen).toBe(`${HO('막내', '턱')}6박 빨래집게 옮기기를 빼기 — 그러면 8박 턱 교대 성공(다시 계산해 확인)`);
    expect(p.all.some((l) => /7박으로 옮기기|\(그러면 \d+박 [^)]*거부됨\)/.test(l.text)), p.seen).toBe(false);
    expect(run('rehearsal1', editItems(O47, [[6, 'maknae']])).outcome.success).toBe(true);
    const old = run('rehearsal1', editItems(O47, [[1, 'maknae']], [[7, 'maknae', shift('clamp', 1, 0)]]));
    expect(act(old, 6, 'maknae', 'shift'), '10단계 우회 처방의 부작용').toBe('BAD_SHIFT');
    expect(old.outcome.success).toBe(true);
  });
});

describe("D6 (11단계 보완 K7′) 처방이 목표 박 뒤의 원래 거부되던 장치 행동을 살리면 '(그러면 … 새로 받아들여짐)'으로 밝힌다 — 처방 따라하기 막는 결함 R185, 계획을 다시 적고 처음부터 돌린 simulate", () => {
  const tune = (wheel: 'tailWheel' | 'wingWheel' | 'jawWheel', period: number, phase: number): Action => ({ type: 'tune', wheel, period, phase });
  const install = (tool: string, r: number, c: number): Action => ({ type: 'install', tool, cell: { r, c } }) as Action;
  const shift = (actuator: string, r: number, c: number): Action => ({ type: 'shift', actuator, cell: { r, c } }) as Action;
  const runExit: Action = { type: 'move', path: [{ r: 1, c: 2 }, { exit: 'trap' }], gait: 'run' };
  const HO = (holder: string, part: string) => `${holder}: ${part} 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — `;
  const INTRUDER = (part: string) => `${part} 창에 다른 장치 그림자가 들면 ${part} 큐가 어긋남 — `;
  const run = (levelId: string, items: Item[]) => simulate(getLevel(levelId), planOf(levelId, items));
  /** 기본 예산(DIAG_PANEL_BUDGET — 12단계 L7 c 로 64) 패널 — 첫 실패 박의 항목들을 캐시를 비운 뒤 순서대로(play.ts·Worker 와 같은 입력) */
  const panel = (levelId: string, items: Item[]) => {
    const level = getLevel(levelId);
    const plan = planOf(levelId, items);
    const full = simulate(level, plan);
    const f0 = full.outcome.failures[0]!;
    const ctx = { reports: full.reports.slice(0, f0.beat), struct: simulate(level, plan, { judge: false }), plan, issues: planIssues(level, plan) };
    clearBlameCache();
    const items2 = full.reports[f0.beat - 1]!.failures.map((f) => {
      const lines = diagnoseFailure(level, f, ctx);
      return { f, lines, fix: lines.find((l) => l.kind === 'fix')! };
    });
    const all = items2.flatMap((x) => x.lines);
    return { f: f0, items: items2, lines: items2[0]!.lines, fix: items2[0]!.fix, all, seen: JSON.stringify(all.map((l) => `${l.kind}:${l.actorId ?? '-'}:${l.beat ?? '-'}:${l.text}`)) };
  };
  const ho = (r: ReturnType<typeof run>, beat: number, roleId: string) => r.reports[beat - 1]?.handovers.find((h) => h.roleId === roleId)?.ok ?? null;
  const okHandovers = (r: ReturnType<typeof run>) => r.reports.flatMap((rep, i) => rep.handovers.filter((h) => h.ok).map((h) => `${h.roleId}@${i + 1}`));
  const lostHandovers = (orig: ReturnType<typeof run>, fixed: ReturnType<typeof run>) =>
    okHandovers(orig).filter((k) => {
      const [role, b] = k.split('@');
      return ho(fixed, Number(b), role!) !== true;
    });
  const firstText = (r: ReturnType<typeof run>) => {
    const f = r.outcome.failures[0];
    return f ? `${f.beat}박 ${f.reason}${f.roleId ? ` ${f.roleId}` : ''}${f.actorId ? ` ${f.actorId}` : ''}` : '-';
  };
  const act = (r: ReturnType<typeof run>, beat: number, actor: string, type: string) => {
    const a = r.reports[beat - 1]?.actions.find((x) => x.actorId === actor && x.action.type === type);
    return a ? (a.ok ? 'ok' : a.reason) : '-';
  };

  // R185 = 해법 B + 24박 맏이 날개 부채 3레일·3열로 옮기기 + 33박 맏이 큰 우산 3레일·3열 설치(처방 따라하기 corpus10 묶음 b — tests/fixtures/blamePlans.ts K7P_CASES 와 같은 항목)
  const R185: Item[] = editItems(MAIN_B_ITEMS, [], [[24, 'mat', shift('wingFan', 2, 2)], [33, 'mat', install('umbrella', 2, 2)]]);
  it("D6 (11단계 보완 K7′) R185: 45박 맏이 막차 놓침 — 첫 고칠 것 [맏이, 24] '…24박 날개 부채 옮기기를 빼기 — 그러면 31박 날개 교대 성공(다시 계산해 확인) (그러면 33박 맏이 큰 우산 설치가 새로 받아들여짐) (이것만 고치면 36박 …)' — 따르면 31박 교대 성공·33박 설치 받아들여짐(원래 CELL_HAS_DEVICE)·인사 1 → 0회·첫 실패 36박 턱(예고대로), 다음 패널 [맏이, 33] 을 따르면 성공(인사 1회)", () => {
    const p = panel('main', R185);
    expect(`${p.f.beat}박 ${p.f.reason}`).toBe('45박 MISSED_BUS');
    expect(p.items.length).toBe(1);
    expect([p.fix.actorId, p.fix.beat], p.seen).toEqual(['mat', 24]);
    expect(p.fix.text, p.seen).toBe(
      // 13단계 M4 (a): 경첩은 그대로지만 새로 받아들여진 큰 우산이 머리 창을 가려 인사 1 → 0 — 계산한 인사 수를 K7′ 꼬리 뒤에 밝힘
      `${HO('맏이', '날개')}24박 날개 부채 옮기기를 빼기 — 그러면 31박 날개 교대 성공(다시 계산해 확인) (그러면 33박 맏이 큰 우산 설치가 새로 받아들여짐) (그러면 인사가 0회가 됨 — 계산해 봄) (이것만 고치면 36박 퇴장 뒤 부위 큐 실패(턱)로 다시 멈춤 — 고친 뒤 다시 진행해 확인)`,
    );
    // 원래: 33박 설치는 그 칸의 날개 부채 때문에 거부, 무대에 큰 우산이 없어 인사 완주
    const a = run('main', R185);
    expect(act(a, 33, 'mat', 'install')).toBe('CELL_HAS_DEVICE');
    expect(ho(a, 31, 'wing')).toBe(false);
    expect(firstText(a)).toBe('45박 MISSED_BUS mat');
    expect([a.outcome.bowCount, a.outcome.earlyBows]).toEqual([1, 0]);
    // 처방대로: 목표(31박 교대) 성공·잔여 예고(36박 턱) 적중, 꼬리가 밝힌 대로 33박 설치가 받아들여지고(목표 31 뒤) 큰 우산이 인사를 가림
    const fixed = editItems(R185, [[24, 'mat']]);
    const b = run('main', fixed);
    expect(ho(b, 31, 'wing')).toBe(true);
    expect(act(b, 33, 'mat', 'install')).toBe('ok');
    expect(lostHandovers(a, b)).toEqual([]);
    expect(firstText(b)).toBe('36박 POST_EXIT_CUE jaw');
    expect([b.outcome.exitBeats.mat, b.outcome.boarded.mat]).toEqual([35, true]);
    expect([b.outcome.bowCount, b.outcome.earlyBows]).toEqual([0, 0]);
    // 다음 패널: 33박 큰 우산 설치를 짚음 → 따르면 끝까지 성공(인사 1회) — 연쇄 2번
    const p2 = panel('main', fixed);
    expect(`${p2.f.beat}박 ${p2.f.reason}`).toBe('36박 POST_EXIT_CUE');
    expect([p2.fix.actorId, p2.fix.beat], p2.seen).toEqual(['mat', 33]);
    // 13단계 M4: 33박 설치를 빼면 머리 창이 비어 인사가 다시 1회(계산한 사실 — 아래 c 로 확인)
    expect(p2.fix.text, p2.seen).toBe(`${INTRUDER('턱')}33박 큰 우산 설치를 빼거나 턱 창에 그림자가 닿지 않는 칸에 두기 (그러면 인사가 1회가 됨 — 계산해 봄)`);
    const c = run('main', editItems(fixed, [[33, 'mat']]));
    expect(c.outcome.success).toBe(true);
    expect([c.outcome.bowCount, c.outcome.earlyBows]).toEqual([1, 0]);
  });

  it("D6 (11단계 보완 K7′) T14: 35박 의심 — 첫 고칠 것 [맏이, 33] '꼬리 창에 … — 33박 큰 우산 설치를 빼거나 … (그러면 41박 맏이 큰 우산 설치가 새로 받아들여짐)' — 따르면 41박 설치가 실제로 받아들여짐(원래 NO_TOOL — 목표 35 뒤)", () => {
    const T14: Item[] = editItems(MAIN_A_ITEMS, [[10, 'maknae'], [11, 'maknae']], [
      [7, 'maknae', tune('wingWheel', 2, 1)],
      [9, 'maknae', runExit],
      [33, 'mat', install('umbrella', 1, 2)],
      [41, 'mat', install('umbrella', 2, 0)],
    ]);
    const p = panel('main', T14);
    expect(`${p.f.beat}박 ${p.f.reason}`).toBe('35박 SUSPICION');
    expect([p.fix.actorId, p.fix.beat], p.seen).toEqual(['mat', 33]);
    expect(p.fix.text, p.seen).toBe(`${INTRUDER('꼬리')}33박 큰 우산 설치를 빼거나 꼬리 창에 그림자가 닿지 않는 칸에 두기 (그러면 41박 맏이 큰 우산 설치가 새로 받아들여짐)`);
    const a = run('main', T14);
    expect(act(a, 41, 'mat', 'install')).toBe('NO_TOOL');
    const b = run('main', editItems(T14, [[33, 'mat']]));
    expect(act(b, 41, 'mat', 'install')).toBe('ok');
    expect(b.reports[34]!.cueChecks.filter((q) => q.roleId === 'tail').every((q) => q.ok)).toBe(true);
    expect(lostHandovers(a, b)).toEqual([]);
  });

  it("D6 (11단계 보완 K7′ 대조) Q29: 20박 막내 막차 놓침 — 첫 고칠 것 [막내, 1] '1박에 막내가 턱 부채를 3레일·1열에 설치(그 박 빈 칸에 넣기) — 그러면 8박 턱 교대 성공' — 따르면 3박 연결(원래 NO_SUCH_ACTUATOR)이 살아나지만 목표 8박 이하(처방의 수단)라 '새로 받아들여짐' 꼬리 없음", () => {
    const Q29: Item[] = editItems(MAIN_B_ITEMS, [[1, 'maknae'], [5, 'mat']], [[5, 'mat', tune('wingWheel', 4, 0)]]);
    const p = panel('main', Q29);
    expect(`${p.f.beat}박 ${p.f.reason}`).toBe('20박 MISSED_BUS');
    expect([p.fix.actorId, p.fix.beat], p.seen).toEqual(['maknae', 1]);
    expect(p.fix.text, p.seen).toBe(`${HO('막내', '턱')}1박에 막내가 턱 부채를 3레일·1열에 설치(그 박 빈 칸에 넣기) — 그러면 8박 턱 교대 성공(다시 계산해 확인)`);
    expect(p.all.some((l) => /새로 받아들여짐/.test(l.text)), p.seen).toBe(false);
    const a = run('main', Q29);
    expect(act(a, 3, 'maknae', 'attach')).toBe('NO_SUCH_ACTUATOR');
    const b = run('main', editItems(Q29, [], [[1, 'maknae', install('jawFan', 2, 0)]]));
    expect(act(b, 3, 'maknae', 'attach')).toBe('ok');
    expect(ho(b, 8, 'jaw')).toBe(true);
    expect(lostHandovers(a, b)).toEqual([]);
    expect(b.outcome.failures[0]!.beat).toBeGreaterThan(20);
  });
});

describe('D6 (12단계 L1·L2·L3·L4·L5) 처방 [배우, 박]과 그 부작용 밝힘이 따르면 그대로 일어나는가 — 계획을 다시 적고 처음부터 돌린 simulate(검토관 11단계 말뭉치·처방 따라하기 850·저장 해법)', () => {
  const tune = (wheel: 'tailWheel' | 'wingWheel' | 'jawWheel', period: number, phase: number): Action => ({ type: 'tune', wheel, period, phase });
  const att = (tool: string, source: string, actuator: string): Action => ({ type: 'attach', tool, source, actuator }) as Action;
  const start = (wheel: 'tailWheel' | 'wingWheel' | 'jawWheel'): Action => ({ type: 'start', wheel });
  const install = (tool: string, r: number, c: number): Action => ({ type: 'install', tool, cell: { r, c } }) as Action;
  const shift = (actuator: string, r: number, c: number): Action => ({ type: 'shift', actuator, cell: { r, c } }) as Action;
  const HAND: Action = { type: 'handover' };
  const PASS: Action = { type: 'move', path: [{ r: 1, c: 2 }], gait: 'walk' };
  const OUT: Action = { type: 'move', path: [{ exit: 'trap' }], gait: 'walk' };
  const RUN_EXIT: Action = { type: 'move', path: [{ r: 1, c: 2 }, { exit: 'trap' }], gait: 'run' };
  const LATCH: Action = att('bowLatch', 'curtainCue', 'headHinge');
  const HO = (holder: string, part: string) => `${holder}: ${part} 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — `;
  const INTRUDER = (part: string) => `${part} 창에 다른 장치 그림자가 들면 ${part} 큐가 어긋남 — `;
  /** 부작용 꼬리(그러면 …이 거부됨 / …도 대상이 없어 거부됨 / …이 새로 받아들여짐) */
  const SIDE = /\(그러면 [^()]*(거부됨|새로 받아들여짐)\)/;
  const SOL = (id: string): Item[] => SOLUTIONS.find((s) => s.id === id)!.plan.entries.map((e) => [e.beat, e.actor, e.action] as Item);
  const run = (levelId: string, items: Item[]) => simulate(getLevel(levelId), planOf(levelId, items));
  /** 기본 예산(64) 패널 — 첫 실패 박의 항목들을 캐시를 비운 뒤 순서대로 */
  const panel = (levelId: string, items: Item[]) => {
    const level = getLevel(levelId);
    const plan = planOf(levelId, items);
    const full = simulate(level, plan);
    const f0 = full.outcome.failures[0]!;
    const ctx = { reports: full.reports.slice(0, f0.beat), struct: simulate(level, plan, { judge: false }), plan, issues: planIssues(level, plan) };
    clearBlameCache();
    const items2 = full.reports[f0.beat - 1]!.failures.map((f) => {
      const lines = diagnoseFailure(level, f, ctx);
      return { f, lines, fix: lines.find((l) => l.kind === 'fix')! };
    });
    const all = items2.flatMap((x) => x.lines);
    return { f: f0, items: items2, lines: items2[0]!.lines, fix: items2[0]!.fix, all, seen: JSON.stringify(all.map((l) => `${l.kind}:${l.actorId ?? '-'}:${l.beat ?? '-'}:${l.text}`)) };
  };
  const ho = (r: ReturnType<typeof run>, beat: number, roleId: string) => r.reports[beat - 1]?.handovers.find((h) => h.roleId === roleId)?.ok ?? null;
  const okHandovers = (r: ReturnType<typeof run>) => r.reports.flatMap((rep, i) => rep.handovers.filter((h) => h.ok).map((h) => `${h.roleId}@${i + 1}`));
  const lostHandovers = (orig: ReturnType<typeof run>, fixed: ReturnType<typeof run>) =>
    okHandovers(orig).filter((k) => {
      const [role, b] = k.split('@');
      return ho(fixed, Number(b), role!) !== true;
    });
  const firstText = (r: ReturnType<typeof run>) => {
    const f = r.outcome.failures[0];
    return f ? `${f.beat}박 ${f.reason}${f.roleId ? ` ${f.roleId}` : ''}${f.actorId ? ` ${f.actorId}` : ''}` : '-';
  };
  /** 그 박 그 배우의(자동이 아닌) 행동 결과('ok' 또는 거부 사유, 없으면 '-') */
  const act = (r: ReturnType<typeof run>, beat: number, actor: string) => {
    const a = r.reports[beat - 1]?.actions.find((x) => x.actorId === actor && !x.auto);
    return a ? (a.ok ? 'ok' : a.reason) : '-';
  };
  /** 원래 탑승한 배우가 고친 계획에서 탑승하지 못함(탑승 잃음) */
  const lostBoard = (a: ReturnType<typeof run>, b: ReturnType<typeof run>) => Object.keys(a.outcome.boarded).filter((k) => a.outcome.boarded[k] === true && b.outcome.boarded[k] !== true);

  // ── L1 (a)·(b): YY42(검토관 11단계 (y) — 밝히지 않은 인사 잃음, topGap 1) ──
  //  1박 막내 빨래집게 2레일·1열, 2박 막내 하품 캠 → 날개 바퀴·날개 회전팔(빨래집게에 신호 없음 → 8박 턱 교대 실패), 4박 둘째 꼬리 회전팔 1레일·3열(19박 꼬리 실패),
  //  4박 맏이 래치 → 날개 바퀴·날개 회전팔(하품 캠이 먼저 — ACTUATOR_ALREADY_LINKED), 12박 맏이 인사 래치(커튼콜 → 머리 경첩) → 105박 인사 1회.
  //  11단계 처방 '2박 하품 캠 연결 바퀴를 턱 바퀴로·작동기를 빨래집게로 바꾸기'는 날개 회전팔을 비워 4박 래치를 받아들여지게 하고(래치 도구가 작업대를 떠남)
  //  12박 인사 래치를 NO_TOOL 로 거부되게 해 인사 0회 — 밝힘이 없었다. 12단계: 4박 래치는 턱 목표의 길 밖·교란이라 그 처방은 다른 고쳐짐이 있으면 고르지 않음 →
  //  부작용 없는 고쳐짐 '7박에 막내가 못을 턱 바퀴에 고정하고 빨래집게에 연결(그 박 빈 칸에 넣기)'(손 셈: 7박은 교대 전 마지막 빈 박, 턱 바퀴 4·0 가동 중 → 8박 c = 0 못 발화).
  const YY42: Item[] = [
    [1, 'maknae', install('clamp', 1, 0)], [1, 'mat', install('wingArm', 0, 1)], [2, 'dul', tune('tailWheel', 2, 0)], [2, 'maknae', att('jawCam', 'wingWheel', 'wingArm')],
    [3, 'maknae', tune('jawWheel', 4, 0)], [4, 'dul', install('tailArm', 0, 2)], [4, 'mat', att('bowLatch', 'wingWheel', 'wingArm')], [5, 'maknae', start('jawWheel')],
    [5, 'mat', tune('wingWheel', 2, 0)], [6, 'dul', att('tailNail', 'tailWheel', 'tailArm')], [8, 'dul', start('tailWheel')], [8, 'maknae', HAND], [9, 'mat', start('wingWheel')],
    [10, 'maknae', PASS], [11, 'maknae', OUT], [12, 'mat', LATCH], [19, 'dul', HAND], [24, 'dul', PASS], [25, 'dul', OUT], [33, 'mat', tune('wingWheel', 4, 2)],
    [39, 'mat', HAND], [42, 'mat', PASS], [43, 'mat', OUT],
  ];
  it("D6 (12단계 L1) YY42: 20박 막차 놓침 — 첫 고칠 것 [막내, 7] '7박에 막내가 못을 턱 바퀴에 고정하고 빨래집게에 연결(그 박 빈 칸에 넣기) — 그러면 8박 턱 교대 성공(다시 계산해 확인)'(부작용 꼬리 없음 — 부작용 없는 고쳐짐) — 따르면 8박 턱 교대·4박 래치 그대로 거부·12박 인사 래치 그대로·인사 1회 유지·교대·탑승 잃음 0 / 11단계 처방은 4박 래치 받아들여짐·12박 NO_TOOL·인사 0회", () => {
    const p = panel('main', YY42);
    expect(`${p.f.beat}박 ${p.f.reason} ${p.f.actorId}`).toBe('20박 MISSED_BUS maknae');
    expect([p.fix.actorId, p.fix.beat], p.seen).toEqual(['maknae', 7]);
    expect(p.fix.text, p.seen).toBe(`${HO('막내', '턱')}7박에 막내가 못을 턱 바퀴에 고정하고 빨래집게에 연결(그 박 빈 칸에 넣기) — 그러면 8박 턱 교대 성공(다시 계산해 확인)`);
    expect(p.all.some((l) => SIDE.test(l.text) || /2박 하품 캠 연결/.test(l.text)), p.seen).toBe(false);
    // 13단계 M4: 그 처방은 빨래집게만 바꿈 — 머리를 움직이는 작동기(경첩)·머리 창 분류 그대로라 인사 꼬리 없음(소음 없음)
    expect(p.all.some((l) => /\((그러면 인사[^()]*회가 됨|그러면 \d+박부터 머리 움직임|인사[^()]*확인하지 못함)/.test(l.text)), p.seen).toBe(false);
    const a = run('main', YY42);
    const b = run('main', [...YY42, [7, 'maknae', att('jawNail', 'jawWheel', 'clamp')]]);
    expect([act(a, 4, 'mat'), act(a, 12, 'mat'), a.outcome.bowCount]).toEqual(['ACTUATOR_ALREADY_LINKED', 'ok', 1]);
    expect(ho(b, 8, 'jaw')).toBe(true);
    expect([act(b, 4, 'mat'), act(b, 12, 'mat'), b.outcome.bowCount], '부작용 없음 — 래치·인사 그대로').toEqual(['ACTUATOR_ALREADY_LINKED', 'ok', 1]);
    expect(lostHandovers(a, b)).toEqual([]);
    expect(lostBoard(a, b)).toEqual([]);
    expect(b.outcome.failures[0]!.beat, firstText(b)).toBeGreaterThan(20);
    // 11단계 처방의 사실(이제 고르지 않는 이유): 4박 래치 새로 받아들여짐 · 12박 인사 래치 NO_TOOL · 인사 1 → 0
    const old = run('main', editItems(YY42, [[2, 'maknae']], [[2, 'maknae', att('jawCam', 'jawWheel', 'clamp')]]));
    expect(ho(old, 8, 'jaw')).toBe(true);
    expect([act(old, 4, 'mat'), act(old, 12, 'mat'), old.outcome.bowCount]).toEqual(['ok', 'NO_TOOL', 0]);
  });

  // ── L1 (b): R15(처방 따라하기 850) — 목표 박 뒤의 편집 밖 장치 행동이 새로 거부됨을 밝힘(고르는 순서는 그대로) ──
  //  해법 B 계열 + 7박 막내 턱 부채를 2레일·1열로 옮기기(8박 턱 교대 실패) + 25박 맏이 날개 부채를 3레일·1열로 옮기기 + 26박 둘째 턱 바퀴 4·1(교대 뒤 — 효력 없음).
  //  7박 옮기기를 빼면 턱 부채가 3레일·1열에 남아 25박 맏이 옮기기는 그 칸에 장치가 있어 CELL_HAS_DEVICE.
  const R15: Item[] = [
    [1, 'maknae', install('jawFan', 2, 0)], [1, 'mat', install('wingFan', 2, 1)], [2, 'dul', tune('tailWheel', 4, 0)], [2, 'maknae', tune('jawWheel', 4, 0)],
    [3, 'maknae', att('jawCam', 'jawWheel', 'jawFan')], [4, 'dul', install('tailFan', 2, 4)], [4, 'mat', att('wingCam', 'wingWheel', 'wingFan')], [5, 'maknae', start('jawWheel')],
    [5, 'mat', tune('wingWheel', 4, 2)], [6, 'dul', att('tailCam', 'tailWheel', 'tailFan')], [7, 'maknae', shift('jawFan', 1, 0)], [8, 'maknae', HAND], [8, 'mat', start('wingWheel')],
    [9, 'mat', LATCH], [10, 'dul', start('tailWheel')], [10, 'maknae', PASS], [11, 'maknae', OUT], [15, 'dul', HAND], [18, 'dul', PASS], [19, 'dul', OUT],
    [25, 'mat', shift('wingFan', 2, 0)], [26, 'dul', tune('jawWheel', 4, 1)], [31, 'mat', HAND], [34, 'mat', PASS], [35, 'mat', OUT],
  ];
  it("D6 (12단계 L1 b) R15: 첫 고칠 것 [막내, 7] '7박 턱 부채 옮기기를 빼기 — 그러면 8박 턱 교대 성공(다시 계산해 확인) (그러면 25박 맏이 날개 부채 옮기기가 거부됨)' — 따르면 25박 옮기기가 실제로 거부(CELL_HAS_DEVICE)되고 끝까지 성공(교대·탑승·인사 잃음 없음)", () => {
    const p = panel('main', R15);
    expect([p.fix.actorId, p.fix.beat], p.seen).toEqual(['maknae', 7]);
    expect(p.fix.text, p.seen).toBe(`${HO('막내', '턱')}7박 턱 부채 옮기기를 빼기 — 그러면 8박 턱 교대 성공(다시 계산해 확인) (그러면 25박 맏이 날개 부채 옮기기가 거부됨)`);
    const a = run('main', R15);
    const b = run('main', editItems(R15, [[7, 'maknae']]));
    expect([act(a, 25, 'mat'), act(b, 25, 'mat')]).toEqual(['ok', 'CELL_HAS_DEVICE']);
    expect(ho(b, 8, 'jaw')).toBe(true);
    expect(lostHandovers(a, b)).toEqual([]);
    expect(b.outcome.success, firstText(b)).toBe(true);
    expect(b.outcome.bowCount).toBe(1);
  });

  // ── L2: K4 과차단 바로잡기(검토관 11단계 (w) W6·W26) — 대기 역할 배우가 자기 장치를 막내가 처음 맞춘 턱 바퀴에 건 실수 ──
  //  W6 = 날개 펄럭임 해법 − 5박 막내 턱 바퀴 가동 + 6박 둘째 꼬리 못 → 턱 바퀴(19박 꼬리 교대는 원래 실패). 턱 바퀴의 박자는 처음 맞춘 막내(3박 4·0)의 것(R-6.2) →
  //  7박 막내 가동은 꼬리 길 밖. 11단계 단서 '…8박 교대는 되지만 19박 꼬리 교대를 잃음(계산해 봄)'은 원래 실패하던 교대를 '잃음'이라 한 거짓 단서.
  const W6: Item[] = [
    [1, 'maknae', install('clamp', 1, 0)], [1, 'mat', install('wingArm', 0, 1)], [2, 'dul', tune('tailWheel', 2, 0)], [2, 'maknae', att('jawNail', 'jawWheel', 'clamp')],
    [3, 'maknae', tune('jawWheel', 4, 0)], [4, 'dul', install('tailArm', 0, 4)], [4, 'mat', att('wingNail', 'wingWheel', 'wingArm')], [5, 'mat', tune('wingWheel', 2, 0)],
    [6, 'dul', att('tailNail', 'jawWheel', 'tailArm')], [8, 'dul', start('tailWheel')], [8, 'maknae', HAND], [9, 'mat', start('wingWheel')], [10, 'maknae', PASS], [11, 'maknae', OUT],
    [12, 'mat', LATCH], [19, 'dul', HAND], [24, 'dul', PASS], [25, 'dul', OUT], [33, 'mat', tune('wingWheel', 4, 2)], [39, 'mat', HAND], [42, 'mat', PASS], [43, 'mat', OUT],
  ];
  it("D6 (12단계 L2) W6: 첫 고칠 것 [막내, 7] '…빨래집게(2레일·1열)의 바퀴가 멈춰 있음: 7박에 막내가 턱 바퀴 ‘가동’(다음 박부터 효력 — 그러면 8박 교대 성공, 다시 계산해 확인)' — 패널에 '…교대를 잃음' 없음(19박 꼬리는 원래 실패) · 따르면 8박 턱 교대·교대 잃음 0, 다음 패널 [둘째, 6] '6박 꼬리 못 연결 바퀴를 꼬리 바퀴로 바꾸기 …'까지 따르면 성공(연쇄 2번)", () => {
    const p = panel('main', W6);
    expect([p.fix.actorId, p.fix.beat], p.seen).toEqual(['maknae', 7]);
    expect(p.fix.text, p.seen).toBe(`${HO('막내', '턱')}빨래집게(2레일·1열)의 바퀴가 멈춰 있음: 7박에 막내가 턱 바퀴 ‘가동’(다음 박부터 효력 — 그러면 8박 교대 성공, 다시 계산해 확인)`);
    expect(p.all.some((l) => /교대를 잃음|고칠 길이 막힘/.test(l.text)), p.seen).toBe(false);
    const a = run('main', W6);
    expect(ho(a, 19, 'tail'), '19박 꼬리 교대는 원래 실패(대기 교대)').toBe(false);
    const fixed = [...W6, [7, 'maknae', start('jawWheel')] as Item];
    const b = run('main', fixed);
    expect(ho(b, 8, 'jaw')).toBe(true);
    expect(lostHandovers(a, b)).toEqual([]);
    expect(firstText(b)).toBe('35박 MISSED_BUS dul');
    const p2 = panel('main', fixed);
    expect([p2.fix.actorId, p2.fix.beat], p2.seen).toEqual(['dul', 6]);
    expect(p2.fix.text, p2.seen).toBe(`${HO('둘째', '꼬리')}6박 꼬리 못 연결 바퀴를 꼬리 바퀴로 바꾸기(지금 턱 바퀴) — 그러면 19박 꼬리 교대 성공(다시 계산해 확인)`);
    const c = run('main', editItems(fixed, [[6, 'dul']], [[6, 'dul', att('tailNail', 'tailWheel', 'tailArm')]]));
    expect(c.outcome.success, firstText(c)).toBe(true);
  });

  it("D6 (12단계 L2) W26: 잠금 전 엉뚱한 하품 해법의 3박 막내 턱 2·1 + 6박 둘째 꼬리 못 → 턱 바퀴 — 첫 고칠 것 [막내, 3] '3박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 2·위상 1) — 그러면 8박 턱 교대 성공(다시 계산해 확인)' — 따르면 8박 턱·39박 날개 유지, 6박 바퀴를 꼬리 바퀴로까지 고치면 성공", () => {
    const W26 = editItems(SOL('main-early-double-yawn'), [[3, 'maknae'], [6, 'dul']], [[3, 'maknae', tune('jawWheel', 2, 1)], [6, 'dul', att('tailNail', 'jawWheel', 'tailArm')]]);
    const p = panel('main', W26);
    expect([p.fix.actorId, p.fix.beat], p.seen).toEqual(['maknae', 3]);
    expect(p.fix.text, p.seen).toBe(`${HO('막내', '턱')}3박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 2·위상 1) — 그러면 8박 턱 교대 성공(다시 계산해 확인)`);
    expect(p.all.some((l) => /교대를 잃음|고칠 길이 막힘/.test(l.text)), p.seen).toBe(false);
    const a = run('main', W26);
    const fixed = editItems(W26, [[3, 'maknae']], [[3, 'maknae', tune('jawWheel', 4, 0)]]);
    const b = run('main', fixed);
    expect([ho(a, 8, 'jaw'), ho(b, 8, 'jaw'), ho(b, 39, 'wing')]).toEqual([false, true, true]);
    expect(lostHandovers(a, b)).toEqual([]);
    const c = run('main', editItems(fixed, [[6, 'dul']], [[6, 'dul', att('tailNail', 'tailWheel', 'tailArm')]]));
    expect(c.outcome.success, firstText(c)).toBe(true);
  });

  // ── L3: SPEC 반대 전략(저장 해법 main-late-*) — 마감 박 D 에 통로로 한 칸만 걷고 D + 1 박 퇴장. (d) 그 박 이동을 출구까지 달리는 이동으로(R-9 달리기 두 걸음) ──
  const L3: Array<{ id: string; actor: string; name: string; D: number; clock: string }> = [
    { id: 'main-late-maknae', actor: 'maknae', name: '막내', D: 20, clock: '20:55:30' },
    { id: 'main-late-dul', actor: 'dul', name: '둘째', D: 35, clock: '20:56:15' },
    { id: 'main-late-mat', actor: 'mat', name: '맏이', D: 45, clock: '20:56:45' },
  ];
  for (const c of L3) {
    it(`D6 (12단계 L3) ${c.id}: ${c.D}박 막차 놓침 — 첫 고칠 것 [${c.name}, ${c.D}] '${c.name}: ${c.D}박(${c.clock})까지 출구에 닿도록 ${c.D}박 ${c.name} 이동을 ‘달려서 2레일·3열 → 트랩으로 퇴장’으로 바꾸기(지금 ‘걸어서 2레일·3열로 이동’) — 그러면 ${c.D}박 탑승(다시 계산해 확인)', 원인 '…퇴장 예약이 ${c.D + 1}박 …' [${c.name}, ${c.D + 1}] 그대로 — 따르면 ${c.D}박 탑승·끝까지 성공`, () => {
      const items = SOL(c.id);
      const p = panel('main', items);
      expect(`${p.f.beat}박 ${p.f.reason} ${p.f.actorId}`).toBe(`${c.D}박 MISSED_BUS ${c.actor}`);
      expect([p.fix.actorId, p.fix.beat], p.seen).toEqual([c.actor, c.D]);
      expect(p.fix.text, p.seen).toBe(`${c.name}: ${c.D}박(${c.clock})까지 출구에 닿도록 ${c.D}박 ${c.name} 이동을 ‘달려서 2레일·3열 → 트랩으로 퇴장’으로 바꾸기(지금 ‘걸어서 2레일·3열로 이동’) — 그러면 ${c.D}박 탑승(다시 계산해 확인)`);
      const cause = p.lines.find((l) => l.kind === 'cause')!;
      expect([cause.actorId, cause.beat, cause.text], p.seen).toEqual([c.actor, c.D + 1, `${c.name} 퇴장 예약이 ${c.D + 1}박 — 마감 ${c.D}박(${c.clock})보다 1박 늦음`]);
      const a = run('main', items);
      const b = run('main', editItems(items, [[c.D, c.actor]], [[c.D, c.actor, RUN_EXIT]]));
      expect(b.outcome.success, firstText(b)).toBe(true);
      expect(b.outcome.exitBeats[c.actor]).toBe(c.D);
      expect(lostHandovers(a, b)).toEqual([]);
    });
  }

  // ── L4: 계산 처방 승격 — Y33(처방 따라하기 850). 첫 항목(막내 막차 놓침) 자신의 처방은 일반 문구뿐 → 다른 부위 줄(꼬리 19박)의 확인된 교대 편집이 첫 고칠 것 ──
  const Y33: Item[] = [
    [1, 'maknae', install('clamp', 2, 2)], [1, 'mat', install('wingArm', 0, 1)], [2, 'dul', tune('tailWheel', 2, 0)], [2, 'maknae', att('jawCam', 'jawWheel', 'wingArm')],
    [3, 'maknae', tune('jawWheel', 4, 0)], [4, 'dul', install('tailArm', 0, 4)], [4, 'mat', att('wingNail', 'wingWheel', 'wingArm')], [5, 'maknae', start('jawWheel')],
    [5, 'mat', tune('wingWheel', 4, 2)], [6, 'dul', att('tailNail', 'tailWheel', 'clamp')], [8, 'dul', start('tailWheel')], [8, 'maknae', HAND], [8, 'mat', start('wingWheel')],
    [9, 'mat', LATCH], [10, 'maknae', PASS], [11, 'maknae', OUT], [19, 'dul', HAND], [26, 'dul', PASS], [27, 'dul', OUT], [39, 'mat', HAND], [42, 'mat', PASS], [43, 'mat', OUT],
  ];
  it("D6 (12단계 L4) Y33: 20박 막내 막차 놓침 — 첫 고칠 것 [둘째, 6] '꼬리 19박(●) 교대 실패 — 6박 꼬리 못 연결 작동기를 꼬리 회전팔로 바꾸기(지금 빨래집게) — 그러면 19박 꼬리 교대 성공(다시 계산해 확인)'(올린 처방), 일반 문구 [막내, 8] 은 그다음 고칠 것 — 따르면 19박 꼬리 교대·교대 잃음 0·20박 앞 새 실패 없음(20박 실패는 원래 막내 막차 놓침뿐)", () => {
    const p = panel('main', Y33);
    expect(`${p.f.beat}박 ${p.f.reason} ${p.f.actorId}`).toBe('20박 MISSED_BUS maknae');
    const fixes = p.lines.filter((l) => l.kind === 'fix');
    // 13단계 M2: 올린 처방을 따라도 패널 박(20)의 막내 막차 놓침은 남음(승격 확인 진행이 계산 — 아래 b 로 확인) — 줄 끝에 밝힘
    expect([fixes[0]!.actorId, fixes[0]!.beat, fixes[0]!.text], p.seen).toEqual([
      'dul',
      6,
      '꼬리 19박(●) 교대 실패 — 6박 꼬리 못 연결 작동기를 꼬리 회전팔로 바꾸기(지금 빨래집게) — 그러면 19박 꼬리 교대 성공(다시 계산해 확인) (이것만 고치면 20박 막내 막차 놓침은 그대로 남음 — 그다음 고칠 것 참고)',
    ]);
    expect([fixes[1]!.actorId, fixes[1]!.beat], p.seen).toEqual(['maknae', 8]);
    expect(fixes[1]!.text.startsWith(`${HO('막내', '턱')}장치 레일(조명 쪽일수록 그림자가 큼)·위상·가동을 확인`), p.seen).toBe(true);
    const a = run('main', Y33);
    const b = run('main', editItems(Y33, [[6, 'dul']], [[6, 'dul', att('tailNail', 'tailWheel', 'tailArm')]]));
    expect([ho(a, 19, 'tail'), ho(b, 19, 'tail')]).toEqual([false, true]);
    expect(lostHandovers(a, b)).toEqual([]);
    expect(b.reports.slice(0, 20).flatMap((r) => r.failures.map((f) => `${f.beat}:${f.reason}:${f.actorId ?? ''}`))).toEqual(['20:MISSED_BUS:maknae']);
  });

  // ── L5: 딸린 거부 — X89 3단계 계획(처방 따라하기 850, QA O-56): 해법 A + 28박 맏이 날개 부채 1레일·3열 설치 + 32박 그 부채를 3레일·3열로 옮기기 ──
  //  28박 설치를 빼면 32박 옮기기는 대상(날개 부채)이 무대에 없어 NO_SUCH_ACTUATOR — 편집이 치운 장치를 대상으로 한 뒤 행동(딸린 거부)은 강등 사유가 아니고 꼬리로 밝힘.
  //  11단계는 이를 부작용으로 강등해 '32박 옮길 칸을 1레일·4열로'를 골랐고 따르면 45박 꼬리 퇴장 뒤 큐 실패(예고 없음 — 잔여 예고 범위, 엔진 freshFailure 로 고침).
  const X89 = editItems(MAIN_A_ITEMS, [], [[28, 'mat', install('wingFan', 0, 2)], [32, 'mat', shift('wingFan', 2, 2)]]);
  it("D6 (12단계 L5) X89: 46박 날개 퇴장 뒤 큐 — 첫 고칠 것 [맏이, 28] '날개 창에 … — 28박 날개 부채 설치를 빼거나 날개 창에 그림자가 닿지 않는 칸에 두기 (그러면 32박 맏이 날개 부채 옮기기도 대상이 없어 거부됨)' — 따르면 32박 NO_SUCH_ACTUATOR(밝힌 대로)·끝까지 성공 / 11단계 처방(32박 옮길 칸 1레일·4열)은 예고 없이 45박 꼬리 퇴장 뒤 큐 실패", () => {
    const p = panel('main', X89);
    expect(`${p.f.beat}박 ${p.f.reason} ${p.f.roleId}`).toBe('46박 POST_EXIT_CUE wing');
    expect([p.fix.actorId, p.fix.beat], p.seen).toEqual(['mat', 28]);
    expect(p.fix.text, p.seen).toBe(`${INTRUDER('날개')}28박 날개 부채 설치를 빼거나 날개 창에 그림자가 닿지 않는 칸에 두기 (그러면 32박 맏이 날개 부채 옮기기도 대상이 없어 거부됨)`);
    expect(p.all.some((l) => /옮길 칸/.test(l.text)), p.seen).toBe(false);
    const a = run('main', X89);
    const b = run('main', editItems(X89, [[28, 'mat']]));
    expect([act(a, 32, 'mat'), act(b, 32, 'mat')]).toEqual(['ok', 'NO_SUCH_ACTUATOR']);
    expect(b.outcome.success, firstText(b)).toBe(true);
    const old = run('main', editItems(X89, [[32, 'mat']], [[32, 'mat', shift('wingFan', 0, 3)]]));
    expect(firstText(old)).toBe('45박 POST_EXIT_CUE tail');
  });
});

describe('D6 (13단계 M1·M2·M4·M5·M6·M7) 처방 [배우, 박]과 그 줄이 밝힌 사실이 따르면 그대로 일어나는가 — 계획을 테스트 안에 다시 적고 처음부터 돌린 simulate(검토관 12단계 새 적대 (m)·10단계 검토관 말뭉치·처방 따라하기 850·손으로 만든 꼴)', () => {
  const tune = (wheel: 'tailWheel' | 'wingWheel' | 'jawWheel', period: number, phase: number): Action => ({ type: 'tune', wheel, period, phase });
  const att = (tool: string, source: string, actuator: string): Action => ({ type: 'attach', tool, source, actuator }) as Action;
  const start = (wheel: 'tailWheel' | 'wingWheel' | 'jawWheel'): Action => ({ type: 'start', wheel });
  const install = (tool: string, r: number, c: number): Action => ({ type: 'install', tool, cell: { r, c } }) as Action;
  const shift = (actuator: string, r: number, c: number): Action => ({ type: 'shift', actuator, cell: { r, c } }) as Action;
  const HAND: Action = { type: 'handover' };
  const PASS: Action = { type: 'move', path: [{ r: 1, c: 2 }], gait: 'walk' };
  const OUT: Action = { type: 'move', path: [{ exit: 'trap' }], gait: 'walk' };
  const RUN_EXIT: Action = { type: 'move', path: [{ r: 1, c: 2 }, { exit: 'trap' }], gait: 'run' };
  const LATCH: Action = att('bowLatch', 'curtainCue', 'headHinge');
  const HO = (holder: string, part: string) => `${holder}: ${part} 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — `;
  const INTRUDER = (part: string) => `${part} 창에 다른 장치 그림자가 들면 ${part} 큐가 어긋남 — `;
  const HO19 = ' — 그러면 19박 꼬리 교대 성공(다시 계산해 확인)';
  /** M4 인사 꼬리(계산한 인사 수)·M2 승격 줄 '제자리' 꼬리 */
  const BOW = (n: number, e?: number) => (e === undefined ? ` (그러면 인사가 ${n}회가 됨 — 계산해 봄)` : ` (그러면 인사 ${n}회·이른 인사 ${e}회가 됨 — 계산해 봄)`);
  const BOW_TAIL = /\((그러면 인사[^()]*회가 됨 — 계산해 봄|그러면 \d+박부터 머리 움직임이 달라짐 — 인사는 끝까지 진행해 확인|인사[^()]*확인하지 못함)\)/;
  const STAYS = (F: number, what: string) => ` (이것만 고치면 ${F}박 ${what} 그대로 남음 — 그다음 고칠 것 참고)`;
  const SOL = (id: string): Item[] => SOLUTIONS.find((s) => s.id === id)!.plan.entries.map((e) => [e.beat, e.actor, e.action] as Item);
  /** 같은 (박, 배우) 항목을 바꿔 넣기(없으면 더함) */
  const put = (items: Item[], ...xs: Item[]): Item[] => editItems(items, xs.map(([b, a]) => [b, a] as [number, string]), xs);
  const run = (levelId: string, items: Item[]) => simulate(getLevel(levelId), planOf(levelId, items));
  /** 패널(play.ts·Worker 와 같은 입력 — 그 박 실패 전부를 캐시를 비운 뒤 순서대로), budget = 패널 예산 덮어쓰기(기본 DIAG_PANEL_BUDGET 64) */
  const panel = (levelId: string, items: Item[], budget?: number) => {
    const level = getLevel(levelId);
    const plan = planOf(levelId, items);
    const full = simulate(level, plan);
    const f0 = full.outcome.failures[0]!;
    const ctx = { reports: full.reports.slice(0, f0.beat), struct: simulate(level, plan, { judge: false }), plan, issues: planIssues(level, plan) };
    clearBlameCache();
    const items2 = full.reports[f0.beat - 1]!.failures.map((f) => {
      const lines = diagnoseFailure(level, f, ctx, budget === undefined ? {} : { budget });
      return { f, lines, fix: lines.find((l) => l.kind === 'fix')! };
    });
    const all = items2.flatMap((x) => x.lines);
    return { f: f0, items: items2, lines: items2[0]!.lines, fix: items2[0]!.fix, all, seen: JSON.stringify(all.map((l) => `${l.kind}:${l.actorId ?? '-'}:${l.beat ?? '-'}:${l.text}`)) };
  };
  const ho = (r: ReturnType<typeof run>, beat: number, roleId: string) => r.reports[beat - 1]?.handovers.find((h) => h.roleId === roleId)?.ok ?? null;
  const okHandovers = (r: ReturnType<typeof run>) => r.reports.flatMap((rep, i) => rep.handovers.filter((h) => h.ok).map((h) => `${h.roleId}@${i + 1}`));
  const lostHandovers = (orig: ReturnType<typeof run>, fixed: ReturnType<typeof run>) =>
    okHandovers(orig).filter((k) => {
      const [role, b] = k.split('@');
      return ho(fixed, Number(b), role!) !== true;
    });
  const firstText = (r: ReturnType<typeof run>) => {
    const f = r.outcome.failures[0];
    return f ? `${f.beat}박 ${f.reason}${f.roleId ? ` ${f.roleId}` : ''}${f.actorId ? ` ${f.actorId}` : ''}` : '-';
  };
  const failsUpto = (r: ReturnType<typeof run>, upto: number) => r.reports.slice(0, upto).flatMap((rep) => rep.failures.map((f) => `${f.beat}:${f.reason}:${f.roleId ?? ''}:${f.actorId ?? ''}`));
  const act = (r: ReturnType<typeof run>, beat: number, actor: string, type?: string) => {
    const a = r.reports[beat - 1]?.actions.find((x) => x.actorId === actor && !x.auto && (!type || x.action.type === type));
    return a ? (a.ok ? 'ok' : a.reason) : '-';
  };
  const bows = (r: ReturnType<typeof run>) => [r.outcome.bowCount, r.outcome.earlyBows];

  // ── M1·M2: 승격 확인 몫(본 예산과 따로 세는 P)·승격 줄 '제자리' 꼬리 ──
  //  MM756(검토관 12단계 새 적대 (m)): 둘째 꼬리 못을 턱 바퀴에(19박 꼬리 교대 실패) → 둘째가 무대에 남아 35박 의심 + 35박 둘째 막차 놓침.
  //  첫 항목(의심)의 본 계산이 예산 64 를 거의 다 써 12단계엔 둘째 항목의 계산된 교대 처방을 올릴 안전 확인이 끊겨 첫 고칠 것이 일반 문구 '드러난 박에 …'(19박 막내).
  //  손 셈: 6박 꼬리 못 동력원을 꼬리 바퀴(2박 둘째 주기 2·위상 0, 8박 가동)로 → 19박(꼬리 필수 박)에 꼬리 회전팔이 목표 자세 → 19박 교대 → 둘째 34·35박 퇴장, 35박 의심 74.
  const MM756: Item[] = [
    [1, 'maknae', install('clamp', 1, 0)], [1, 'mat', install('wingArm', 0, 1)], [2, 'dul', tune('tailWheel', 2, 0)], [2, 'maknae', att('jawNail', 'jawWheel', 'clamp')],
    [3, 'maknae', tune('jawWheel', 4, 0)], [4, 'dul', install('tailArm', 0, 4)], [4, 'mat', att('wingCam', 'jawWheel', 'wingArm')], [5, 'maknae', start('jawWheel')],
    [5, 'mat', tune('wingWheel', 4, 2)], [6, 'dul', att('tailNail', 'jawWheel', 'tailArm')], [8, 'dul', start('tailWheel')], [8, 'maknae', HAND],
    [8, 'mat', start('wingWheel')], [9, 'mat', LATCH], [19, 'dul', HAND], [19, 'maknae', PASS], [20, 'maknae', OUT], [34, 'dul', PASS], [35, 'dul', OUT], [39, 'mat', HAND],
    [44, 'mat', PASS], [45, 'mat', OUT],
  ];
  it("D6 (13단계 M1) MM756: 35박 의심 + 둘째 막차 놓침 — 첫 고칠 것 [둘째, 6] '꼬리 19박(●) 교대 실패 — 6박 꼬리 못 연결 바퀴를 꼬리 바퀴로 바꾸기(지금 턱 바퀴) — 그러면 19박 꼬리 교대 성공(다시 계산해 확인)'(승격 확인 몫으로 올림 — 12단계 첫 고칠 것 '드러난 박에 …'[막내, 19] 은 그다음 고칠 것), 낭독 '고칠 것: …' — 따르면 19박 꼬리 교대·35박 실패 둘(의심·둘째 막차 놓침) 다 사라짐·교대 잃음 0·첫 실패 45박, M2 꼬리 없음", () => {
    const p = panel('main', MM756);
    expect(p.items.map((x) => `${x.f.beat}:${x.f.reason}:${x.f.actorId ?? ''}`)).toEqual(['35:SUSPICION:', '35:MISSED_BUS:dul']);
    const fixes = p.lines.filter((l) => l.kind === 'fix');
    expect([fixes[0]!.actorId, fixes[0]!.beat, fixes[0]!.text], p.seen).toEqual(['dul', 6, `꼬리 19박(●) 교대 실패 — 6박 꼬리 못 연결 바퀴를 꼬리 바퀴로 바꾸기(지금 턱 바퀴)${HO19}`]);
    expect([fixes[1]!.actorId, fixes[1]!.beat, fixes[1]!.text], p.seen).toEqual(['maknae', 19, '드러난 박에 그 배우를 날개가 올라가는 박(●)에 걷게 하거나, 서지 말고 수그려 걷기']);
    expect(diagReadyText(p.lines)).toBe(`고칠 것: ${fixes[0]!.text}`);
    expect(p.all.some((l) => /그대로 남음 — 그다음 고칠 것 참고/.test(l.text)), p.seen).toBe(false);
    const a = run('main', MM756);
    const b = run('main', put(MM756, [6, 'dul', att('tailNail', 'tailWheel', 'tailArm')]));
    expect([ho(a, 19, 'tail'), ho(b, 19, 'tail')]).toEqual([false, true]);
    expect(failsUpto(a, 35)).toEqual(['35:SUSPICION::', '35:MISSED_BUS::dul']);
    expect(failsUpto(b, 35), firstText(b)).toEqual([]);
    expect(lostHandovers(a, b)).toEqual([]);
    expect(firstText(b)).toBe('45박 MISSED_BUS mat');
  });

  //  Q107(10단계 검토관): 6박 둘째 꼬리 못을 머리 경첩에 연결(19박 꼬리 교대 실패·9박 맏이 래치 ACTUATOR_ALREADY_LINKED·경첩이 꼬리 박자로 계속 숙임) + 9박 막내 달려서 퇴장(노출) → 29박 의심.
  //  올린 처방(6박 작동기를 꼬리 회전팔로)은 19박 꼬리 교대를 고치지만 29박 의심은 남음(승격 확인 진행이 계산 — M2) · 경첩이 비어 9박 래치가 받아들여지고 인사 4·47 → 1·0(M4).
  const Q107: Item[] = [
    [1, 'maknae', install('clamp', 1, 0)], [1, 'mat', install('wingArm', 0, 1)], [2, 'dul', tune('tailWheel', 2, 0)], [2, 'maknae', att('jawNail', 'jawWheel', 'clamp')],
    [3, 'maknae', tune('jawWheel', 4, 0)], [4, 'dul', install('tailArm', 0, 4)], [4, 'mat', att('wingNail', 'wingWheel', 'wingArm')], [5, 'maknae', start('jawWheel')],
    [6, 'dul', att('tailNail', 'tailWheel', 'headHinge')], [8, 'dul', start('tailWheel')], [8, 'maknae', HAND], [8, 'mat', start('wingWheel')], [9, 'maknae', RUN_EXIT],
    [9, 'mat', LATCH], [19, 'dul', HAND], [26, 'dul', PASS], [27, 'dul', OUT], [39, 'mat', HAND], [42, 'mat', PASS], [43, 'mat', OUT],
  ];
  it("D6 (13단계 M1·M2·M4) Q107: 29박 의심 — 첫 고칠 것 [둘째, 6] '꼬리 19박(●) 교대 실패 — 6박 꼬리 못 연결 작동기를 꼬리 회전팔로 바꾸기(지금 머리 경첩) — … (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐) (그러면 인사 1회·이른 인사 0회가 됨 — 계산해 봄) (이것만 고치면 29박 의심 한도 도달은 그대로 남음 — 그다음 고칠 것 참고)'(M2 꼬리는 그 줄에만) — 따르면 19박 꼬리 교대·29박 앞 실패 없음·29박 실패는 의심 하나(밝힌 대로)·9박 래치 받아들여짐·인사 4·47 → 1·0(밝힌 대로)", () => {
    const p = panel('main', Q107);
    expect(p.items.map((x) => `${x.f.beat}:${x.f.reason}`)).toEqual(['29:SUSPICION']);
    expect([p.fix.actorId, p.fix.beat], p.seen).toEqual(['dul', 6]);
    expect(p.fix.text, p.seen).toBe(
      `꼬리 19박(●) 교대 실패 — 6박 꼬리 못 연결 작동기를 꼬리 회전팔로 바꾸기(지금 머리 경첩)${HO19} (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐)${BOW(1, 0)}${STAYS(29, '의심 한도 도달은')}`,
    );
    expect(p.all.filter((l) => /그대로 남음 — 그다음 고칠 것 참고/.test(l.text)), p.seen).toEqual([p.fix]);
    const a = run('main', Q107);
    const b = run('main', put(Q107, [6, 'dul', att('tailNail', 'tailWheel', 'tailArm')]));
    expect([ho(a, 19, 'tail'), ho(b, 19, 'tail')]).toEqual([false, true]);
    expect(failsUpto(b, 29), 'M2 — 29박 의심은 그대로 남음').toEqual(['29:SUSPICION::']);
    expect([act(a, 9, 'mat', 'attach'), act(b, 9, 'mat', 'attach')]).toEqual(['ACTUATOR_ALREADY_LINKED', 'ok']);
    expect([bows(a), bows(b)], 'M4 — 인사 수').toEqual([[4, 47], [1, 0]]);
    expect(lostHandovers(a, b)).toEqual([]);
  });

  // ── M7: 첫 항목의 계산 처방이 '이것만으로는 … 내려가지 않음 — 계산해 봄'(반증)뿐이면 승격을 막지 않음 — 패널 박 실패가 남지 않는다고 확인된 처방을 올림 ──
  //  MM4945: 2박 둘째 꼬리 바퀴 주기 8(허용 2·4 — BAD_PERIOD 로 거부) → 꼬리 바퀴가 기본값으로 돌아 19박 꼬리 교대 실패 → 35박 의심 + 둘째 막차 놓침.
  const MM4945: Item[] = [
    [1, 'maknae', install('clamp', 1, 0)], [1, 'mat', install('wingArm', 0, 1)], [2, 'dul', tune('tailWheel', 8, 0)], [2, 'maknae', att('jawNail', 'wingWheel', 'wingArm')],
    [3, 'maknae', tune('jawWheel', 4, 0)], [4, 'dul', install('tailArm', 0, 4)], [4, 'mat', att('wingNail', 'jawWheel', 'clamp')], [5, 'maknae', start('jawWheel')],
    [5, 'mat', tune('wingWheel', 4, 2)], [6, 'dul', att('tailNail', 'tailWheel', 'tailArm')], [8, 'dul', start('tailWheel')], [8, 'maknae', HAND],
    [8, 'mat', start('wingWheel')], [9, 'mat', LATCH], [10, 'maknae', PASS], [11, 'maknae', OUT], [19, 'dul', HAND], [26, 'dul', PASS], [27, 'dul', OUT], [39, 'mat', HAND],
    [42, 'mat', PASS], [43, 'mat', OUT],
  ];
  it("D6 (13단계 M7) MM4945: 35박 의심 + 둘째 막차 놓침 — 첫 고칠 것 [둘째, 2] '꼬리 19박(●) 교대 실패 — 2박 조정을 주기 2·위상 0으로 바꾸기(지금 주기 8·위상 0 — 거부됨: 허용 주기: 2·4) — …', 첫 항목의 반증된 처방 [막내, 3] '…(이것만으로는 35박 의심이 한도 밑으로 내려가지 않음 — 계산해 봄)'은 그다음 — 따르면 35박 실패 둘 다 사라짐(첫 실패 45박), 반증된 처방만 따르면 35박 의심이 그대로(단서가 참)", () => {
    const p = panel('main', MM4945);
    const fixes = p.lines.filter((l) => l.kind === 'fix');
    expect([fixes[0]!.actorId, fixes[0]!.beat, fixes[0]!.text], p.seen).toEqual(['dul', 2, `꼬리 19박(●) 교대 실패 — 2박 조정을 주기 2·위상 0으로 바꾸기(지금 주기 8·위상 0 — 거부됨: 허용 주기: 2·4)${HO19}`]);
    expect([fixes[1]!.actorId, fixes[1]!.beat], p.seen).toEqual(['maknae', 3]);
    expect(fixes[1]!.text.endsWith('(이것만으로는 35박 의심이 한도 밑으로 내려가지 않음 — 계산해 봄)'), p.seen).toBe(true);
    const a = run('main', MM4945);
    const b = run('main', put(MM4945, [2, 'dul', tune('tailWheel', 2, 0)]));
    expect([act(a, 2, 'dul', 'tune'), act(b, 2, 'dul', 'tune')]).toEqual(['BAD_PERIOD', 'ok']);
    expect(ho(b, 19, 'tail')).toBe(true);
    expect(failsUpto(a, 35)).toEqual(['35:SUSPICION::', '35:MISSED_BUS::dul']);
    expect(failsUpto(b, 35), firstText(b)).toEqual([]);
    expect(firstText(b)).toBe('45박 MISSED_BUS mat');
    // 반증된 처방(3박 조정 4·1)만 따르면 35박 의심 한도 실패가 그대로(35박 이하에서 의심 한도 도달)
    const refuted = run('main', put(MM4945, [3, 'maknae', tune('jawWheel', 4, 1)]));
    expect(failsUpto(refuted, 35).some((x) => x.includes(':SUSPICION:')), firstText(refuted)).toBe(true);
  });

  //  R145: 해법 B + 8박 둘째 꼬리 부채 1레일·5열로 + 14박 3레일·4열로(같은 열·이웃 열이 아님 — BAD_SHIFT 로 거부, 부채가 1레일·5열에 남아 15박 꼬리 교대 실패) + 16박 맏이 턱 4·2
  const R145: Item[] = editItems(MAIN_B_ITEMS, [], [[8, 'dul', shift('tailFan', 0, 4)], [14, 'dul', shift('tailFan', 2, 3)], [16, 'mat', tune('jawWheel', 4, 2)]]);
  it("D6 (13단계 M7) R145: 31박 의심 — 첫 고칠 것 [둘째, 14] '꼬리 15박(●) 교대 실패 — 14박 꼬리 부채 옮길 칸을 3레일·5열로 바꾸기(지금 3레일·4열 — 거부됨: …) — 그러면 15박 꼬리 교대 성공(다시 계산해 확인)', 반증된 걸쇠 유지 처방 [맏이, 16] 은 그다음 — 따르면 31박 의심 해소(첫 실패 36박)·교대 잃음 0, 16박 조정만 빼면 31박 의심 그대로(단서가 참)", () => {
    const p = panel('main', R145);
    const fixes = p.lines.filter((l) => l.kind === 'fix');
    expect([fixes[0]!.actorId, fixes[0]!.beat, fixes[0]!.text], p.seen).toEqual([
      'dul',
      14,
      '꼬리 15박(●) 교대 실패 — 14박 꼬리 부채 옮길 칸을 3레일·5열로 바꾸기(지금 3레일·4열 — 거부됨: 같은 열의 다른 레일이나 같은 레일의 이웃 열로만 옮길 수 있음) — 그러면 15박 꼬리 교대 성공(다시 계산해 확인)',
    ]);
    expect([fixes[1]!.actorId, fixes[1]!.beat], p.seen).toEqual(['mat', 16]);
    expect(fixes[1]!.text.endsWith('(이것만으로는 31박 의심이 한도 밑으로 내려가지 않음 — 계산해 봄)'), p.seen).toBe(true);
    const a = run('main', R145);
    const b = run('main', put(R145, [14, 'dul', shift('tailFan', 2, 4)]));
    expect([act(a, 14, 'dul', 'shift'), act(b, 14, 'dul', 'shift')]).toEqual(['BAD_SHIFT', 'ok']);
    expect([ho(a, 15, 'tail'), ho(b, 15, 'tail')]).toEqual([false, true]);
    expect(failsUpto(b, 31), firstText(b)).toEqual([]);
    expect(firstText(b)).toBe('36박 POST_EXIT_CUE jaw');
    expect(lostHandovers(a, b)).toEqual([]);
    const refuted = run('main', editItems(R145, [[16, 'mat']]));
    expect(failsUpto(refuted, 31).some((x) => x.includes(':SUSPICION:')), firstText(refuted)).toBe(true);
  });

  // ── M4: 계산 처방이 편집 자신의 효과로 인사 부위(머리) 움직임을 바꾸면 계산한 인사 수를 밝힘(O-59) ──
  //  Y117 = 인사 래치 미설치 해법 − 2박 막내·둘째 + 2박 둘째 꼬리 바퀴 4·1 + 2박 막내 못을 날개 바퀴·머리 경첩에 + 9박 맏이 날개 캠을 턱 바퀴·빨래집게에.
  //  손 셈: 날개 바퀴(5박 맏이 4·2, 8박 가동 → 9박부터)로 못(핀 [0])이 경첩을 c = (n + 2) mod 4 = 0 인 박(10·14·…)마다 숙였다 듦 → 103 앞 시작 24회(이른 인사)·106박 1회.
  //  첫 고칠 것(2박 연결을 턱 바퀴·빨래집게로)은 경첩 신호를 없앰 → 인사 0·이른 0.
  const Y117: Item[] = editItems(SOL('main-no-latch'), [[2, 'maknae'], [2, 'dul']], [
    [2, 'dul', tune('tailWheel', 4, 1)],
    [2, 'maknae', att('jawNail', 'wingWheel', 'headHinge')],
    [9, 'mat', att('wingCam', 'jawWheel', 'clamp')],
  ]);
  //  YY65 = 마감 박 정각 해법 − 2박 막내·둘째·9박 맏이 + 2박 둘째 꼬리 바퀴 2·1 + 2박 막내 하품 캠을 날개 바퀴·머리 경첩에 + 9박 맏이 날개 캠을 날개 바퀴·빨래집게에(원래 인사 2·이른 24)
  const YY65: Item[] = editItems(SOL('main-deadline-exact'), [[2, 'maknae'], [2, 'dul'], [9, 'mat']], [
    [2, 'dul', tune('tailWheel', 2, 1)],
    [2, 'maknae', att('jawCam', 'wingWheel', 'headHinge')],
    [9, 'mat', att('wingCam', 'wingWheel', 'clamp')],
  ]);
  for (const c of [
    { id: 'Y117', items: Y117, tool: '못', fixTool: 'jawNail', from: [1, 24] },
    { id: 'YY65', items: YY65, tool: '하품 캠', fixTool: 'jawCam', from: [2, 24] },
  ]) {
    it(`D6 (13단계 M4) ${c.id}: 20박 막내 막차 놓침 — 첫 고칠 것 [막내, 2] '…2박 ${c.tool} 연결 작동기를 빨래집게로·바퀴를 턱 바퀴로 바꾸기(지금 머리 경첩·날개 바퀴) — 그러면 8박 턱 교대 성공(다시 계산해 확인) (그러면 9박 맏이 날개 캠 연결이 거부됨) (그러면 인사 0회·이른 인사 0회가 됨 — 계산해 봄)'(인사 꼬리는 그 줄에만) — 따르면 8박 턱 교대·9박 날개 캠 연결 거부(밝힌 대로)·인사 ${c.from.join('·')} → 0·0(밝힌 대로)·20박까지 실패 0`, () => {
      const p = panel('main', c.items);
      expect(`${p.f.beat}박 ${p.f.reason} ${p.f.actorId}`).toBe('20박 MISSED_BUS maknae');
      expect([p.fix.actorId, p.fix.beat], p.seen).toEqual(['maknae', 2]);
      expect(p.fix.text, p.seen).toBe(
        `${HO('막내', '턱')}2박 ${c.tool} 연결 작동기를 빨래집게로·바퀴를 턱 바퀴로 바꾸기(지금 머리 경첩·날개 바퀴) — 그러면 8박 턱 교대 성공(다시 계산해 확인) (그러면 9박 맏이 날개 캠 연결이 거부됨)${BOW(0, 0)}`,
      );
      expect(p.all.filter((l) => BOW_TAIL.test(l.text)), p.seen).toEqual([p.fix]);
      const a = run('main', c.items);
      const b = run('main', put(c.items, [2, 'maknae', att(c.fixTool, 'jawWheel', 'clamp')]));
      expect([ho(a, 8, 'jaw'), ho(b, 8, 'jaw')]).toEqual([false, true]);
      expect(act(b, 9, 'mat', 'attach')).toBe('ACTUATOR_ALREADY_LINKED');
      expect([bows(a), bows(b)], 'M4 — 인사 수(창 안·이른)').toEqual([c.from, [0, 0]]);
      expect(failsUpto(b, 20), firstText(b)).toEqual([]);
    });
  }

  // ── M5: 인사 래치 '이미 신호' 지목(J5 latchBlockerFix)은 표지 없는 '…빼거나 다른 작동기로'를 내지 않음 — 계산한 사실대로 ──
  //  R177 = 해법 B + 6박 막내 못을 날개 바퀴·머리 경첩에(9박 맏이 인사 래치 ACTUATOR_ALREADY_LINKED). M5 = R177 + 8박 둘째 꼬리 못을 턱 바퀴·머리 경첩에(원래 6박 연결 때문에 거부).
  //  손 셈: 6박 연결을 빼면 8박 둘째 연결이 경첩에 먼저 걸려 9박 래치가 여전히 ACTUATOR_ALREADY_LINKED — '빼면 받아들여짐'은 거짓이므로 처방이 아니라 계산한 사실.
  const R177: Item[] = put(MAIN_B_ITEMS, [6, 'maknae', att('jawNail', 'wingWheel', 'headHinge')]);
  const M5: Item[] = put(R177, [8, 'dul', att('tailNail', 'jawWheel', 'headHinge')]);
  // 14단계 N2·N6(바뀐 기대): 첫 고칠 것 = 인사 래치 묶음 [막내, 6](두 연결을 함께 빼기 — 엔진 blameLatchPair, J5 잣대로 확인) + 함께 고칠 것 [둘째, 8], 13단계 줄은 그다음 고칠 것으로 남고
  //  끝에 N6 꼬리 '(빼면 8박 둘째의 꼬리 못 연결이 새로 받아들여져 머리 경첩을 다시 막음)'(같은 진행이 계산한 사실). 둘 다 빼면 9박 래치 ok·끝까지 성공(인사 1·이른 0)
  it("D6 (13단계 M5 · 14단계 N2·N6) 해법 B + 6박 막내 못 → 머리 경첩 + 8박 둘째 꼬리 못 → 머리 경첩: 110박 인사 실패 — 첫 고칠 것 [막내, 6] '9박 인사 래치 연결 거부 — 두 곳을 함께 고치기: 6박 못 연결을 빼기 · 8박 꼬리 못 연결을 빼기 — …' + [둘째, 8] 함께 고칠 것, 그다음 [막내, 6] '…그 연결을 빼도 9박 인사 래치 연결이 거부됨(계산해 봄) (빼면 8박 둘째의 꼬리 못 연결이 새로 받아들여져 머리 경첩을 다시 막음)'(표지 없는 '…다른 작동기로' 없음) — 빼면 8박 둘째 연결이 받아들여지고 9박 래치는 여전히 거부, 둘 다 빼면 성공 / R177 예산 2 는 15단계 V2 단서 '…그 연결을 빼면 9박 인사 래치 연결이 받아들여지는지는 다시 계산 한도를 넘어 확인하지 못함', 기본 예산은 V2 '…그 연결을 빼기(그러면 …)'", () => {
    const p = panel('main', M5);
    expect(`${p.f.beat}박 ${p.f.reason}`).toBe('110박 BOW');
    const fixes = p.lines.filter((l) => l.kind === 'fix').map((l) => [l.actorId, l.beat, l.text]);
    expect(fixes, p.seen).toEqual([
      ['maknae', 6, '9박 인사 래치 연결 거부 — 두 곳을 함께 고치기: 6박 못 연결을 빼기 · 8박 꼬리 못 연결을 빼기 — 그러면 9박 인사 래치 연결이 받아들여짐(다시 계산해 확인)'],
      ['dul', 8, '함께 고칠 것(6박 못 연결 빼기와 함께) — 둘째: 8박 꼬리 못 연결을 빼기'],
      ['maknae', 6, '6박 막내의 못 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 연결할 수 없음 — 그 연결을 빼도 9박 인사 래치 연결이 거부됨(계산해 봄) (빼면 8박 둘째의 꼬리 못 연결이 새로 받아들여져 머리 경첩을 다시 막음)'],
    ]);
    const both = run('main', editItems(M5, [[6, 'maknae'], [8, 'dul']]));
    expect([act(both, 9, 'mat', 'attach'), both.outcome.success, ...bows(both)], firstText(both)).toEqual(['ok', true, 1, 0]);
    expect(act(run('main', editItems(M5, [[8, 'dul']])), 9, 'mat', 'attach')).toBe('ACTUATOR_ALREADY_LINKED');
    expect(p.all.some((l) => /다른 작동기로$/.test(l.text) || BOW_TAIL.test(l.text)), p.seen).toBe(false);
    const a = run('main', M5);
    const b = run('main', editItems(M5, [[6, 'maknae']]));
    expect([act(a, 8, 'dul', 'attach'), act(b, 8, 'dul', 'attach')]).toEqual(['ACTUATOR_ALREADY_LINKED', 'ok']);
    expect([act(a, 9, 'mat', 'attach'), act(b, 9, 'mat', 'attach')]).toEqual(['ACTUATOR_ALREADY_LINKED', 'ACTUATOR_ALREADY_LINKED']);
    // 예산 단서(실제 레벨 기본 예산에선 도달 불가 — 작은 예산을 걸어서만)·기본 예산(R177 = 빼면 래치가 실제로 받아들여짐)
    // 15단계 V2(바뀐 기대 — O-81): 계산하지 않은 '다른 작동기로'를 빼고, 예산 부족은 명령 없는 단서 '…그 연결을 빼면 9박 … 받아들여지는지는 다시 계산 한도를 넘어 확인하지 못함',
    //   기본 예산은 계산한 편집만 '…그 연결을 빼기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)'
    const cut = panel('main', R177, 2);
    expect(cut.fix.text, cut.seen).toBe('6박 막내의 못 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 연결할 수 없음 — 그 연결을 빼면 9박 인사 래치 연결이 받아들여지는지는 다시 계산 한도를 넘어 확인하지 못함');
    const full = panel('main', R177);
    expect(full.fix.text, full.seen).toBe('6박 막내의 못 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 연결할 수 없음 — 그 연결을 빼기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)');
    expect([...cut.all, ...full.all].some((l) => /다른 작동기로/.test(l.text))).toBe(false);
    expect(act(run('main', editItems(R177, [[6, 'maknae']])), 9, 'mat', 'attach')).toBe('ok');
  });

  // ── M6: 말뭉치에 한 번도 나오지 않은 꼴을 일부러 만든 계획 ──
  //  X89 = 해법 A + 28박 맏이 날개 부채 1레일·3열 설치 + 32박 그 부채를 3레일·3열로 옮기기(46박 날개 퇴장 뒤 큐). 33·36·37박은 날개 빈 박이라 작업 가능, 같은 열 다른 레일로 옮기기(R-5.6).
  const X89: Item[] = editItems(MAIN_A_ITEMS, [], [[28, 'mat', install('wingFan', 0, 2)], [32, 'mat', shift('wingFan', 2, 2)]]);
  const DEP3: Item[] = editItems(X89, [], [[33, 'mat', shift('wingFan', 1, 2)], [36, 'mat', shift('wingFan', 2, 2)]]);
  const DEP4: Item[] = editItems(DEP3, [], [[37, 'mat', shift('wingFan', 1, 2)]]);
  for (const c of [
    { id: 'DEP3', items: DEP3, more: '외 1개', beats: [32, 33, 36] },
    { id: 'DEP4', items: DEP4, more: '외 2개 이상', beats: [32, 33, 36, 37] },
  ]) {
    it(`D6 (13단계 M6) ${c.id}: 46박 날개 퇴장 뒤 큐 — 첫 고칠 것 [맏이, 28] '…28박 날개 부채 설치를 빼거나 … (그러면 32박 맏이 날개 부채 옮기기·33박 맏이 날개 부채 옮기기 ${c.more}도 대상이 없어 거부됨)' — 따르면 ${c.beats.join('·')}박 옮기기가 모두 NO_SUCH_ACTUATOR(밝힌 대로)·끝까지 성공`, () => {
      const p = panel('main', c.items);
      expect(`${p.f.beat}박 ${p.f.reason} ${p.f.roleId}`).toBe('46박 POST_EXIT_CUE wing');
      expect([p.fix.actorId, p.fix.beat, p.fix.text], p.seen).toEqual([
        'mat',
        28,
        `${INTRUDER('날개')}28박 날개 부채 설치를 빼거나 날개 창에 그림자가 닿지 않는 칸에 두기 (그러면 32박 맏이 날개 부채 옮기기·33박 맏이 날개 부채 옮기기 ${c.more}도 대상이 없어 거부됨)`,
      ]);
      const a = run('main', c.items);
      const b = run('main', editItems(c.items, [[28, 'mat']]));
      expect(c.beats.map((n) => act(a, n, 'mat', 'shift'))).toEqual(c.beats.map(() => 'ok'));
      expect(c.beats.map((n) => act(b, n, 'mat', 'shift'))).toEqual(c.beats.map(() => 'NO_SUCH_ACTUATOR'));
      expect(b.outcome.success, firstText(b)).toBe(true);
    });
  }

  //  L2: 해법 A − 2·3·5박 막내 + 2박 막내 못을 날개 바퀴·빨래집게에 — 8박에 날개 바퀴가 아직 멈춰 턱 교대 실패. 멈춘 바퀴 처방의 retune(5박 맏이 조정 4·0 + 7박 막내 날개 가동)은
  //  39박 날개 교대의 길(맏이가 처음 맞춘 날개 바퀴)을 건드려 버려지고 단서로만. BLOCKED 는 1박 날개 회전팔을 2레일·2열에 두어 39박 날개 교대가 원래도 실패(origOk false).
  const L2_LOST: Item[] = editItems(MAIN_A_ITEMS, [[2, 'maknae'], [3, 'maknae'], [5, 'maknae']], [[2, 'maknae', att('jawNail', 'wingWheel', 'clamp')]]);
  const L2_BLOCKED: Item[] = put(L2_LOST, [1, 'mat', install('wingArm', 1, 1)]);
  const RETUNE = (items: Item[]) => put(items, [5, 'mat', tune('wingWheel', 4, 0)], [7, 'maknae', start('wingWheel')]);
  for (const c of [
    { id: 'L2_BLOCKED', items: L2_BLOCKED, tail: '39박 날개 교대를 고칠 길이 막힘(계산해 봄)', orig39: false },
    { id: 'L2_LOST', items: L2_LOST, tail: '39박 날개 교대를 잃음(계산해 봄)', orig39: true },
  ]) {
    it(`D6 (13단계 M6) ${c.id}: 20박 막내 막차 놓침 — 첫 고칠 것 [막내, 7] 단서 '…5박 조정을 주기 4·위상 0으로 바꾸고 7박에 막내가 날개 바퀴 ‘가동’하면 8박 교대는 되지만 ${c.tail}: …' — 그 편집은 8박 턱 교대 성공·39박 날개 교대 실패(원래 ${c.orig39 ? '성공 → 잃음' : '실패 → 고칠 길이 막힘'})`, () => {
      const p = panel('main', c.items);
      expect(`${p.f.beat}박 ${p.f.reason} ${p.f.actorId}`).toBe('20박 MISSED_BUS maknae');
      expect([p.fix.actorId, p.fix.beat, p.fix.text], p.seen).toEqual([
        'maknae',
        7,
        `${HO('막내', '턱')}빨래집게(2레일·1열)의 바퀴가 멈춰 있음 — 그러나 교대 전 어느 빈 박에 가동해도(다음 박부터 효력) 8박 교대가 성립하지 않음(계산해 봄) — 5박 조정을 주기 4·위상 0으로 바꾸고 7박에 막내가 날개 바퀴 ‘가동’하면 8박 교대는 되지만 ${c.tail}: 바퀴 주기·위상(조정)과 장치 자리·연결을 함께 확인`,
      ]);
      const a = run('main', c.items);
      const r = run('main', RETUNE(c.items));
      expect([ho(a, 8, 'jaw'), ho(a, 39, 'wing')]).toEqual([false, c.orig39]);
      expect([ho(r, 8, 'jaw'), ho(r, 39, 'wing')]).toEqual([true, false]);
    });
  }

  //  FRESH = X89 + 29박 맏이 큰 우산을 1레일·3열에(원래 28박 날개 부채가 그 칸에 있어 CELL_HAS_DEVICE). 28박 설치 빼기는 29박 큰 우산을 새로 받아들여(목표 42 이하·길 밖 — L1 a) 강등,
  //  지목 = 32박 옮길 칸을 1레일·4열로 — 그 그림자가 꼬리 창을 가려 잠금 뒤 첫 꼬리 필수 박 45박 POST_EXIT_CUE(꼬리 — 날개 자신의 실패가 아닌 freshFailure), 날개는 42·46박 통과.
  const FRESH: Item[] = editItems(X89, [], [[29, 'mat', install('umbrella', 0, 2)]]);
  it("D6 (13단계 M6) FRESH: 46박 날개 퇴장 뒤 큐 — 첫 고칠 것 [맏이, 32] '…32박 날개 부채 옮길 칸을 1레일·4열로 바꾸기(지금 3레일·3열) (이것만 고치면 45박 퇴장 뒤 부위 큐 실패(꼬리)로 다시 멈춤 — 고친 뒤 다시 진행해 확인)'(잔여 예고 freshFailure) — 따르면 예고대로 첫 실패 45박 꼬리·46박까지 실패는 그것 하나(날개 42·46박 통과)", () => {
    const p = panel('main', FRESH);
    expect(`${p.f.beat}박 ${p.f.reason} ${p.f.roleId}`).toBe('46박 POST_EXIT_CUE wing');
    expect([p.fix.actorId, p.fix.beat, p.fix.text], p.seen).toEqual([
      'mat',
      32,
      `${INTRUDER('날개')}32박 날개 부채 옮길 칸을 1레일·4열로 바꾸기(지금 3레일·3열) (이것만 고치면 45박 퇴장 뒤 부위 큐 실패(꼬리)로 다시 멈춤 — 고친 뒤 다시 진행해 확인)`,
    ]);
    expect(act(run('main', FRESH), 29, 'mat', 'install')).toBe('CELL_HAS_DEVICE');
    const b = run('main', put(FRESH, [32, 'mat', shift('wingFan', 0, 3)]));
    expect(firstText(b)).toBe('45박 POST_EXIT_CUE tail');
    expect(failsUpto(b, 46)).toEqual(['45:POST_EXIT_CUE:tail:']);
    expect([42, 46].map((n) => b.reports[n - 1]!.cueChecks.filter((q) => q.roleId === 'wing').every((q) => q.ok))).toEqual([true, true]);
  });

  //  K5 인사 래치 자리 뺏김: 래치 연결 예약이 없고(9박 맏이 래치 뺌) 머리 경첩에 다른 연결이 신호를 건 계획.
  //  REJECT = 해법 A − 9박 맏이 + 7박 막내 하품 캠을 날개 바퀴·머리 경첩에 → 그 (7박, 막내) 항목을 래치로 바꾸면 막내 작업대에 인사 래치가 없어 NO_TOOL(R-5.5).
  //  LOST = 해법 B − 9박 맏이·6·15박 둘째 + 9박 맏이 쌍못 → 머리 경첩 + 12박 맏이 쌍못 → 꼬리 부채(원래 NO_TOOL) + 14박 둘째 꼬리 캠 → 꼬리 부채 + 17박 둘째 교대 →
  //    9박을 래치로 바꾸면 래치는 받아들여지지만 쌍못이 작업대에 남아 12박 연결이 새로 받아들여지고 14박 꼬리 캠이 ACTUATOR_ALREADY_LINKED → 17박 꼬리 교대 실패(원래 성공).
  const K5_REJECT: Item[] = put(editItems(MAIN_A_ITEMS, [[9, 'mat']]), [7, 'maknae', att('jawCam', 'wingWheel', 'headHinge')]);
  const K5_LOST: Item[] = put(
    editItems(MAIN_B_ITEMS, [[9, 'mat'], [6, 'dul'], [15, 'dul']]),
    [9, 'mat', att('wingNail', 'wingWheel', 'headHinge')],
    [12, 'mat', att('wingNail', 'wingWheel', 'tailFan')],
    [14, 'dul', att('tailCam', 'tailWheel', 'tailFan')],
    [17, 'dul', HAND],
  );
  it("D6 (13단계 M6) K5: 110박 인사 실패 — REJECT 고칠 것 [막내, 7] '…그 연결을 래치로 바꿔도 7박 인사 래치 연결이 거부됨(계산해 봄)'(바꾸면 NO_TOOL) / LOST 고칠 것 [맏이, 9] '…그 연결을 래치로 바꾸면 9박 인사 래치 연결은 받아들여지지만 17박 꼬리 교대를 잃음(계산해 봄)'(바꾸면 래치·12박 쌍못 받아들여짐·14박 꼬리 캠 거부·17박 꼬리 교대 실패) — 인사 목표 처방엔 인사 꼬리 없음", () => {
    const r = panel('main', K5_REJECT);
    expect(`${r.f.beat}박 ${r.f.reason}`).toBe('110박 BOW');
    expect([r.fix.actorId, r.fix.beat, r.fix.text], r.seen).toEqual(['maknae', 7, '7박 막내의 하품 캠 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 걸 수 없음 — 그 연결을 래치로 바꿔도 7박 인사 래치 연결이 거부됨(계산해 봄)']);
    expect(r.all.some((l) => BOW_TAIL.test(l.text)), r.seen).toBe(false);
    expect(act(run('main', put(K5_REJECT, [7, 'maknae', LATCH])), 7, 'maknae', 'attach')).toBe('NO_TOOL');
    const l = panel('main', K5_LOST);
    expect(`${l.f.beat}박 ${l.f.reason}`).toBe('110박 BOW');
    expect([l.fix.actorId, l.fix.beat, l.fix.text], l.seen).toEqual(['mat', 9, '9박 맏이의 쌍못 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 걸 수 없음 — 그 연결을 래치로 바꾸면 9박 인사 래치 연결은 받아들여지지만 17박 꼬리 교대를 잃음(계산해 봄)']);
    expect(l.all.some((x) => BOW_TAIL.test(x.text)), l.seen).toBe(false);
    const a = run('main', K5_LOST);
    const b = run('main', put(K5_LOST, [9, 'mat', LATCH]));
    expect([act(a, 12, 'mat', 'attach'), act(b, 9, 'mat', 'attach'), act(b, 12, 'mat', 'attach'), act(b, 14, 'dul', 'attach')]).toEqual(['NO_TOOL', 'ok', 'ok', 'ACTUATOR_ALREADY_LINKED']);
    expect([ho(a, 17, 'tail'), ho(b, 17, 'tail')]).toEqual([true, false]);
  });
});

describe('D6 (14단계 N1·N2·N6) 처방 [배우, 박]과 그 줄이 밝힌 사실이 따르면 그대로 일어나는가 — 계획을 테스트 안에 다시 적고 처음부터 돌린 simulate(검토관 13단계 새 적대 (b)·(w)·처방 따라하기 연쇄 단계·손으로 만든 꼴)', () => {
  const tune = (wheel: 'tailWheel' | 'wingWheel' | 'jawWheel', period: number, phase: number): Action => ({ type: 'tune', wheel, period, phase });
  const att = (tool: string, source: string, actuator: string): Action => ({ type: 'attach', tool, source, actuator }) as Action;
  const install = (tool: string, r: number, c: number): Action => ({ type: 'install', tool, cell: { r, c } }) as Action;
  const shift = (actuator: string, r: number, c: number): Action => ({ type: 'shift', actuator, cell: { r, c } }) as Action;
  const PASS: Action = { type: 'move', path: [{ r: 1, c: 2 }], gait: 'walk' };
  const OUT: Action = { type: 'move', path: [{ exit: 'trap' }], gait: 'walk' };
  const LATCH: Action = att('bowLatch', 'curtainCue', 'headHinge');
  const SOL = (id: string): Item[] => SOLUTIONS.find((s) => s.id === id)!.plan.entries.map((e) => [e.beat, e.actor, e.action] as Item);
  /** 같은 (박, 배우) 항목을 바꿔 넣기(없으면 더함) */
  const put = (items: Item[], ...xs: Item[]): Item[] => editItems(items, xs.map(([b, a]) => [b, a] as [number, string]), xs);
  const run = (items: Item[]) => simulate(getLevel('main'), planOf('main', items));
  /** 패널(play.ts·Worker 와 같은 입력 — 그 박 실패 전부를 캐시를 비운 뒤 순서대로, 기본 예산·몫) */
  const panel = (items: Item[]) => {
    const level = getLevel('main');
    const plan = planOf('main', items);
    const full = simulate(level, plan);
    const f0 = full.outcome.failures[0]!;
    const ctx = { reports: full.reports.slice(0, f0.beat), struct: simulate(level, plan, { judge: false }), plan, issues: planIssues(level, plan) };
    clearBlameCache();
    const its = full.reports[f0.beat - 1]!.failures.map((f) => diagnoseFailure(level, f, ctx));
    const lines = its[0]!;
    return { f: f0, lines, fixes: lines.filter((l) => l.kind === 'fix'), all: its.flat(), seen: JSON.stringify(its.flat().map((l) => `${l.kind}:${l.actorId ?? '-'}:${l.beat ?? '-'}:${l.text}`)) };
  };
  const ho = (r: ReturnType<typeof run>, beat: number, roleId: string) => r.reports[beat - 1]?.handovers.find((h) => h.roleId === roleId)?.ok ?? null;
  const okHandovers = (r: ReturnType<typeof run>) => r.reports.flatMap((rep, i) => rep.handovers.filter((h) => h.ok).map((h) => `${h.roleId}@${i + 1}`));
  const lostHandovers = (orig: ReturnType<typeof run>, fixed: ReturnType<typeof run>) =>
    okHandovers(orig).filter((k) => {
      const [role, b] = k.split('@');
      return ho(fixed, Number(b), role!) !== true;
    });
  const firstText = (r: ReturnType<typeof run>) => {
    const f = r.outcome.failures[0];
    return f ? `${f.beat}박 ${f.reason}${f.roleId ? ` ${f.roleId}` : ''}${f.actorId ? ` ${f.actorId}` : ''}` : '-';
  };
  const act = (r: ReturnType<typeof run>, beat: number, actor: string, type = 'attach') => {
    const a = r.reports[beat - 1]?.actions.find((x) => x.actorId === actor && !x.auto && x.action.type === type);
    return a ? (a.ok ? 'ok' : a.reason) : '-';
  };
  const bows = (r: ReturnType<typeof run>) => [r.outcome.bowCount, r.outcome.earlyBows];
  const CAUSE9 = '9박 인사 래치 연결이 거부됨 — 그 작동기에는 이미 신호가 연결돼 있음';
  const REJ = ' — 거부됨: 그 작동기에는 이미 신호가 연결돼 있음';
  const OK9 = ' — 그러면 9박 인사 래치 연결이 받아들여짐(다시 계산해 확인)';

  // ── N1 (a): 인사 래치 연결 자신의 값(동력원·작동기)이 인사 규칙과 맞지 않으면 래치 값 바꾸기를 구조 진행으로 확인한 처방 ──
  //  규칙: 래치는 커튼콜 큐(105박)에 한 번 발화(R-6.3 — 바퀴에 걸면 카운터 0 박에 발화해 커튼콜 박이 아님), 인사 장치 = 두 박 인사(bow2)·머리 창에 그림자가 닿는 작동기(R-8.1 — 머리 경첩).
  //  Y187(처방 따라하기 850 A 단계) = 해법 A + 9박 래치를 턱 바퀴·빨래집게에: 빨래집게에는 2박 막내 못이 먼저 신호 → ACTUATOR_ALREADY_LINKED(R-5.5) → 110박 BOW.
  //  YY68(검토관 11단계 C) = 해법 A + 2박 하품 캠 → 턱 바퀴·빨래집게 + 9박 래치 → 날개 바퀴·빨래집게. BB10(검토관 13단계 (b)) = 해법 A + 2박 하품 캠 + 9박 래치 → 커튼콜 큐·빨래집게
  //  + 막내 퇴장 10·11 → 12·13박. 13단계는 앞선 2박 연결을 짚어 '…그 연결을 다른 작동기로 옮기기'(계산하지 않은 명령) — 어느 작동기로 옮겨도 8박 턱 교대를 잃음(아래 대조).
  const Y187: Item[] = put(MAIN_A_ITEMS, [9, 'mat', att('bowLatch', 'jawWheel', 'clamp')]);
  const YY68: Item[] = put(MAIN_A_ITEMS, [2, 'maknae', att('jawCam', 'jawWheel', 'clamp')], [9, 'mat', att('bowLatch', 'wingWheel', 'clamp')]);
  const BB10: Item[] = put(editItems(MAIN_A_ITEMS, [[10, 'maknae'], [11, 'maknae']]), [2, 'maknae', att('jawCam', 'jawWheel', 'clamp')], [9, 'mat', att('bowLatch', 'curtainCue', 'clamp')], [12, 'maknae', PASS], [13, 'maknae', OUT]);
  for (const c of [
    { id: 'Y187', items: Y187, fix: `9박 인사 래치 연결 동력원을 커튼콜 큐로·작동기를 머리 경첩으로 바꾸기(지금 턱 바퀴·빨래집게${REJ})${OK9}` },
    { id: 'YY68', items: YY68, fix: `9박 인사 래치 연결 동력원을 커튼콜 큐로·작동기를 머리 경첩으로 바꾸기(지금 날개 바퀴·빨래집게${REJ})${OK9}` },
    { id: 'BB10', items: BB10, fix: `9박 인사 래치 연결 작동기를 머리 경첩으로 바꾸기(지금 빨래집게${REJ})${OK9}` },
  ]) {
    it(`D6 (14단계 N1) ${c.id}: 110박 인사 실패 — 첫 고칠 것 [맏이, 9] '${c.fix.slice(0, 50)}…'(13단계 '…그 연결을 다른 작동기로 옮기기' 없음) — 따르면 9박 래치 받아들여짐·교대 잃음 0·처음부터 끝까지 성공(인사 1·이른 0)`, () => {
      const p = panel(c.items);
      expect(`${p.f.beat}박 ${p.f.reason}`).toBe('110박 BOW');
      expect(p.lines.map((l) => [l.kind, l.actorId, l.beat, l.text]), p.seen).toEqual([
        ['cause', 'mat', 9, CAUSE9],
        RV3_OBS0,
        ['fix', 'mat', 9, c.fix],
      ]);
      expect(diagReadyText(p.lines)).toBe(`고칠 것: ${c.fix}`);
      expect(p.all.some((l) => /다른 작동기로/.test(l.text)), p.seen).toBe(false);
      const a = run(c.items);
      const b = run(put(c.items, [9, 'mat', LATCH]));
      expect([act(a, 9, 'mat'), act(b, 9, 'mat')]).toEqual(['ACTUATOR_ALREADY_LINKED', 'ok']);
      expect(lostHandovers(a, b)).toEqual([]);
      expect([b.outcome.success, ...bows(b)], firstText(b)).toEqual([true, 1, 0]);
    });
  }
  it('D6 (14단계 N1) BB10 대조: 13단계 명령대로 2박 하품 캠 연결을 다른 작동기(꼬리 회전팔·턱 부채·머리 경첩·날개 회전팔)로 옮기면 어느 것이든 8박 턱 교대를 잃어 20박 막내 막차 놓침 — 계산하지 않은 명령을 내지 않는 까닭', () => {
    for (const to of ['tailArm', 'jawFan', 'headHinge', 'wingArm']) {
      const r = run(put(BB10, [2, 'maknae', att('jawCam', 'jawWheel', to)]));
      expect([ho(r, 8, 'jaw'), firstText(r)], to).toEqual([false, '20박 MISSED_BUS maknae']);
    }
    expect(ho(run(BB10), 8, 'jaw')).toBe(true);
  });

  // ── N1 (b)·반증: 앞선 연결을 빼면 교대를 잃는 갈래는 명령 없는 사실 단서, 래치 값 바꾸기가 반증되면 그 사실 ──
  //  BB10 + 7박 막내 못을 날개 바퀴·머리 경첩에(머리 경첩을 먼저 차지): 래치 값을 바꿔도 9박에 '이미 신호'(7박 연결) → 반증, 2박 연결을 빼면 래치는 받아들여지지만 8박 턱 교대를 잃음.
  // 15단계 V3(바뀐 기대): 반증 사실이 가리키는 쌍('막는 연결 빼기 + 래치 값 바꾸기' — 7박 못 연결 빼기 · 9박 래치 작동기를 머리 경첩으로)을 묶음 몫으로 확인한 묶음 줄이
  //   첫 고칠 것 [막내, 7] + 함께 고칠 것 [맏이, 9], 14단계 두 사실 줄(잃음 [막내, 2] · 반증 [맏이, 9])은 그다음 그대로 — 묶음대로 따르면 끝까지 성공
  it("D6 (14단계 N1 b · 15단계 V3 묶음) BB10 + 7박 막내 못 → 날개 바퀴·머리 경첩: 첫 고칠 것 [막내, 7] 묶음 '9박 인사 래치 연결 거부 — 두 곳을 함께 고치기: 7박 못 연결을 빼기 · 9박 인사 래치 연결 작동기를 머리 경첩으로 바꾸기(…) — …' + 함께 고칠 것 [맏이, 9], 그다음 [막내, 2] '…그 연결을 빼면 9박 인사 래치 연결은 받아들여지지만 8박 턱 교대를 잃음(계산해 봄)'(명령 없음) · [맏이, 9] '…머리 경첩으로 바꿔도 9박 인사 래치 연결이 거부됨(계산해 봄) (7박 막내의 못 연결이 머리 경첩에 이미 신호를 걸었음)' — 두 사실 모두 simulate 와 같고, 묶음대로 따르면 9박 래치 ok·교대 잃음 0·끝까지 성공", () => {
    const items = put(BB10, [7, 'maknae', att('jawNail', 'wingWheel', 'headHinge')]);
    const p = panel(items);
    expect(`${p.f.beat}박 ${p.f.reason}`).toBe('110박 BOW');
    expect(p.fixes.map((l) => [l.actorId, l.beat, l.text]), p.seen).toEqual([
      ['maknae', 7, `9박 인사 래치 연결 거부 — 두 곳을 함께 고치기: 7박 못 연결을 빼기 · 9박 인사 래치 연결 작동기를 머리 경첩으로 바꾸기(지금 빨래집게${REJ})${OK9}`],
      ['mat', 9, `함께 고칠 것(7박 못 연결 빼기와 함께) — 맏이: 9박 인사 래치 연결 작동기를 머리 경첩으로 바꾸기(지금 빨래집게${REJ})`],
      ['maknae', 2, '2박 막내의 하품 캠 연결이 빨래집게에 이미 신호를 걸어 인사 래치를 연결할 수 없음 — 그 연결을 빼면 9박 인사 래치 연결은 받아들여지지만 8박 턱 교대를 잃음(계산해 봄)'],
      ['mat', 9, '9박 인사 래치 연결 작동기를 머리 경첩으로 바꿔도 9박 인사 래치 연결이 거부됨(계산해 봄) (7박 막내의 못 연결이 머리 경첩에 이미 신호를 걸었음)'],
    ]);
    for (const l of p.fixes.slice(2)) expect(l.text).not.toMatch(/옮기기|빼거나|다시 계산해 확인/);
    const pair = run(put(editItems(items, [[7, 'maknae']]), [9, 'mat', LATCH]));
    expect([act(pair, 9, 'mat'), pair.outcome.success, ...bows(pair)], firstText(pair)).toEqual(['ok', true, 1, 0]);
    expect(lostHandovers(run(items), pair)).toEqual([]);
    const a = run(items);
    const d = run(editItems(items, [[2, 'maknae']]));
    expect([act(d, 9, 'mat'), ho(a, 8, 'jaw'), ho(d, 8, 'jaw')]).toEqual(['ok', true, false]); // 빼면 받아들여지지만 8박 턱 교대를 잃음
    const v = run(put(items, [9, 'mat', LATCH]));
    expect([act(v, 9, 'mat'), act(a, 7, 'maknae')]).toEqual(['ACTUATOR_ALREADY_LINKED', 'ok']); // 바꿔도 거부 — 7박 연결이 머리 경첩을 차지
  });

  // ── N2: 본 계산이 계산 처방을 내지 못한 교대 실패에 두 편집 묶음(묶음 몫 Q) ──
  //  손 셈은 tests/fixtures/blamePlans.ts N2_CASES why(엔진 담당) — 같은 배우 두 실수(설치 칸·연결·조정 값)는 하나만 고치면 교대 판정이 그 교대에 '다가가기'만 하고(장치가 창에 들거나
  //  신호를 얻음) 서지 않는다. 묶음은 두 편집을 원래 계획 기준으로 함께 적용해 확인한 것만 낸다.
  const N2 = [
    {
      id: 'WW0',
      items: put(SOL('main-deadline-exact'), [4, 'dul', install('tailFan', 2, 2)], [6, 'dul', att('tailNail', 'jawWheel', 'headHinge')]),
      fail: '35박 MISSED_BUS dul',
      lead: ['dul', 4, '꼬리 19박(●) 교대 실패 — 두 곳을 함께 고치기: 4박 꼬리 부채 설치 칸을 3레일·5열로 바꾸기(지금 3레일·3열) · 6박 꼬리 못 연결 작동기를 꼬리 부채로·바퀴를 꼬리 바퀴로 바꾸기(지금 머리 경첩·턱 바퀴) — 그러면 19박 꼬리 교대 성공(다시 계산해 확인) (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐) (그러면 인사 1회·이른 인사 0회가 됨 — 계산해 봄)'],
      partner: null,
      e1: [4, 'dul', install('tailFan', 2, 4)] as Item,
      e2: [6, 'dul', att('tailNail', 'tailWheel', 'tailFan')] as Item,
      role: 'tail',
      T: 19,
    },
    {
      id: 'WW5',
      items: put(SOL('main-deadline-exact'), [1, 'mat', install('wingArm', 1, 1)], [4, 'mat', att('wingCam', 'jawWheel', 'headHinge')]),
      fail: '45박 MISSED_BUS mat',
      lead: ['mat', 1, '날개 39박(●) 교대 실패 — 두 곳을 함께 고치기: 1박 날개 회전팔 설치 칸을 1레일·2열로 바꾸기(지금 2레일·2열) · 4박 날개 캠 연결 작동기를 날개 회전팔로·바퀴를 날개 바퀴로 바꾸기(지금 머리 경첩·턱 바퀴) — 그러면 39박 날개 교대 성공(다시 계산해 확인) (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐) (그러면 인사 1회·이른 인사 0회가 됨 — 계산해 봄)'],
      partner: null,
      e1: [1, 'mat', install('wingArm', 0, 1)] as Item,
      e2: [4, 'mat', att('wingCam', 'wingWheel', 'wingArm')] as Item,
      role: 'wing',
      T: 39,
    },
    {
      id: 'WW13',
      items: put(SOL('main-early-double-yawn'), [2, 'maknae', att('jawNail', 'jawWheel', 'wingArm')], [3, 'maknae', tune('jawWheel', 2, 1)]),
      fail: '20박 MISSED_BUS maknae',
      lead: ['maknae', 2, '턱 8박(●) 교대 실패 — 두 곳을 함께 고치기: 2박 못 연결 작동기를 빨래집게로 바꾸기(지금 날개 회전팔) · 3박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 2·위상 1) — 그러면 8박 턱 교대 성공(다시 계산해 확인) (그러면 4박 맏이 쌍못 연결이 새로 받아들여짐)'],
      partner: null,
      e1: [2, 'maknae', att('jawNail', 'jawWheel', 'clamp')] as Item,
      e2: [3, 'maknae', tune('jawWheel', 4, 0)] as Item,
      role: 'jaw',
      T: 8,
    },
    {
      id: 'YY42s3',
      items: put(SOL('main-flap-wing'), [2, 'maknae', att('jawCam', 'wingWheel', 'wingArm')], [4, 'mat', att('bowLatch', 'wingWheel', 'wingArm')], [7, 'maknae', att('jawNail', 'jawWheel', 'clamp')]),
      fail: '45박 MISSED_BUS mat',
      lead: ['maknae', 2, '날개 39박(●) 교대 실패 — 두 곳을 함께 고치기: 2박 하품 캠 연결을 빼기 · 4박 인사 래치 연결 도구를 쌍못으로 바꾸기(지금 인사 래치 — 거부됨: 그 작동기에는 이미 신호가 연결돼 있음) — 그러면 39박 날개 교대 성공(다시 계산해 확인)'],
      partner: ['mat', 4, '함께 고칠 것(2박 하품 캠 연결 빼기와 함께) — 맏이: 4박 인사 래치 연결 도구를 쌍못으로 바꾸기(지금 인사 래치 — 거부됨: 그 작동기에는 이미 신호가 연결돼 있음)'],
      e1: [2, 'maknae', null] as unknown as Item,
      e2: [4, 'mat', att('wingNail', 'wingWheel', 'wingArm')] as Item,
      role: 'wing',
      T: 39,
    },
    {
      id: 'Y250s2',
      items: put(MAIN_B_ITEMS, [2, 'dul', tune('tailWheel', 4, 2)], [4, 'dul', install('tailFan', 2, 3)]),
      fail: '35박 MISSED_BUS dul',
      lead: ['dul', 2, '꼬리 15박(●) 교대 실패 — 두 곳을 함께 고치기: 2박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 2) · 4박 꼬리 부채 설치 칸을 3레일·5열로 바꾸기(지금 3레일·4열) — 그러면 15박 꼬리 교대 성공(다시 계산해 확인)'],
      partner: null,
      e1: [2, 'dul', tune('tailWheel', 4, 0)] as Item,
      e2: [4, 'dul', install('tailFan', 2, 4)] as Item,
      role: 'tail',
      T: 15,
    },
    {
      // 의심 패널(43박): 그 의심을 낸 역할(날개)의 실패한 교대(39)를 목표로 — 첫 항목 자신의 교대가 아니라 L4 승격 잣대(패널 박까지 확인)
      id: 'T19s2',
      items: put(SOL('main-rest-walk'), [13, 'mat', shift('wingArm', 0, 2)], [20, 'mat', tune('wingWheel', 4, 1)]),
      fail: '43박 SUSPICION',
      lead: ['mat', 13, '날개 39박(●) 교대 실패 — 두 곳을 함께 고치기: 13박 날개 회전팔 옮기기를 빼기 · 20박 조정을 빼기 — 그러면 39박 날개 교대 성공(다시 계산해 확인)'],
      partner: null,
      e1: [13, 'mat', null] as unknown as Item,
      e2: [20, 'mat', null] as unknown as Item,
      role: 'wing',
      T: 39,
    },
  ] as const;
  /** 편집 하나 적용: 행동이 null 이면 그 (박, 배우) 항목 빼기 */
  const apply = (items: Item[], e: Item): Item[] => (e[2] === null ? editItems(items, [[e[0], e[1]]]) : put(items, e));
  for (const c of N2) {
    it(`D6 (14단계 N2) ${c.id}: ${c.fail} — 첫 고칠 것 [${c.lead[0]}, ${c.lead[1]}] '${c.lead[2].slice(0, 46)}…'${c.partner ? ` + 함께 고칠 것 [${c.partner[0]}, ${c.partner[1]}]` : '(같은 배우 — 함께 고칠 것 줄 없음)'} — 두 편집을 함께 따르면 ${c.T}박 ${c.role} 교대 성공·교대 잃음 0·처음부터 끝까지 성공(인사 1·이른 0), 하나씩만은 그 교대 실패`, () => {
      const p = panel([...c.items]);
      expect(firstText(run([...c.items]))).toBe(c.fail);
      expect([p.fixes[0]!.actorId, p.fixes[0]!.beat, p.fixes[0]!.text], p.seen).toEqual([...c.lead]);
      expect(diagReadyText(p.lines)).toBe(`고칠 것: ${c.lead[2]}`);
      const partner = p.all.filter((l) => l.text.startsWith('함께 고칠 것('));
      expect(partner.map((l) => [l.actorId, l.beat, l.text]), p.seen).toEqual(c.partner ? [[...c.partner]] : []);
      if (c.partner) expect(p.fixes[1]).toBe(partner[0]); // 함께 고칠 것은 묶음 줄 바로 다음
      const a = run([...c.items]);
      const both = run(apply(apply([...c.items], c.e1), c.e2));
      const one = run(apply([...c.items], c.e1));
      const two = run(apply([...c.items], c.e2));
      expect([ho(a, c.T, c.role), ho(both, c.T, c.role), ho(one, c.T, c.role), ho(two, c.T, c.role)], c.id).toEqual([false, true, false, false]);
      expect(lostHandovers(a, both), c.id).toEqual([]);
      expect([both.outcome.success, ...bows(both)], firstText(both)).toEqual([true, 1, 0]);
    });
  }
  it("D6 (14단계 N2) WW0·WW5·WW13 꼬리 사실: '(그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐)'·'(그러면 4박 맏이 쌍못 연결이 새로 받아들여짐)' — 원래 거부 → 묶음대로면 받아들여짐, WW0·WW5 인사 꼬리 '(그러면 인사 1회·이른 인사 0회가 됨 — 계산해 봄)' = 따른 계획의 인사 수(원래는 머리 경첩에 걸린 못·캠이 경첩을 흔들어 인사 2회·이른 인사 24회 — 바뀌므로 꼬리로 밝힘)", () => {
    for (const [id, beat] of [['WW0', 9], ['WW5', 9], ['WW13', 4]] as const) {
      const c = N2.find((x) => x.id === id)!;
      const a = run([...c.items]);
      const both = run(apply(apply([...c.items], c.e1), c.e2));
      expect([act(a, beat, 'mat'), act(both, beat, 'mat')], id).toEqual(['ACTUATOR_ALREADY_LINKED', 'ok']);
      if (id !== 'WW13') expect([...bows(a), ...bows(both)], id).toEqual([2, 24, 1, 0]);
      else expect(bows(a), id).toEqual(bows(both)); // WW13 은 인사 수가 그대로라 인사 꼬리 없음
    }
  });

  // ── N2 인사 래치 묶음 + N6: M5_PLAN(13단계 M5) — 위 13단계 describe 의 M5 와 같은 계획 ──
  //  해법 B + 6박 막내 못 → 날개 바퀴·머리 경첩 + 8박 둘째 꼬리 못 → 턱 바퀴·머리 경첩. 6박만 빼면 8박 연결이 새로 받아들여져 머리 경첩을 다시 막음(N6 꼬리), 8박만 빼면 6박이 막음, 둘 다 빼면 해법 B.
  const M5: Item[] = put(MAIN_B_ITEMS, [6, 'maknae', att('jawNail', 'wingWheel', 'headHinge')], [8, 'dul', att('tailNail', 'jawWheel', 'headHinge')]);
  it("D6 (14단계 N2·N6) M5: 첫 고칠 것 [막내, 6] 인사 래치 묶음 '…6박 못 연결을 빼기 · 8박 꼬리 못 연결을 빼기 — 그러면 9박 인사 래치 연결이 받아들여짐(다시 계산해 확인)' + [둘째, 8] 함께 고칠 것, N6 꼬리 '(빼면 8박 둘째의 꼬리 못 연결이 새로 받아들여져 머리 경첩을 다시 막음)' — 6박만 빼면 8박 둘째 연결 ok·9박 래치 거부(꼬리 사실), 8박만 빼도 거부, 둘 다 빼면 래치 ok·교대 잃음 0·끝까지 성공", () => {
    const p = panel(M5);
    expect(`${p.f.beat}박 ${p.f.reason}`).toBe('110박 BOW');
    expect([p.fixes[0]!.actorId, p.fixes[0]!.beat, p.fixes[1]!.actorId, p.fixes[1]!.beat], p.seen).toEqual(['maknae', 6, 'dul', 8]);
    expect(p.fixes[2]!.text, p.seen).toMatch(/그 연결을 빼도 9박 인사 래치 연결이 거부됨\(계산해 봄\) \(빼면 8박 둘째의 꼬리 못 연결이 새로 받아들여져 머리 경첩을 다시 막음\)$/);
    const a = run(M5);
    const no6 = run(editItems(M5, [[6, 'maknae']]));
    const no8 = run(editItems(M5, [[8, 'dul']]));
    const both = run(editItems(M5, [[6, 'maknae'], [8, 'dul']]));
    expect([act(a, 8, 'dul'), act(no6, 8, 'dul')]).toEqual(['ACTUATOR_ALREADY_LINKED', 'ok']); // N6 '새로 받아들여져'
    expect([act(a, 9, 'mat'), act(no6, 9, 'mat'), act(no8, 9, 'mat'), act(both, 9, 'mat')]).toEqual(['ACTUATOR_ALREADY_LINKED', 'ACTUATOR_ALREADY_LINKED', 'ACTUATOR_ALREADY_LINKED', 'ok']);
    expect(lostHandovers(a, both)).toEqual([]);
    expect([both.outcome.success, ...bows(both)], firstText(both)).toEqual([true, 1, 0]);
  });
});

describe('D6 (15단계 V2·V3·V4·V5·V6) 처방 [배우, 박]과 그 줄이 밝힌 사실이 따르면 그대로 일어나는가 — 계획을 테스트 안에 다시 적고 처음부터 돌린 simulate(검토관 14단계 새 적대 (v)·(o)·j5other·n1sweep·처방 따라하기 연쇄 단계·손으로 만든 꼴)', () => {
  const tune = (wheel: 'tailWheel' | 'wingWheel' | 'jawWheel', period: number, phase: number): Action => ({ type: 'tune', wheel, period, phase });
  const att = (tool: string, source: string, actuator: string): Action => ({ type: 'attach', tool, source, actuator }) as Action;
  const install = (tool: string, r: number, c: number): Action => ({ type: 'install', tool, cell: { r, c } }) as Action;
  const LATCH: Action = att('bowLatch', 'curtainCue', 'headHinge');
  const SOL = (id: string): Item[] => SOLUTIONS.find((s) => s.id === id)!.plan.entries.map((e) => [e.beat, e.actor, e.action] as Item);
  /** 같은 (박, 배우) 항목을 바꿔 넣기(없으면 더함) */
  const put = (items: Item[], ...xs: Item[]): Item[] => editItems(items, xs.map(([b, a]) => [b, a] as [number, string]), xs);
  const drop = (items: Item[], ...ks: Array<[number, string]>): Item[] => editItems(items, ks);
  const run = (items: Item[]) => simulate(getLevel('main'), planOf('main', items));
  /** 패널(play.ts·Worker 와 같은 입력 — 그 박 실패 전부를 캐시를 비운 뒤 순서대로, 기본 예산·몫), budget = 패널 예산 덮어쓰기, pairCheck = 묶음 몫 Q 덮어쓰기(15단계 보완 — 기본 96) */
  const panel = (items: Item[], budget?: number, pairCheck?: number) => {
    const level = getLevel('main');
    const plan = planOf('main', items);
    const full = simulate(level, plan);
    const f0 = full.outcome.failures[0]!;
    const ctx = { reports: full.reports.slice(0, f0.beat), struct: simulate(level, plan, { judge: false }), plan, issues: planIssues(level, plan) };
    clearBlameCache();
    const opt = { ...(budget === undefined ? {} : { budget }), ...(pairCheck === undefined ? {} : { pairCheck }) };
    const its = full.reports[f0.beat - 1]!.failures.map((f) => diagnoseFailure(level, f, ctx, opt));
    const lines = its[0]!;
    return { f: f0, lines, fixes: lines.filter((l) => l.kind === 'fix'), all: its.flat(), seen: JSON.stringify(its.flat().map((l) => `${l.kind}:${l.actorId ?? '-'}:${l.beat ?? '-'}:${l.text}`)) };
  };
  const ho = (r: ReturnType<typeof run>, beat: number, roleId: string) => r.reports[beat - 1]?.handovers.find((h) => h.roleId === roleId) ?? null;
  const okHandovers = (r: ReturnType<typeof run>) => r.reports.flatMap((rep, i) => rep.handovers.filter((h) => h.ok).map((h) => `${h.roleId}@${i + 1}`));
  const lostHandovers = (orig: ReturnType<typeof run>, fixed: ReturnType<typeof run>) =>
    okHandovers(orig).filter((k) => {
      const [role, b] = k.split('@');
      return ho(fixed, Number(b), role!)?.ok !== true;
    });
  const firstText = (r: ReturnType<typeof run>) => {
    const f = r.outcome.failures[0];
    return f ? `${f.beat}박 ${f.reason}${f.roleId ? ` ${f.roleId}` : ''}${f.actorId ? ` ${f.actorId}` : ''}` : '-';
  };
  const act = (r: ReturnType<typeof run>, beat: number, actor: string, type = 'attach') => {
    const a = r.reports[beat - 1]?.actions.find((x) => x.actorId === actor && !x.auto && x.action.type === type);
    return a ? (a.ok ? 'ok' : a.reason) : '-';
  };
  const bows = (r: ReturnType<typeof run>) => [r.outcome.bowCount, r.outcome.earlyBows];
  const REJ = ' — 거부됨: 그 작동기에는 이미 신호가 연결돼 있음';
  const OK = (p: number) => ` — 그러면 ${p}박 인사 래치 연결이 받아들여짐(다시 계산해 확인)`;
  const GENERAL_LATCH = /‘설치 → 인사 래치’/;

  // ── V2 (O-81): J5 받아들여지는 갈래는 계산한 편집 '그 연결을 빼기'만 — 검토관 j5other: 다른 작동기로 옮긴 합법 대안 0/23 성공 ──
  //  R177 = 해법 B + 6박 막내 못 → 날개 바퀴·머리 경첩(9박 래치 '이미 신호' — R-5.5). 손 셈: 6박을 빼면 = 해법 B → 성공. 6박 못을 꼬리 부채(그 박 합법 — 둘째 꼬리 부채는 4박 설치)로
  //  옮기면 꼬리 부채가 날개 바퀴 박자로 흔들려 꼬리 제자리 실패가 쌓여 35박 의심 한도.
  const R177: Item[] = put(MAIN_B_ITEMS, [6, 'maknae', att('jawNail', 'wingWheel', 'headHinge')]);
  const HEAD6 = '6박 막내의 못 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 연결할 수 없음 — ';
  it("D6-t (15단계 V2) R177: 첫 고칠 것 [막내, 6] '…그 연결을 빼기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)'(14단계 '…빼거나 다른 작동기로' 없음) — 따르면 9박 래치 ok·교대 잃음 0·처음부터 끝까지 성공(인사 1·이른 0), '다른 작동기로'(꼬리 부채)를 따르면 35박 의심 한도 / 예산 3 이하는 명령 없는 단서, 4 부터 처방", () => {
    const p = panel(R177);
    expect(`${p.f.beat}박 ${p.f.reason}`).toBe('110박 BOW');
    expect(p.lines.map((l) => [l.kind, l.actorId, l.beat, l.text]), p.seen).toEqual([
      ['cause', 'mat', 9, '9박 인사 래치 연결이 거부됨 — 그 작동기에는 이미 신호가 연결돼 있음'],
      RV3_OBS_WING(10),
      ['fix', 'maknae', 6, `${HEAD6}그 연결을 빼기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)`],
    ]);
    expect(diagReadyText(p.lines)).toBe(`고칠 것: ${HEAD6}그 연결을 빼기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)`);
    expect(p.all.some((l) => /다른 작동기로/.test(l.text)), p.seen).toBe(false);
    const a = run(R177);
    const b = run(drop(R177, [6, 'maknae']));
    expect([act(a, 9, 'mat'), act(b, 9, 'mat')]).toEqual(['ACTUATOR_ALREADY_LINKED', 'ok']);
    expect(lostHandovers(a, b)).toEqual([]);
    expect([b.outcome.success, ...bows(b)], firstText(b)).toEqual([true, 1, 0]);
    expect(firstText(run(put(R177, [6, 'maknae', att('jawNail', 'wingWheel', 'tailFan')])))).toBe('35박 SUSPICION');
    for (const [budget, want] of [
      [3, `${HEAD6}그 연결을 빼면 9박 인사 래치 연결이 받아들여지는지는 다시 계산 한도를 넘어 확인하지 못함`],
      [4, `${HEAD6}그 연결을 빼기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)`],
    ] as const) {
      const q = panel(R177, budget);
      expect([q.fixes[0]!.actorId, q.fixes[0]!.beat, q.fixes[0]!.text], `${budget} ${q.seen}`).toEqual(['maknae', 6, want]);
    }
  });
  //  V_5 2단계(검토관 14단계 (v)): 날개 펄럭 해법 + 4박 맏이 날개 캠 → 날개 바퀴·머리 경첩 + 12박 래치 동력원 날개 바퀴 + 37박 쌍못(1단계 처방). 4박을 빼면 5박 맏이 조정(원래 4박
  //  연결의 하품 캠과 주기가 맞지 않아 거부 — 연결된 캠 주기)이 새로 받아들여짐 — J5 줄과 묶음 줄의 부작용 꼬리 '(그러면 5박 맏이 조정이 새로 받아들여짐)'.
  const V5S2: Item[] = put(SOL('main-flap-wing'), [4, 'mat', att('wingCam', 'wingWheel', 'headHinge')], [12, 'mat', att('bowLatch', 'wingWheel', 'headHinge')], [37, 'mat', att('wingNail', 'wingWheel', 'wingArm')]);
  it("D6-t (15단계 V2 꼬리·V3 묶음) V_5 2단계: 첫 고칠 것 [맏이, 4] 묶음 '12박 인사 래치 연결 거부 — 두 곳을 함께 고치기: 4박 날개 캠 연결을 빼기 · 12박 인사 래치 연결 동력원을 커튼콜 큐로 바꾸기(…) — … (그러면 5박 맏이 조정이 새로 받아들여짐)'(같은 배우 — 함께 고칠 것 없음), J5 '빼기' 줄에도 같은 꼬리 — 꼬리의 사실(5박 조정 거부 → 받아들여짐)·묶음대로 따르면 끝까지 성공, 4박만 빼면 래치는 받아들여지지만 인사 실패", () => {
    const p = panel(V5S2);
    const TAIL5 = ' (그러면 5박 맏이 조정이 새로 받아들여짐)';
    expect(p.fixes.map((l) => [l.actorId, l.beat, l.text]), p.seen).toEqual([
      ['mat', 4, `12박 인사 래치 연결 거부 — 두 곳을 함께 고치기: 4박 날개 캠 연결을 빼기 · 12박 인사 래치 연결 동력원을 커튼콜 큐로 바꾸기(지금 날개 바퀴${REJ})${OK(12)}${TAIL5}`],
      ['mat', 4, `4박 맏이의 날개 캠 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 연결할 수 없음 — 그 연결을 빼기(그러면 12박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)${TAIL5}`],
      ['mat', 12, '12박 인사 래치 연결 동력원을 커튼콜 큐로 바꿔도 12박 인사 래치 연결이 거부됨(계산해 봄) (4박 맏이의 날개 캠 연결이 머리 경첩에 이미 신호를 걸었음)'],
    ]);
    const a = run(V5S2);
    const j5 = run(drop(V5S2, [4, 'mat']));
    expect([act(a, 5, 'mat', 'tune'), act(j5, 5, 'mat', 'tune')]).toEqual(['CAM_PERIOD_MISMATCH', 'ok']); // 꼬리대로 새로 받아들여짐
    expect([act(j5, 12, 'mat'), j5.outcome.success, firstText(j5)]).toEqual(['ok', false, '110박 BOW']); // J5 '빼기'는 래치만 — 래치 값이 규칙 밖이라 인사 실패(그래서 묶음이 먼저)
    const both = run(put(drop(V5S2, [4, 'mat']), [12, 'mat', LATCH]));
    expect(lostHandovers(a, both)).toEqual([]);
    expect([both.outcome.success, ...bows(both)], firstText(both)).toEqual([true, 1, 0]);
  });

  // ── V3 (O-79·검토관 topGap 3): 래치 연결 예약이 있으면 거부 사유와 무관하게 래치 연결 자신의 값·박을 원리로 고친다 — 일반 문구는 예약이 없을 때만 ──
  //  손 셈(해법 A 의 9박 맏이 래치를 바꿈): 래치 규칙 값 = 커튼콜 큐(R-6.3 — 커튼콜 박에 한 번 발화)·머리 경첩(R-8.1 bow2·머리 창). 7박은 날개 필수 박(맏이는 39박 교대 전까지 날개를 쥠 — R-5.2),
  //  같은 배우의 가까운 빈 박: 6박(날개 필수 박)·8박(가동 — 빈 박 아님)·5박(조정)·9박(빈 박) → 9박. 턱 부채는 막내 작업대(해법 A 는 설치 안 함 — R-5.5 '설치된 작동기가 없음').
  //  꼬리 바퀴(1레일·4열)는 맏이 손이 닿지 않음. 턱 바퀴 래치는 받아들여지지만 카운터 0 박에 발화해 커튼콜 전에 머리를 숙임(이른 인사 1회).
  const NO9 = drop(MAIN_A_ITEMS, [9, 'mat']);
  const REQ7 = '7박은 날개 필수 박 — 작업과 연기를 동시에 예약할 수 없음';
  const V3 = [
    { id: 'RB', items: put(NO9, [7, 'mat', LATCH]), fix: ['mat', 9, `7박 인사 래치 연결을 9박으로 옮기기(지금 7박에서는 거부됨: ${REQ7})${OK(9)}`], why: 'REQUIRED_BEAT_CONFLICT', at: 7, follow: put(NO9, [9, 'mat', LATCH]) },
    {
      id: 'RBW',
      items: put(NO9, [7, 'mat', att('bowLatch', 'jawWheel', 'clamp')]),
      fix: ['mat', 9, `7박 인사 래치 연결을 9박으로 옮기고 동력원을 커튼콜 큐로·작동기를 머리 경첩으로 바꾸기(지금 7박 턱 바퀴·빨래집게 — 거부됨: ${REQ7})${OK(9)}`],
      why: 'REQUIRED_BEAT_CONFLICT',
      at: 7,
      follow: put(NO9, [9, 'mat', LATCH]),
    },
    { id: 'NSA', items: put(MAIN_A_ITEMS, [9, 'mat', att('bowLatch', 'curtainCue', 'jawFan')]), fix: ['mat', 9, `9박 인사 래치 연결 작동기를 머리 경첩으로 바꾸기(지금 턱 부채 — 거부됨: 설치된 작동기가 없음)${OK(9)}`], why: 'NO_SUCH_ACTUATOR', at: 9, follow: MAIN_A_ITEMS },
    { id: 'OOR', items: put(MAIN_A_ITEMS, [9, 'mat', att('bowLatch', 'tailWheel', 'headHinge')]), fix: ['mat', 9, `9박 인사 래치 연결 동력원을 커튼콜 큐로 바꾸기(지금 꼬리 바퀴 — 거부됨: 동력원(1레일·4열)에 손이 닿지 않음)${OK(9)}`], why: 'OUT_OF_REACH', at: 9, follow: MAIN_A_ITEMS },
    { id: 'EARLY', items: put(MAIN_A_ITEMS, [9, 'mat', att('bowLatch', 'jawWheel', 'headHinge')]), fix: ['mat', 9, '9박 인사 래치 연결 동력원을 커튼콜 큐로 바꾸기(지금 턱 바퀴) — 그러면 인사 1회·이른 인사 0회가 됨(다시 계산해 확인)'], why: 'ok', at: 9, follow: MAIN_A_ITEMS },
  ] as const;
  for (const c of V3) {
    it(`D6-t (15단계 V3) ${c.id}: 110박 인사 실패(9박 래치 ${c.why === 'ok' ? '받아들여졌지만 이른 인사' : c.why}) — 첫 고칠 것 [맏이, ${c.fix[1]}] '${c.fix[2].slice(0, 48)}…'(14단계 일반 문구 '‘설치 → 인사 래치’' 없음) — 따르면 래치 받아들여짐·교대 잃음 0·처음부터 끝까지 성공(인사 1·이른 0)`, () => {
      const p = panel([...c.items]);
      expect(`${p.f.beat}박 ${p.f.reason}`).toBe('110박 BOW');
      expect([p.fixes[0]!.actorId, p.fixes[0]!.beat, p.fixes[0]!.text], p.seen).toEqual([...c.fix]);
      expect(diagReadyText(p.lines)).toBe(`고칠 것: ${c.fix[2]}`);
      expect(p.all.some((l) => GENERAL_LATCH.test(l.text)), p.seen).toBe(false);
      const a = run([...c.items]);
      const b = run([...c.follow]);
      expect(act(a, c.at, 'mat')).toBe(c.why);
      if (c.id === 'EARLY') expect(bows(a), '원인 줄 — 이른 인사 1회').toEqual([0, 1]);
      expect(act(b, 9, 'mat')).toBe('ok');
      expect(lostHandovers(a, b)).toEqual([]);
      expect([b.outcome.success, ...bows(b)], firstText(b)).toEqual([true, 1, 0]);
    });
  }
  //  합법 후보 없음(명령 없는 사실): 6박 막내가 인사 래치(맏이 작업대 도구 — NO_TOOL). 막내의 다른 빈 박(커튼콜 큐 105박 전, 막내 계획 항목이 없는 박) 어디로 옮겨도 거부.
  const NOLEGAL: Item[] = put(NO9, [6, 'maknae', LATCH]);
  it("D6-t (15단계 V3) 합법 후보 없음: 6박 막내가 인사 래치(NO_TOOL) — 첫 고칠 것 [막내, 6] '6박 인사 래치 연결은 같은 배우의 다른 빈 박으로 옮겨도 받아들여지지 않음(계산해 봄) (인사 래치는 맏이 작업대 도구)'(명령 없음·일반 문구 없음) — 막내의 다른 빈 박 1~104박 모두로 옮겨 처음부터 돌리면 어느 것도 받아들여지지 않음(사실대로)", () => {
    const p = panel(NOLEGAL);
    expect(p.lines.map((l) => [l.kind, l.actorId, l.beat, l.text]), p.seen).toEqual([
      ['cause', 'maknae', 6, '6박 인사 래치 연결이 거부됨 — 작업대에 그 도구가 없음'],
      RV3_OBS0,
      ['fix', 'maknae', 6, '6박 인사 래치 연결은 같은 배우의 다른 빈 박으로 옮겨도 받아들여지지 않음(계산해 봄) (인사 래치는 맏이 작업대 도구)'],
    ]);
    const busy = new Set(NO9.filter(([, a]) => a === 'maknae').map(([b]) => b));
    const tried: string[] = [];
    for (let q = 1; q < 105; q++) {
      if (q === 6 || busy.has(q)) continue;
      const r = run(put(NO9, [q, 'maknae', LATCH]));
      tried.push(String(act(r, q, 'maknae')));
    }
    expect(tried.length).toBeGreaterThan(90);
    expect(tried.filter((x) => x === 'ok')).toEqual([]);
  });
  //  V3 묶음(UI latchPairStage — 묶음 몫 Q 안): '막는 연결 빼기 + 래치 값 바꾸기'. 엔진 V3_PAIR_CASES(V_4·V_37)와 같은 계획.
  const V3PAIR = [
    {
      id: 'V_4',
      items: put(SOL('main-early-double-yawn'), [7, 'maknae', att('jawCam', 'wingWheel', 'headHinge')], [9, 'mat', att('bowLatch', 'wingWheel', 'headHinge')]),
      lead: ['maknae', 7, `9박 인사 래치 연결 거부 — 두 곳을 함께 고치기: 7박 하품 캠 연결을 빼기 · 9박 인사 래치 연결 동력원을 커튼콜 큐로 바꾸기(지금 날개 바퀴${REJ})${OK(9)}`],
      partner: ['mat', 9, `함께 고칠 것(7박 하품 캠 연결 빼기와 함께) — 맏이: 9박 인사 래치 연결 동력원을 커튼콜 큐로 바꾸기(지금 날개 바퀴${REJ})`],
      blocker: [7, 'maknae'] as [number, string],
      latch: 9,
    },
    {
      id: 'V_37',
      items: put(SOL('main-flap-wing'), [10, 'dul', att('tailCam', 'jawWheel', 'headHinge')], [12, 'mat', att('bowLatch', 'wingWheel', 'headHinge')]),
      lead: ['dul', 10, `12박 인사 래치 연결 거부 — 두 곳을 함께 고치기: 10박 꼬리 캠 연결을 빼기 · 12박 인사 래치 연결 동력원을 커튼콜 큐로 바꾸기(지금 날개 바퀴${REJ})${OK(12)}`],
      partner: ['mat', 12, `함께 고칠 것(10박 꼬리 캠 연결 빼기와 함께) — 맏이: 12박 인사 래치 연결 동력원을 커튼콜 큐로 바꾸기(지금 날개 바퀴${REJ})`],
      blocker: [10, 'dul'] as [number, string],
      latch: 12,
    },
  ] as const;
  for (const c of V3PAIR) {
    it(`D6-t (15단계 V3 묶음·V6) ${c.id}: 첫 고칠 것 [${c.lead[0]}, ${c.lead[1]}] '${c.lead[2].slice(0, 44)}…' + 함께 고칠 것 [${c.partner[0]}, ${c.partner[1]}](화면 순서 둘째 — V6) — 막는 연결만 빼면 래치는 받아들여지지만 인사 실패, 래치 값만 바꾸면 거부, 둘 다면 교대 잃음 0·처음부터 끝까지 성공`, () => {
      const p = panel([...c.items]);
      expect(`${p.f.beat}박 ${p.f.reason}`).toBe('110박 BOW');
      expect([p.fixes[0]!.actorId, p.fixes[0]!.beat, p.fixes[0]!.text], p.seen).toEqual([...c.lead]);
      expect([p.fixes[1]!.actorId, p.fixes[1]!.beat, p.fixes[1]!.text], p.seen).toEqual([...c.partner]);
      expect(diagDisplayOrder(p.lines).slice(0, 2).map((i) => p.lines[i]), 'V6 화면 순서 — 첫 고칠 것 바로 다음이 함께 고칠 것').toEqual([p.fixes[0], p.fixes[1]]);
      expect(diagReadyText(p.lines)).toBe(`고칠 것: ${c.lead[2]}`);
      expect(p.all.some((l) => /다른 작동기로/.test(l.text) || GENERAL_LATCH.test(l.text)), p.seen).toBe(false);
      const a = run([...c.items]);
      const j5 = run(drop([...c.items], c.blocker));
      const val = run(put([...c.items], [c.latch, 'mat', LATCH]));
      const both = run(put(drop([...c.items], c.blocker), [c.latch, 'mat', LATCH]));
      expect([act(a, c.latch, 'mat'), act(j5, c.latch, 'mat'), act(val, c.latch, 'mat'), act(both, c.latch, 'mat')]).toEqual(['ACTUATOR_ALREADY_LINKED', 'ok', 'ACTUATOR_ALREADY_LINKED', 'ok']);
      expect([j5.outcome.success, firstText(j5)]).toEqual([false, '110박 BOW']);
      expect(lostHandovers(a, both)).toEqual([]);
      expect([both.outcome.success, ...bows(both)], firstText(both)).toEqual([true, 1, 0]);
    });
  }

  // ── V4 (검토관 topGap 4a, o2probe): 설치 빠뜨림 — '설치 넣기 + 연결 작동기 바꾸기' 묶음, 원인 줄 끝 계산 사실 '· {부위} 창 안에 설치된 장치 없음({배우} 작업대의 {장치…} 설치 예약 없음)' ──
  //  손 셈은 tests/fixtures/blamePlans.ts V4_CASES why(엔진 담당) — 설치만은 신호가 없어 장치로 치지 않음(R-5.8), 연결만은 그 박에 장치가 무대에 없어 NO_SUCH_ACTUATOR(R-5.5).
  const V4 = [
    {
      id: 'O2_10',
      items: put(drop(SOL('main-deadline-exact'), [1, 'maknae'], [2, 'maknae']), [2, 'maknae', att('jawCam', 'jawWheel', 'wingArm')]),
      fail: '20박 MISSED_BUS maknae',
      lead: ['maknae', 1, '턱 8박(●) 교대 실패 — 두 곳을 함께 고치기: 1박에 막내가 빨래집게를 2레일·1열에 설치(그 박 빈 칸에 넣기) · 2박 하품 캠 연결 작동기를 빨래집게로 바꾸기(지금 날개 회전팔) — 그러면 8박 턱 교대 성공(다시 계산해 확인) (그러면 4박 맏이 쌍못 연결이 새로 받아들여짐)'],
      cause: ['maknae', 8, '8박 막내 교대 실패 — 턱: 장치 그림자 q1 IoU 0.00 < 0.80, 장치 그림자 q3 IoU 0.00 < 0.80 · 턱 창 안에 설치된 장치 없음(막내 작업대의 빨래집게·턱 부채 설치 예약 없음)'],
      e1: [1, 'maknae', install('clamp', 1, 0)] as Item,
      e2: [2, 'maknae', att('jawCam', 'jawWheel', 'clamp')] as Item,
      role: 'jaw',
      T: 8,
      bench: ['maknae', ['clamp', 'jawFan']] as const,
    },
    {
      id: 'O2_16',
      items: put(drop(SOL('main-rest-walk'), [4, 'dul'], [6, 'dul']), [6, 'dul', att('tailNail', 'tailWheel', 'headHinge')]),
      fail: '35박 MISSED_BUS dul',
      lead: ['dul', 4, '꼬리 19박(●) 교대 실패 — 두 곳을 함께 고치기: 4박에 둘째가 꼬리 회전팔을 1레일·5열에 설치(그 박 빈 칸에 넣기) · 6박 꼬리 못 연결 작동기를 꼬리 회전팔로 바꾸기(지금 머리 경첩) — 그러면 19박 꼬리 교대 성공(다시 계산해 확인) (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐) (그러면 인사 1회·이른 인사 0회가 됨 — 계산해 봄)'],
      cause: ['dul', 19, '19박 둘째 교대 실패 — 꼬리: 장치 그림자 q1 IoU 0.00 < 0.80, 장치 그림자 q3 IoU 0.00 < 0.80 · 꼬리 창 안에 설치된 장치 없음(둘째 작업대의 꼬리 회전팔·꼬리 부채 설치 예약 없음)'],
      e1: [4, 'dul', install('tailArm', 0, 4)] as Item,
      e2: [6, 'dul', att('tailNail', 'tailWheel', 'tailArm')] as Item,
      role: 'tail',
      T: 19,
      bench: ['dul', ['tailArm', 'tailFan']] as const,
    },
    {
      // 15단계 보완(Q 96 — 필요 Q 82.0): 1회차(Q 80)에는 사실만이던 O2_4 가 설치 넣기 묶음으로 선다
      id: 'O2_4',
      items: put(drop(SOL('main-deadline-exact'), [1, 'mat'], [4, 'mat']), [4, 'mat', att('wingNail', 'jawWheel', 'headHinge')]),
      fail: '45박 MISSED_BUS mat',
      lead: ['mat', 1, '날개 39박(●) 교대 실패 — 두 곳을 함께 고치기: 1박에 맏이가 날개 회전팔을 1레일·2열에 설치(그 박 빈 칸에 넣기) · 4박 쌍못 연결 작동기를 날개 회전팔로·바퀴를 날개 바퀴로 바꾸기(지금 머리 경첩·턱 바퀴) — 그러면 39박 날개 교대 성공(다시 계산해 확인) (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐) (그러면 인사 1회·이른 인사 0회가 됨 — 계산해 봄)'],
      cause: ['mat', 39, '39박 맏이 교대 실패 — 날개: 장치 그림자 q0 IoU 0.00 < 0.80, 장치 그림자 q1 IoU 0.00 < 0.80 · 날개 창 안에 설치된 장치 없음(맏이 작업대의 날개 회전팔·날개 부채·큰 우산 설치 예약 없음)'],
      e1: [1, 'mat', install('wingArm', 0, 1)] as Item,
      e2: [4, 'mat', att('wingNail', 'wingWheel', 'wingArm')] as Item,
      role: 'wing',
      T: 39,
      bench: ['mat', ['wingArm', 'wingFan', 'umbrella']] as const,
    },
    {
      id: 'O2_17',
      items: put(drop(MAIN_B_ITEMS, [1, 'maknae'], [3, 'maknae']), [3, 'maknae', att('jawNail', 'jawWheel', 'headHinge')]),
      fail: '20박 MISSED_BUS maknae',
      lead: ['maknae', 1, '턱 8박(●) 교대 실패 — 두 곳을 함께 고치기: 1박에 막내가 빨래집게를 2레일·1열에 설치(그 박 빈 칸에 넣기) · 3박 못 연결 작동기를 빨래집게로 바꾸기(지금 머리 경첩) — 그러면 8박 턱 교대 성공(다시 계산해 확인) (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐) (그러면 인사 1회·이른 인사 0회가 됨 — 계산해 봄)'],
      cause: ['maknae', 8, '8박 막내 교대 실패 — 턱: 장치 그림자 q1 IoU 0.00 < 0.80, 장치 그림자 q3 IoU 0.00 < 0.80 · 턱 창 안에 설치된 장치 없음(막내 작업대의 빨래집게·턱 부채 설치 예약 없음)'],
      e1: [1, 'maknae', install('clamp', 1, 0)] as Item,
      e2: [3, 'maknae', att('jawNail', 'jawWheel', 'clamp')] as Item,
      role: 'jaw',
      T: 8,
      bench: ['maknae', ['clamp', 'jawFan']] as const,
    },
  ] as const;
  /** 원인 줄 창 사실의 참: T 박 시작 상태(states[T−1])에서 그 장치들이 모두 그 배우 작업대에 남고(설치되지 않음) 무대에 없으며, 계획에 그 장치 설치 항목이 없고, 그 교대의 장치 IoU 가 모두 0 */
  const benchFact = (items: Item[], T: number, role: string, actor: string, tools: readonly string[]) => {
    const r = run(items);
    const st = r.states[T - 1]!;
    return {
      onBench: tools.filter((t) => (st.workbench[actor] ?? []).includes(t as never)),
      onStage: tools.filter((t) => !!st.actuators[t as never]),
      planned: items.filter(([, , x]) => x.type === 'install' && tools.includes((x as { tool: string }).tool)).length,
      iou: ho(r, T, role)!.deviceIoU,
    };
  };
  for (const c of V4) {
    it(`D6-t (15단계 V4) ${c.id}: ${c.fail} — 첫 고칠 것 [${c.lead[0]}, ${c.lead[1]}] '${c.lead[2].slice(0, 50)}…'(같은 배우 — 함께 고칠 것 없음), 원인 줄 끝 '…창 안에 설치된 장치 없음(…설치 예약 없음)'(사실대로) — 설치만·연결만은 ${c.T}박 교대 실패, 둘 다면 교대 성공·교대 잃음 0·처음부터 끝까지 성공(인사 1·이른 0)`, () => {
      const p = panel([...c.items]);
      expect(firstText(run([...c.items]))).toBe(c.fail);
      expect([p.fixes[0]!.actorId, p.fixes[0]!.beat, p.fixes[0]!.text], p.seen).toEqual([...c.lead]);
      expect(p.all.filter((l) => l.text.startsWith('함께 고칠 것(')), p.seen).toEqual([]);
      expect(p.lines.some((l) => l.kind === 'cause' && l.actorId === c.cause[0] && l.beat === c.cause[1] && l.text === c.cause[2]), p.seen).toBe(true);
      expect(benchFact([...c.items], c.T, c.role, c.bench[0], c.bench[1])).toEqual({ onBench: [...c.bench[1]], onStage: [], planned: 0, iou: [0, 0] });
      const a = run([...c.items]);
      const both = run(put(put([...c.items], c.e1), c.e2));
      const one = run(put([...c.items], c.e1));
      const two = run(put([...c.items], c.e2));
      expect([ho(a, c.T, c.role)?.ok, ho(both, c.T, c.role)?.ok, ho(one, c.T, c.role)?.ok, ho(two, c.T, c.role)?.ok], c.id).toEqual([false, true, false, false]);
      expect(act(two, c.e2[0], c.e2[1]), '연결만 — 그 박에 장치가 무대에 없음').toBe('NO_SUCH_ACTUATOR');
      if (c.id === 'O2_4') expect([act(a, 9, 'mat'), act(both, 9, 'mat')], "꼬리 '(그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐)'").toEqual(['ACTUATOR_ALREADY_LINKED', 'ok']);
      expect(lostHandovers(a, both)).toEqual([]);
      expect([both.outcome.success, ...bows(both)], firstText(both)).toEqual([true, 1, 0]);
    });
  }
  //  O2_11(역할 몫 연결 자체가 인사 래치로 바뀜 — 엔진이 찾지 못하는 꼴, 엔진 보고 §5): 첫 고칠 것은 14단계 그대로, 원인 줄 끝 사실만 — 사실은 참.
  //  (1회차에는 O2_4 도 여기 있었으나 15단계 보완 Q 96 에서 묶음이 섬 — 위 V4 배열)
  it("D6-t (15단계 V4) O2_11 사실만: 원인 줄 끝 '· 날개 창 안에 설치된 장치 없음(맏이 작업대의 날개 회전팔·날개 부채·큰 우산 설치 예약 없음)' — 39박 시작에 세 장치가 맏이 작업대에 남고 무대·계획에 없으며 장치 IoU 0·0(사실대로), 묶음 줄 없음(기본 Q 96 에서도)", () => {
    const WING_FACT = '39박 맏이 교대 실패 — 날개: 장치 그림자 q0 IoU 0.00 < 0.80, 장치 그림자 q1 IoU 0.00 < 0.80 · 날개 창 안에 설치된 장치 없음(맏이 작업대의 날개 회전팔·날개 부채·큰 우산 설치 예약 없음)';
    const items = put(drop(SOL('main-early-double-yawn'), [1, 'mat'], [4, 'mat']), [4, 'mat', LATCH]);
    const p = panel(items);
    expect(`${p.f.beat}박 ${p.f.reason}`).toBe('45박 MISSED_BUS');
    expect(p.lines.some((l) => l.kind === 'cause' && l.beat === 39 && l.actorId === 'mat' && l.text === WING_FACT), p.seen).toBe(true);
    expect(p.all.some((l) => /두 곳을 함께 고치기/.test(l.text)), p.seen).toBe(false);
    expect(benchFact(items, 39, 'wing', 'mat', ['wingArm', 'wingFan', 'umbrella'])).toEqual({ onBench: ['wingArm', 'wingFan', 'umbrella'], onStage: [], planned: 0, iou: [0, 0] });
  });
  it("D6-t (15단계 보완 Q 96) O2_4: 묶음 몫 80(1회차 값)이면 묶음 없이 원인 줄 사실만 — 96(기본)이면 설치 넣기 묶음이 첫 고칠 것(필요 Q 82.0)", () => {
    const items = put(drop(SOL('main-deadline-exact'), [1, 'mat'], [4, 'mat']), [4, 'mat', att('wingNail', 'jawWheel', 'headHinge')]);
    const q80 = panel(items, undefined, 80);
    expect(q80.all.some((l) => /두 곳을 함께 고치기/.test(l.text)), q80.seen).toBe(false);
    expect(q80.lines.some((l) => l.kind === 'cause' && l.beat === 39 && / · 날개 창 안에 설치된 장치 없음\(/.test(l.text)), q80.seen).toBe(true);
    const q96 = panel(items);
    expect([q96.fixes[0]!.actorId, q96.fixes[0]!.beat, /^날개 39박\(●\) 교대 실패 — 두 곳을 함께 고치기: 1박에 맏이가 날개 회전팔을/.test(q96.fixes[0]!.text)], q96.seen).toEqual(['mat', 1, true]);
  });

  // ── V5 (O-83·검토관 topGap 5): G7 한도 표지 힌트가 짚은 빼기가 원래 성공하던 교대를 잃게 하면 명령 없는 사실 단서 '…{b}박 조정을 빼면 {H}박 {부위} 교대를 잃음(계산해 봄)' ──
  //  OO44 3단계(처방 따라하기 14단계 D 결과 — 2단계 묶음이 바꾼 24박 조정)·W2_2 2단계(검토관 corpus14c). tune 은 주기·위상 절대값이라 '그 전 값'으로 되돌려도 빼기와 박 시작 상태가 같다.
  //  15단계 보완 [결함 2 — 되살리기 묶음 blameRestorePair]: V5 가 계산한 빼기 + 잃은 교대를 되살리는 편집 하나를 묶음 몫으로 찾아 패널 박까지 실패 없음이 확인되면 첫 고칠 것(N2 틀),
  //  V5 사실 단서는 그다음 고칠 것. W2_2s2 = 4박 쌍못 동력원을 턱 바퀴로(날개 장치가 날개 바퀴 조정에 기대지 않음 — 고정물 RESTORE_CASES why) + 33박 조정 빼기. OO44s3 는 2단계 후보 안에 없어 V5 단서 그대로.
  const V5_HEAD = '턱 장치는 필수 박(●)마다 움직이고 빈 박(○)엔 그 자세를 지켜야 함 — ';
  const V5 = [
    {
      id: 'OO44s3',
      items: put(MAIN_A_ITEMS, [4, 'mat', att('wingCam', 'jawWheel', 'wingArm')], [5, 'mat', tune('wingWheel', 4, 0)], [24, 'dul', tune('jawWheel', 4, 2)]),
      hint: ['dul', 24, `${V5_HEAD}24박 조정을 빼면 39박 날개 교대를 잃음(계산해 봄) — 바퀴 주기·위상을 다시 맞추기(필수 박 동작이 빠지지 않게) (다시 계산 한도를 넘어 고칠 행동을 확인하지 못함 — 26박 앞 장치 행동들을 함께 확인)`],
      key: [24, 'dul'] as [number, string],
      prev: tune('jawWheel', 4, 0),
      pair: null,
    },
    {
      id: 'W2_2s2',
      items: put(SOL('main-flap-wing'), [2, 'maknae', att('jawCam', 'wingWheel', 'clamp')], [3, 'maknae', tune('jawWheel', 4, 2)], [7, 'maknae', { type: 'start', wheel: 'wingWheel' }]),
      hint: ['mat', 33, `${V5_HEAD}33박 조정을 빼면 39박 날개 교대를 잃음(계산해 봄) — 바퀴 주기·위상을 다시 맞추기(필수 박 동작이 빠지지 않게) (다시 계산 한도를 넘어 고칠 행동을 확인하지 못함 — 34박 앞 장치 행동들을 함께 확인)`],
      key: [33, 'mat'] as [number, string],
      prev: tune('wingWheel', 2, 0),
      pair: {
        lead: ['mat', 4, `${V5_HEAD}두 곳을 함께 고치기: 4박 쌍못 연결 바퀴를 턱 바퀴로 바꾸기(지금 날개 바퀴) · 33박 조정을 빼기 — 그러면 39박 날개 교대 성공 · 44박까지 실패 없음(다시 계산해 확인)`],
        restore: [4, 'mat', att('wingNail', 'jawWheel', 'wingArm')] as Item,
      },
    },
  ] as const;
  for (const c of V5) {
    it(`D6-t (15단계 V5${c.pair ? '·보완 되살리기 묶음' : ''}) ${c.id}: 44박 턱 퇴장 뒤 큐 — ${c.pair ? `첫 고칠 것 [${c.pair.lead[0]}, ${c.pair.lead[1]}] 되살리기 묶음 '…두 곳을 함께 고치기: 4박 쌍못 연결 바퀴를 턱 바퀴로 바꾸기 · 33박 조정을 빼기 — 그러면 39박 날개 교대 성공 · 44박까지 실패 없음(다시 계산해 확인)', 그다음 고칠 것` : '첫 고칠 것'} [${c.hint[0]}, ${c.hint[1]}] '…${c.key[0]}박 조정을 빼면 39박 날개 교대를 잃음(계산해 봄) — …'(14단계 '…빼거나 …(… 그 전 값 …)' 없음) — 그 조정을 빼면(그 전 값이어도) 원래 성공하던 39박 날개 교대 실패(사실대로)${c.pair ? ', 묶음대로 따르면 39박 교대·44박까지 실패 0·처음부터 끝까지 성공(인사 1·이른 0), 빼기만은 45박 막차 놓침·바꾸기만은 44박 턱 큐' : ''}`, () => {
      const p = panel([...c.items]);
      expect(`${p.f.beat}박 ${p.f.reason} ${p.f.roleId}`).toBe('44박 POST_EXIT_CUE jaw');
      const want = c.pair ? [[...c.pair.lead], [...c.hint]] : [[...c.hint]];
      expect(p.fixes.slice(0, want.length).map((l) => [l.actorId, l.beat, l.text]), p.seen).toEqual(want);
      expect(diagReadyText(p.lines)).toBe(`고칠 것: ${want[0]![2]}`);
      expect(p.all.some((l) => /조정을 빼거나|그 전 값/.test(l.text)), p.seen).toBe(false);
      expect(p.all.some((l) => l.text.startsWith('함께 고칠 것(')), '같은 배우 — 함께 고칠 것 줄 없음').toBe(false);
      const a = run([...c.items]);
      const noKey = run(drop([...c.items], c.key));
      const prev = run(put([...c.items], [c.key[0], c.key[1], c.prev]));
      expect([ho(a, 39, 'wing')?.ok, ho(noKey, 39, 'wing')?.ok, ho(prev, 39, 'wing')?.ok]).toEqual([true, false, false]);
      expect(firstText(noKey)).toBe('45박 MISSED_BUS mat');
      if (c.pair) {
        const both = run(put(drop([...c.items], c.key), c.pair.restore));
        const only = run(put([...c.items], c.pair.restore));
        expect([ho(both, 39, 'wing')?.ok, both.reports.slice(0, 44).every((r) => r.failures.length === 0)], '단정: 39박 날개 교대 성공 · 44박까지 실패 없음').toEqual([true, true]);
        expect(lostHandovers(a, both)).toEqual([]);
        expect([both.outcome.success, ...bows(both)], firstText(both)).toEqual([true, 1, 0]);
        expect(firstText(only)).toBe('44박 POST_EXIT_CUE jaw');
        // 묶음 몫 경계(diagnose.test 와 같은 값): 73 이면 잔여 확인이 끊겨 처방하지 않음 — V5 사실 단서가 첫 고칠 것
        const q73 = panel([...c.items], undefined, 73);
        expect([q73.fixes[0]!.actorId, q73.fixes[0]!.beat, q73.fixes[0]!.text], q73.seen).toEqual([...c.hint]);
      }
    });
  }

  // ── 15단계 보완 [결함 1 — Q 96]: 1회차 Q 80 에서 잃었던 14단계 묶음 다섯(필요 Q 81~93.75 — 새 눈금)이 다시 첫 고칠 것. 계획은 tests/fixtures/blamePlans.ts Q15_LOST_CASES 와 같은 편집을
  //  해법에서 다시 적음(손 셈은 그 why) — 두 편집을 함께 따르면 그 교대 성공(처음부터), 하나씩은 그 교대 실패, Q 80 이면 묶음 없음 ──
  const Q96 = [
    {
      id: 'OO37',
      items: put(MAIN_A_ITEMS, [4, 'mat', att('wingNail', 'jawWheel', 'wingArm')], [5, 'mat', tune('wingWheel', 8, 5)]),
      lead: ['mat', 4, '날개 39박(●) 교대 실패 — 두 곳을 함께 고치기: 4박 쌍못 연결 바퀴를 날개 바퀴로 바꾸기(지금 턱 바퀴) · 5박 조정을 주기 4·위상 2로 바꾸기(지금 주기 8·위상 5 — 거부됨: 허용 주기: 2·4) — 그러면 39박 날개 교대 성공(다시 계산해 확인)'],
      e1: [4, 'mat', att('wingNail', 'wingWheel', 'wingArm')] as Item,
      e2: [5, 'mat', tune('wingWheel', 4, 2)] as Item,
      T: 39,
      next: [true, 1, 0],
    },
    {
      id: 'W2_30',
      items: put(SOL('main-run-straight'), [1, 'mat', install('wingArm', 1, 0)], [4, 'mat', att('wingNail', 'jawWheel', 'headHinge')]),
      lead: ['mat', 1, '날개 39박(●) 교대 실패 — 두 곳을 함께 고치기: 1박 날개 회전팔 설치 칸을 1레일·2열로 바꾸기(지금 2레일·1열 — 거부됨: 2레일·1열에 이미 장치가 있음) · 4박 쌍못 연결 작동기를 날개 회전팔로·바퀴를 날개 바퀴로 바꾸기(지금 머리 경첩·턱 바퀴) — 그러면 39박 날개 교대 성공(다시 계산해 확인) (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐) (그러면 인사 1회·이른 인사 0회가 됨 — 계산해 봄)'],
      e1: [1, 'mat', install('wingArm', 0, 1)] as Item,
      e2: [4, 'mat', att('wingNail', 'wingWheel', 'wingArm')] as Item,
      T: 39,
      next: [true, 1, 0],
    },
    {
      id: 'O2_48',
      items: put(drop(MAIN_B_ITEMS, [1, 'mat']), [5, 'mat', tune('wingWheel', 4, 0)]),
      lead: ['mat', 1, '날개 31박(●) 교대 실패 — 두 곳을 함께 고치기: 1박에 맏이가 날개 부채를 3레일·2열에 설치(그 박 빈 칸에 넣기) · 5박 조정을 주기 4·위상 2로 바꾸기(지금 주기 4·위상 0) — 그러면 31박 날개 교대 성공(다시 계산해 확인)'],
      e1: [1, 'mat', install('wingFan', 2, 1)] as Item,
      e2: [5, 'mat', tune('wingWheel', 4, 2)] as Item,
      T: 31,
      next: [true, 1, 0],
    },
    {
      id: 'T3_40',
      items: put(drop(MAIN_A_ITEMS, [4, 'mat']), [5, 'mat', tune('wingWheel', 8, 6)], [9, 'mat', att('wingCam', 'jawWheel', 'headHinge')]),
      lead: ['mat', 5, '날개 39박(●) 교대 실패 — 두 곳을 함께 고치기: 5박 조정을 주기 4·위상 2로 바꾸기(지금 주기 8·위상 6 — 거부됨: 허용 주기: 2·4) · 9박 날개 캠 연결 작동기를 날개 회전팔로·바퀴를 날개 바퀴로 바꾸기(지금 머리 경첩·턱 바퀴) — 그러면 39박 날개 교대 성공(다시 계산해 확인) (그러면 인사 0회·이른 인사 0회가 됨 — 계산해 봄)'],
      e1: [5, 'mat', tune('wingWheel', 4, 2)] as Item,
      e2: [9, 'mat', att('wingCam', 'wingWheel', 'wingArm')] as Item,
      T: 39,
      next: [false, 0, 0],
    },
    {
      id: 'D_2s2',
      items: put(drop(SOL('main-rest-walk'), [1, 'mat']), [5, 'mat', tune('wingWheel', 4, 3)]),
      lead: ['mat', 1, '날개 39박(●) 교대 실패 — 두 곳을 함께 고치기: 1박에 맏이가 날개 회전팔을 1레일·2열에 설치(그 박 빈 칸에 넣기) · 5박 조정을 주기 4·위상 2로 바꾸기(지금 주기 4·위상 3) — 그러면 39박 날개 교대 성공(다시 계산해 확인)'],
      e1: [1, 'mat', install('wingArm', 0, 1)] as Item,
      e2: [5, 'mat', tune('wingWheel', 4, 2)] as Item,
      T: 39,
      next: [true, 1, 0],
    },
  ] as const;
  for (const c of Q96) {
    it(`D6-t (15단계 보완 Q 96) ${c.id}: 45박 맏이 막차 놓침 — 첫 고칠 것 [맏이, ${c.lead[1]}] '${c.lead[2].slice(0, 46)}…'(같은 배우 — 함께 고칠 것 없음) — 두 편집을 함께 따르면 ${c.T}박 날개 교대 성공·교대 잃음 0·처음부터 ${c.next[0] ? '끝까지 성공(인사 1·이른 0)' : '110박 인사 실패만 남음(밝힌 인사 0·0 — 래치 자리를 캠이 씀, 연쇄 다음 단계)'}, 하나씩은 ${c.T}박 교대 실패, 묶음 몫 80 이면 묶음 없음`, () => {
      const p = panel([...c.items]);
      expect(`${p.f.beat}박 ${p.f.reason} ${p.f.actorId}`).toBe('45박 MISSED_BUS mat');
      expect([p.fixes[0]!.actorId, p.fixes[0]!.beat, p.fixes[0]!.text], p.seen).toEqual([...c.lead]);
      expect(diagReadyText(p.lines)).toBe(`고칠 것: ${c.lead[2]}`);
      expect(p.all.some((l) => l.text.startsWith('함께 고칠 것(')), p.seen).toBe(false);
      const q80 = panel([...c.items], undefined, 80);
      expect(q80.all.some((l) => /두 곳을 함께 고치기/.test(l.text)), q80.seen).toBe(false);
      const a = run([...c.items]);
      const both = run(put(put([...c.items], c.e1), c.e2));
      const one = run(put([...c.items], c.e1));
      const two = run(put([...c.items], c.e2));
      expect([ho(a, c.T, 'wing')?.ok, ho(both, c.T, 'wing')?.ok, ho(one, c.T, 'wing')?.ok, ho(two, c.T, 'wing')?.ok], c.id).toEqual([false, true, false, false]);
      expect(lostHandovers(a, both)).toEqual([]);
      expect([both.outcome.success, ...bows(both)], firstText(both)).toEqual([...c.next]);
      if (c.id === 'W2_30') expect([act(a, 9, 'mat'), act(both, 9, 'mat')], "꼬리 '(그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐)'").toEqual(['ACTUATOR_ALREADY_LINKED', 'ok']);
      if (c.id === 'T3_40') expect(firstText(both), '45박 막차 놓침은 풀리고 110박 인사 실패만').toBe('110박 BOW');
    });
  }

  // ── V6 (O-82): '함께 고칠 것' 줄은 화면에서 첫 고칠 것 바로 다음(diagDisplayOrder — 낭독은 첫 고칠 것 그대로) ──
  it("D6-t (15단계 V6) YY42 3단계·M5: diagDisplayOrder 는 첫 고칠 것 → 함께 고칠 것 → 원인들 → 나머지 고칠 것, 낭독은 '고칠 것: {첫 고칠 것}', 줄 수 보존", () => {
    const YY42S3 = put(SOL('main-flap-wing'), [2, 'maknae', att('jawCam', 'wingWheel', 'wingArm')], [4, 'mat', att('bowLatch', 'wingWheel', 'wingArm')], [7, 'maknae', att('jawNail', 'jawWheel', 'clamp')]);
    const M5 = put(MAIN_B_ITEMS, [6, 'maknae', att('jawNail', 'wingWheel', 'headHinge')], [8, 'dul', att('tailNail', 'jawWheel', 'headHinge')]);
    for (const [items, lead, partner] of [
      [YY42S3, ['maknae', 2], ['mat', 4]],
      [M5, ['maknae', 6], ['dul', 8]],
    ] as const) {
      const p = panel([...items]);
      const ord = diagDisplayOrder(p.lines);
      expect([...ord].sort((x, y) => x - y)).toEqual(p.lines.map((_, i) => i));
      const shown = ord.map((i) => p.lines[i]!);
      expect([shown[0]!.kind, shown[0]!.actorId, shown[0]!.beat], p.seen).toEqual(['fix', ...lead]);
      expect([shown[1]!.kind, shown[1]!.actorId, shown[1]!.beat, shown[1]!.text.startsWith('함께 고칠 것(')], p.seen).toEqual(['fix', ...partner, true]);
      expect(shown[2]!.kind).toBe('cause');
      expect(diagReadyText(p.lines)).toBe(`고칠 것: ${shown[0]!.text}`);
    }
  });
});

/**
 * 재검수 RV8(1864b0b 외부 재검수 '진단에서 연결과 신호 수신을 혼동' — 검수 stopped-signal.mjs): 인사 래치 연결 예약이 없는 110박 인사 실패 패널의 래치 줄은
 * 머리 경첩에 걸린 연결(계획 사실)과 105박 커튼콜에 그 연결이 실제로 신호를 주는지를 가른다. 기대는 엔진 기록만으로 만든다(진단 코드를 쓰지 않음 —
 * 계획은 테스트 안에 다시 적음): 커튼콜 박 시작 상태(구조 진행 states[104])의 머리 경첩 신호·그 바퀴 running, 판정 보고서 105박 events·세부 자세 머리 분류,
 * 마지막으로 가동 → 멈춤이 된 박과 그 박 보고서의 받아들여진 정지.
 */
describe('D6 (재검수 RV8) 인사 실패 래치 줄의 신호 수신은 엔진 기록과 같다 — 멈춘 바퀴·가동 안 된 바퀴엔 \'신호를 받음\'이 없고, 받음이라 쓰면 그 박 바퀴가 가동 중', () => {
  const MAIN = getLevel('main');
  const C = MAIN.bow!.cueBeat;
  const att = (tool: string, source: string, actuator: string): Action => ({ type: 'attach', tool, source, actuator });
  /** 엔진 기록과 110박 BOW 항목 줄 */
  const record = (items: Item[]) => {
    const plan = planOf('main', items);
    const full = simulate(MAIN, plan);
    const struct = simulate(MAIN, plan, { judge: false });
    const f = full.reports[MAIN.totalBeats - 1]!.failures.find((x) => x.reason === 'BOW')!;
    clearBlameCache();
    const lines = diagnoseFailure(MAIN, f, { reports: full.reports, struct, plan, issues: planIssues(MAIN, plan) });
    const sig = Object.values(struct.states[C - 1]!.signals).find((s) => s.actuatorId === 'headHinge') ?? null;
    const w = sig ? struct.states[C - 1]!.wheels[sig.sourceId] : undefined;
    // 마지막으로 가동 → 멈춤이 된 박(그 박 끝 효력)과 그 박에 받아들여진 그 바퀴 정지의 배우(엔진 보고서)
    let stopBeat: number | null = null;
    if (sig && w)
      for (let b = C - 1; b >= 1 && stopBeat === null; b--) if (struct.states[b - 1]!.wheels[sig.sourceId]!.running && !struct.states[b]!.wheels[sig.sourceId]!.running) stopBeat = b;
    const stopper = stopBeat === null ? null : struct.reports[stopBeat - 1]!.actions.find((a) => a.ok && !a.auto && a.action.type === 'stop' && a.action.wheel === sig!.sourceId)?.actorId ?? null;
    const rep = full.reports[C - 1]!;
    return {
      plan,
      full,
      lines,
      latch: lines.find((l) => l.kind === 'cause' && l.text.startsWith('인사 래치 연결 예약이 없음'))?.text ?? null,
      sig,
      running: w ? w.running : null,
      ever: sig && w ? struct.states.slice(0, C).some((s) => s.wheels[sig.sourceId]!.running) : null,
      stopBeat,
      stopper,
      events: rep.events,
      cls: rep.subposes.map((sp) => sp.bowClass).join(''),
      bowStage: struct.states[C - 1]!.actuators.headHinge?.bowStage ?? 0,
    };
  };
  const NAME: Record<string, string> = { maknae: '막내', dul: '둘째', mat: '맏이' };

  it("D6-RV8 검수 stopped-signal.mjs 계획(해법 B + 9박 맏이 쌍못 턱 바퀴→머리 경첩 + 12박 맏이 턱 바퀴 정지): 엔진 기록 105박 턱 바퀴 멈춤(12박 맏이 정지)·이벤트 0·머리 N·N·N·N·창 안 0·이른 1 — 래치 줄은 '…턱 바퀴에 이어져 있지만 턱 바퀴가 12박 맏이의 정지로 멈춰 있어 신호가 오지 않음'(1864b0b '…턱 바퀴 신호를 받음'), 처방 줄은 그대로", () => {
    const items = editItems(MAIN_B_ITEMS, [[9, 'mat']], [
      [9, 'mat', att('wingNail', 'jawWheel', 'headHinge')],
      [12, 'mat', { type: 'stop', wheel: 'jawWheel' }],
    ]);
    const r = record(items);
    expect(planIssues(MAIN, r.plan)).toEqual([]);
    expect([r.sig?.toolId, r.sig?.sourceId, r.sig?.attachedAtBeat, r.running, r.ever, r.stopBeat, r.stopper, r.events, r.cls, r.bowStage]).toEqual(['wingNail', 'jawWheel', 9, false, true, 12, 'mat', [], 'NNNN', 0]);
    expect([r.full.outcome.bowCount, r.full.outcome.earlyBows]).toEqual([0, 1]);
    expect(r.latch).toBe(`인사 래치 연결 예약이 없음 — ${C}박 커튼콜에 머리 경첩은 9박 맏이의 쌍못 연결로 턱 바퀴에 이어져 있지만 턱 바퀴가 ${r.stopBeat}박 ${NAME[r.stopper!]}의 정지로 멈춰 있어 신호가 오지 않음`);
    expect(r.lines.some((l) => l.text.includes('신호를 받음'))).toBe(false);
    // 처방 줄(R-5.5 연결 사실 — 팀장 결정으로 그대로)과 판정 관측 줄
    expect(r.lines.map((l) => [l.kind, l.actorId, l.beat, l.text]).slice(1)).toEqual([
      ['cause', null, 105, '인사 판정: 103~110박 창 안 인사 0회 · 이른 인사 1회(12박 시작) — 105박 커튼콜에 머리가 숙여지지 않음(세부 자세 1~4 머리 모두 안 숙임)'],
      ['fix', 'mat', 9, '9박 맏이의 쌍못 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 걸 수 없음 — 그 연결을 래치로 바꾸기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)'],
    ]);
  });

  it("D6-RV8 일치 여섯 계획(멈춘 바퀴·가동 안 된 바퀴·가동 중 못 발화(RV3)·가동 중 못 자리 어긋남(K5 LOST)·캠(K5 REJECT)·신호 없음(main-no-latch)): '신호를 받음'은 105박 시작에 그 바퀴가 가동 중일 때만, '멈춰 있어'·'가동되지 않아'는 바퀴가 멈췄을 때만(멈춘 박·배우 = 엔진 보고서), '신호가 오지 않음'이면 105박 머리 네 자세가 한 분류·이벤트 0", () => {
    const cases: Array<[string, Item[], string]> = [
      ['멈춘 바퀴', editItems(MAIN_B_ITEMS, [[9, 'mat']], [[9, 'mat', att('wingNail', 'jawWheel', 'headHinge')], [12, 'mat', { type: 'stop', wheel: 'jawWheel' }]]), 'stopped'],
      ['가동 안 된 바퀴', editItems(MAIN_B_ITEMS, [[5, 'maknae'], [9, 'mat']], [[9, 'mat', att('wingNail', 'jawWheel', 'headHinge')]]), 'idle'],
      ['가동 중 못 발화(RV3)', editItems(MAIN_B_ITEMS, [[9, 'mat']], [[9, 'mat', att('wingNail', 'jawWheel', 'headHinge')], [12, 'mat', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 3 }]]), 'fires'],
      [
        '가동 중 못 자리 어긋남(K5 LOST)',
        editItems(MAIN_B_ITEMS, [[9, 'mat'], [6, 'dul'], [15, 'dul']], [
          [9, 'mat', att('wingNail', 'wingWheel', 'headHinge')],
          [12, 'mat', att('wingNail', 'wingWheel', 'tailFan')],
          [14, 'dul', att('tailCam', 'tailWheel', 'tailFan')],
          [17, 'dul', { type: 'handover' }],
        ]),
        'quiet',
      ],
      ['캠(K5 REJECT)', editItems(MAIN_A_ITEMS, [[9, 'mat']], [[7, 'maknae', att('jawCam', 'wingWheel', 'headHinge')]]), 'fires'],
      ['신호 없음(main-no-latch)', editItems(MAIN_A_ITEMS, [[9, 'mat']]), 'none'],
    ];
    const seen: string[] = [];
    for (const [label, items, want] of cases) {
      const r = record(items);
      const t = r.latch ?? '';
      const kind = !r.sig ? 'none' : t.endsWith('신호를 받음') ? 'fires' : t.includes('멈춰 있어') ? 'stopped' : t.includes('가동되지 않아') ? 'idle' : t.includes('가동 중이지만') ? 'quiet' : '?';
      seen.push(`${label}: ${kind} 「${t}」 바퀴 ${r.running} 이벤트 ${r.events.length} 머리 ${r.cls}`);
      expect(kind, seen.join('\n')).toBe(want);
      if (kind === 'none') expect(t).toBe(`인사 래치 연결 예약이 없음 — ${C}박 커튼콜에 머리 경첩에 걸린 신호가 없음`);
      if (kind === 'fires') expect(r.running, seen.join('\n')).toBe(true);
      if (kind === 'stopped') {
        expect([r.running, r.stopBeat !== null], seen.join('\n')).toEqual([false, true]);
        expect(t).toContain(`${r.stopBeat}박 ${NAME[r.stopper!]}의 정지로 멈춰 있어 신호가 오지 않음`);
      }
      if (kind === 'idle') expect([r.running, r.ever], seen.join('\n')).toEqual([false, false]);
      if (kind === 'quiet') expect(r.running, seen.join('\n')).toBe(true);
      if (kind === 'stopped' || kind === 'idle' || kind === 'quiet') {
        // 신호가 오지 않으면 그 박에 머리 경첩은 걸쇠대로 제자리(인사 2단계 복귀 중이 아님) — 네 자세가 한 분류·발화 이벤트 없음
        expect([r.bowStage, new Set(r.cls).size, r.events.filter((e) => e.includes('머리 경첩')).length], seen.join('\n')).toEqual([0, 1, 0]);
        expect(t.includes('신호를 받음')).toBe(false);
      }
    }
  });
});
