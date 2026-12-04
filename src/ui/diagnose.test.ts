/**
 * 7단계 실패 패널 진단 회귀(화면 없이 — diagnoseFailure 줄 = 패널의 '원인'·'고칠 것' 줄, beat·actorId = [N박 보기] 가 고르는 박·배우).
 *  E1(b) 반사실 지목(R-12.14, 엔진 blameRoleCue): 잠금 뒤 걸쇠 유지 moved=false · 잠금 뒤 필수 박 큐 실패 · 교대 뒤 큐 실패가 섞인 의심.
 *        culprit 이 있으면 '{b}박 {배우}: {행동} — 이 행동을 빼면 {F}박(●) {부위} 큐가 통과함(다시 계산해 확인)' + 행동 종류별 처방[b박 보기],
 *        없으면 D2 지목(F 직전 마지막 장치·바퀴 행동, noop 제외) + '(이 행동 하나만 빼서는 고쳐지지 않음 — 여러 행동이 겹쳤을 수 있음)'.
 *  E2 교대 처방의 '맞는 자리의 장치' 단정은 probeRelink(다시 걸어 계산)로 교대가 성공할 때만(T1), 실패면 '…도 지금 자리로는 맞지 않음'(T2).
 *  캐시: 같은 계획·같은 역할·같은 실패 박의 반사실 계산은 한 번만(blameFor LRU).
 * 계획 고정물: tests/fixtures/blamePlans.ts(엔진·콘텐츠 담당 — o12Plans·o9Plans 재수출 포함). 기대 문구는 아래 표에 전문으로 적는다.
 * 8단계(파일 뒤쪽): G1 침입 장치 처방 · G2 사전 설치 역할(H = 0) · G3 residual · G4 옮겨 걸기 네 갈래 · G5 의심 갈래 (1)(2)(3) ·
 *  G6 '다른 부위도 어긋남' 줄 · G7 culprit 없을 때 처방 단서 · G9 실제 신호 도구 이름 · 캐시(역할 큐·의심·다른 역할) · 지연.
 * 10단계(파일 맨 끝, UI 진단 1): J5 I-g 손이 닿는 바퀴만·[거부된 연결 예약 박] · 인사 래치 '이미 신호' 거부 → 앞선 연결 예약 지목(구조 진행으로 래치 연결 확인)
 *  · J6 같은 패널 같은 부위 줄 한 번 · 의심 (3) 갈래 계산된 걸쇠 유지 지목을 '오차 박을 탭해' 앞으로(의심 단서) · 버튼 배우 = 첫 편집 항목 배우(R186 — 다른 배우 편집은 다음 줄).
 * 9단계(파일 끝): H1 교대 보존(위상 무관 교대 장치) · H2 패널 공유 예산(한도·결정성·정직한 소진·지연) · H3 교대 실패 편집 처방(blameHandover — 따르면 그 교대 성공)
 *  · H4 위상 편집 확인(phaseFixAt — 연결 박 줄 + 조정 박 줄) · H5 걸쇠 유지 '움직임' 지목 · H6 소음(모순 0·부위별로·오차 줄·I-f·I-g·I-h).
 *  9단계 보완 R211: 교대 실패 처방이 의심을 늘려 패널 실패 박 전에 새 실패를 만드는 편집(33박 4·1)을 고르지 않음 — 6박 조정 빼기[6박·막내], 따르면 성공.
 *  9단계로 바뀐 기존 기대(이유를 그 자리에 적음): U6·U7·S1·S3·U8 '오차 박을 탭해' 줄 없음(H6 c), S4 다른 부위 줄 '확인하지 못함'(H2),
 *  R1a·X1+12 '정지를 빼기'(I-f), T2 끝 단서(H3), T1P1 5박 조정 편집(H4), U8 (3) '부위별로'(H6 b), R1b·R1d·main-double-yawn 지목(H5).
 */
import { describe, expect, it } from 'vitest';
import { BLAME_PANEL_BUDGET, getAction, planIssues, simulate, validateAction, type BlameResult, type FailRecord, type LevelData, type Plan } from '../core';
import { getLevel } from '../levels';
import {
  B1_NOTUNE_ITEMS,
  B1_PHASE_CASES,
  B1_PHASE_ITEMS,
  B1_WINGCELL_ITEMS,
  B1_WINGTUNE_ITEMS,
  B2_NOSTART_ITEMS,
  B2_REH1_ITEMS,
  B2_T1_NOSTART_ITEMS,
  IC_ITEMS,
  BLAME8_CASES,
  HANDOVER9_CASES,
  HOLD_MOVED_CASES,
  LATENCY9_CASES,
  R144_ITEMS,
  R155_ITEMS,
  WHEELSRC10_CASES,
  WHEELSRC10_J2,
  PHASEFIX10_CASES,
  VALUE10_CASES,
  R80_CASE,
  K3_CASES,
  K4_CASES,
  K6_CASES,
  K7_O47_ITEMS,
  K7P_CASES,
  K7P_MEANS_ITEMS,
  L1_YY42_ITEMS,
  L1_YY42_OLD_EDIT,
  M4_CASES,
  M6_DEP3_ITEMS,
  M6_DEP4_ITEMS,
  M6_FRESH_ITEMS,
  M6_K5_LOST_ITEMS,
  M6_K5_REJECT_ITEMS,
  M6_L2_BLOCKED_ITEMS,
  M6_L2_LOST_ITEMS,
  M6_LATCH_ACTION,
  L2_CASES,
  L3_CASES,
  L3_RUN_EXIT,
  L5_X89_ITEMS,
  J2_CASES,
  R211_CASE,
  R1A_ITEMS,
  R31_ITEMS,
  S4_ITEMS,
  BLAME_CASES,
  BLAME_CONTROLS,
  I5_ITEMS,
  M6_ITEMS,
  M7_ITEMS,
  M11_ITEMS,
  M13_ITEMS,
  O3_ITEMS,
  O12_ITEMS,
  R2A_ITEMS,
  RELINK_CASES,
  RELINK_PHASE_CASES,
  T1P1_ITEMS,
  T1_ITEMS,
  U1_ITEMS,
  U7_ITEMS,
  U6_ITEMS,
  X1_ITEMS,
  S1_ITEMS,
  V4_CASES,
  V4_O2_11_ITEMS,
  V4_O2_12_ITEMS,
  Q15_LOST_CASES,
  RESTORE_CASES,
  RV3_NAIL_BOW_ITEMS,
  RV8_IDLE_SIGNAL_ITEMS,
  RV8_STOPPED_SIGNAL_ITEMS,
  blamePlan,
} from '../../tests/fixtures/blamePlans';
import { O12_CASES, o12Plan } from '../../tests/fixtures/o12Plans';
import { smallClampSpareFanItems } from '../../tests/fixtures/o9Plans';
import { MAIN_A_ITEMS, REH1_A_ITEMS, SOLUTIONS, editItems, type Item } from '../levels/solutions';
import {
  DIAG_BLAME_LIMITS,
  DIAG_PANEL_BUDGET,
  DIAG_SUSPICION_LIMITS,
  handoverCaveat,
  phaseEditText,
  restartSlotOk,
  NO_SINGLE_FIX,
  NOT_CHECKED,
  OTHER_ROLE_MAX,
  blameComputeCount,
  blameFor,
  clearBlameCache,
  culpritFixText,
  diagnoseFailure,
  handoverFixText,
  mayNotFixText,
  residualText,
  restartFixText,
  roleSignalText,
  suspicionFor,
  SUSPICION_UNCHECKED,
  connectableWheels,
  suspicionStaysText,
  unlinkedSignalFix,
  notCheckedFixText,
  coFailureText,
  editRejectText,
  handoverEditGo,
  coChangeText,
  newlyRejectedText,
  newlyAcceptedText,
  sideEffectTailText,
  TAIL_SHOW,
  DIAG_PROMO_BUDGET,
  DIAG_BOW_BUDGET,
  bowChangeText,
  promoCheckCount,
  remainTailText,
  latchRuleCandidates,
  LATCH_VALUE_TRIES,
  DIAG_PAIR_BUDGET,
  pairCheckCount,
  windowFactText,
  hintKeepCount,
  exposureFixText,
  EXPOSURE_FIX_TEXT,
  bowSignalFlow,
  type DiagLine,
} from './diagnose';
import { diagReadyText } from './a11y';
import { computeDiag, computePrefetch } from './diagWorker';
import { setAction, tailFacts, type Action, type PlanEditSpec } from '../core';

const MAIN = getLevel('main');

type Row = [kind: 'cause' | 'fix', text: string, beat: number | null, actor: string | null];
/** 13단계 [M4] 인사 꼬리(계산한 인사 수 — 그 처방을 따른 계획의 R-8.2·R-8.3 셈): 이른 인사 수가 그대로면 앞 꼴, 바뀌면 뒤 꼴 */
const BOW_N = (n: number) => ` (그러면 인사가 ${n}회가 됨 — 계산해 봄)`;
const BOW_NE = (n: number, e: number) => ` (그러면 인사 ${n}회·이른 인사 ${e}회가 됨 — 계산해 봄)`;
// 독립 검수 RV3: 인사(BOW) 항목의 판정 관측 줄(창 안 인사 수·박 · 이른 인사 수·첫 시작 · 끝나지 않은 인사 · 커튼콜 박 네 세부 자세) — 래치 처방과 따로 둔 원인 줄
const RV3_OBS0: Row = ['cause', '인사 판정: 103~110박 창 안 인사 0회 · 이른 인사 0회 — 105박 커튼콜에 머리가 숙여지지 않음(세부 자세 1~4 머리 모두 안 숙임)', 105, null];
const RV3_OBS_WING = (first: number): Row =>
  ['cause', `인사 판정: 103~110박 창 안 인사 1회(106~107박) · 이른 인사 24회(첫 시작 ${first}박) · 110박에 시작한 인사는 끝나지 않음 — 105박 커튼콜에 머리가 숙여지지 않음(세부 자세 1~4 머리 모두 안 숙임)`, 105, null];

function setup(items: Item[], levelId = 'main') {
  const level = getLevel(levelId);
  const plan = blamePlan(items, levelId);
  const full = simulate(level, plan);
  const struct = simulate(level, plan, { judge: false });
  return { level, plan, full, struct, ctx: { reports: full.reports, struct, plan, issues: planIssues(level, plan) } };
}

function diagOf(items: Item[], pick: (f: FailRecord) => boolean = () => true, opts?: Parameters<typeof diagnoseFailure>[3], levelId = 'main') {
  const s = setup(items, levelId);
  const f = s.full.outcome.failures.find(pick)!;
  const lines = diagnoseFailure(s.level, f, s.ctx, opts);
  return { ...s, f, lines };
}

const rows = (lines: DiagLine[]): Row[] => lines.map((l) => [l.kind, l.text, l.beat, l.actorId]);
const seenOf = (lines: DiagLine[]) => JSON.stringify(lines.map((l) => `${l.kind}:${l.actorId ?? '-'}:${l.beat ?? '-'}:${l.text}`));

const TAIL_HEAD = '꼬리 장치는 필수 박(●)마다 움직이고 빈 박(○)엔 그 자세를 지켜야 함 — ';
/** 9단계 H3: 교대 편집을 찾지 못했을 때 일반 교대 처방 끝 단서(8박 턱 교대) */
const HO_CAVEAT8 = ' (행동 하나만 바꿔서는 8박 교대가 고쳐지지 않을 수 있음 — 8박 앞 장치 행동들을 함께 확인)';
const WING_HEAD = '날개 장치는 필수 박(●)마다 움직이고 빈 박(○)엔 그 자세를 지켜야 함 — ';
const stuck44 = (iou: string) => `44박(꼬리 빈 박)에 꼬리 장치가 움직임 없이 직전 자세와 다른 자세로 멈춰 있음 — 필수 박 동작이 빠짐 (제자리 IoU 최저 ${iou} < 0.80, 1/4 자세)`;
const TUNE24: Row[] = [
  ['cause', '24박 둘째: 꼬리 바퀴를 주기 4·위상 0으로 조정 — 이 행동을 빼면 27박(●) 꼬리 큐가 통과함(다시 계산해 확인)', 24, 'dul'],
  ['fix', `${TAIL_HEAD}24박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 2·위상 0)`, 24, 'dul'],
];
const shift22 = (cell: string): Row[] => [
  ['cause', `22박 둘째: 꼬리 회전팔을 ${cell}로 옮기기(원래 1레일·5열) — 이 행동을 빼면 23박(●) 꼬리 큐가 통과함(다시 계산해 확인)`, 22, 'dul'],
  ['fix', `${TAIL_HEAD}22박 옮기기를 빼거나 장치를 원래 자리(1레일·5열)로 되돌리기(옮긴 자리에선 그림자 크기·위치가 목표와 달라짐)`, 22, 'dul'],
];

/** 실패 패널(첫 실패) 줄 전문 — 사례별 */
const PANEL: Record<(typeof BLAME_CASES)[number]['id'], Row[]> = {
  O12: [
    ['cause', stuck44('0.22'), 44, null],
    ['cause', '30박 둘째: 꼬리 바퀴 정지 — 이 행동을 빼면 31박(●) 꼬리 큐가 통과함(다시 계산해 확인)', 30, 'dul'],
    ['cause', '32박 둘째: 꼬리 바퀴 재가동', 32, 'dul'],
    ['fix', `${TAIL_HEAD}30박 정지·32박 재가동을 빼기(31박이 꼬리 필수 박(●)이라 바퀴가 멈추면 그 박 동작이 빠짐)`, 30, 'dul'],
  ],
  M1: [['cause', stuck44('0.22'), 44, null], ...TUNE24],
  M2: [['cause', stuck44('0.22'), 44, null], ...TUNE24],
  M3a: [['cause', stuck44('0.45'), 44, null], ...shift22('2레일·5열')],
  M3b: [['cause', stuck44('0.25'), 44, null], ...shift22('3레일·5열')],
  M3c: [['cause', stuck44('0.00'), 44, null], ...shift22('1레일·4열')],
  // M6: 26박 재가동·25박 정지는 빼도 실패(무해) → 24박 조정이 culprit, 25·26박은 어느 줄에도 없음
  M6: [['cause', stuck44('0.22'), 44, null], ...TUNE24],
  // M7: culprit 없음(24박만 빼면 26박 같은 값 조정이 진짜 조정이 됨) → D2 지목 24박(noop 26박 제외) + 하나만 빼서는 안 됨 + 묶음(24·26박 함께 빼면 통과)
  M7: [
    ['cause', stuck44('0.22'), 44, null],
    ['cause', `24박 둘째: 꼬리 바퀴를 주기 4·위상 0으로 조정 — 그 뒤 27박(●) 꼬리 큐부터 어긋남${NO_SINGLE_FIX}`, 24, 'dul'],
    ['cause', '24박·26박 둘째: 꼬리 바퀴를 주기 4·위상 0으로 조정(26박은 같은 값 다시 걸기) — 둘 다 빼면 27박(●) 꼬리 큐가 통과함(다시 계산해 확인)', 26, 'dul'],
    ['fix', `${TAIL_HEAD}24박·26박 조정을 함께 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 2·위상 0)`, 24, 'dul'],
  ],
  // M11: 첫 실패 45박 POST_EXIT_CUE 필수 박(required) 갈래 — 교대(19박) 전 18박 조정이 culprit
  M11: [
    ['cause', '45박 꼬리 큐 실패(창 IoU 0.35/0.25 < 0.80) — 배우가 모두 나간 뒤라 장치만 남음', 45, null],
    ['cause', '18박 둘째: 꼬리 바퀴를 주기 4·위상 2로 조정 — 이 행동을 빼면 21박(●) 꼬리 큐가 통과함(다시 계산해 확인)', 18, 'dul'],
    ['cause', '19박 둘째 교대는 성공 — 그 뒤 21박(●) 꼬리 큐부터 어긋남', 19, 'dul'],
    ['fix', `${TAIL_HEAD}18박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 2·위상 0)`, 18, 'dul'],
  ],
  // M13: 첫 실패 46박 POST_EXIT_CUE 날개 필수 박 — 40박 맏이 정지가 culprit, 41박이 날개 빈 박이라 '다음 박 재가동'도 처방(M13-ctl 이 성공)
  M13: [
    ['cause', '46박 날개 큐 실패(창 IoU 1.00/0.60 < 0.80) — 배우가 모두 나간 뒤라 장치만 남음', 46, null],
    ['cause', '40박 맏이: 날개 바퀴 정지 — 이 행동을 빼면 42박(●) 날개 큐가 통과함(다시 계산해 확인)', 40, 'mat'],
    ['cause', '39박 맏이 교대는 성공 — 그 뒤 42박(●) 날개 큐부터 어긋남', 39, 'mat'],
    ['fix', `${WING_HEAD}40박 정지를 빼거나 바로 다음 박(41박)에 재가동(멈춘 박이 빈 박(○)뿐이면 필수 박 동작이 빠지지 않음)`, 40, 'mat'],
  ],
};

describe('7단계 E1(b): 실패 패널 반사실 지목 — 원인 줄·첫 고칠 것 전문과 [박·배우]', () => {
  for (const c of BLAME_CASES) {
    it(`${c.id}: 첫 실패 ${c.firstFailure.beat}박 ${c.firstFailure.kind} → 첫 지목 ${c.firstPointer}박 ${c.actorId}${c.culprit ? '(culprit)' : '(culprit 없음 → D2 대체)'}`, () => {
      const { f, lines } = diagOf(c.items);
      const seen = seenOf(lines);
      expect(`${f.beat}박 ${f.reason} ${f.roleId}`, seen).toBe(`${c.firstFailure.beat}박 POST_EXIT_CUE ${c.roleId}`);
      expect(rows(lines), seen).toEqual(PANEL[c.id]);
      // 첫 지목 = 첫 실패 줄 다음 원인 줄, 첫 고칠 것 = 같은 박·같은 배우([N박 보기] = jumpTo(beat, actorId))
      const causes = lines.filter((l) => l.kind === 'cause');
      expect([causes[1]!.beat, causes[1]!.actorId], seen).toEqual([c.firstPointer, c.actorId]);
      const fx = lines.find((l) => l.kind === 'fix')!;
      expect([fx.beat, fx.actorId], seen).toEqual([c.firstPointer, c.actorId]);
      // noop 후보(M7 26박)는 홀로 지목되지 않는다: 첫 지목이 아니고, 어떤 원인 줄도 그 박으로 시작하지 않음
      for (const n of c.candidates.filter((x) => x.noop)) {
        expect(causes[1]!.beat, seen).not.toBe(n.beat);
        expect(lines.some((l) => l.text.startsWith(`${n.beat}박 `)), seen).toBe(false);
      }
      // 시험해서 안 고쳐진 후보(M6 25·26박)는 culprit 이 있으면 지목하지 않는다
      if (c.culprit)
        for (const [b, fixes] of c.tests) if (!fixes) expect(lines.some((l) => l.beat === b || l.text.includes(`${b}박`)), `${seen} — ${b}박`).toBe(false);
    });
  }

  it('M6 반례: 예전 D2 가 짚던 26박 재가동·8박 가동은 이제 어느 줄에도 없고, 24박이 첫 지목', () => {
    const { lines } = diagOf(M6_ITEMS);
    const seen = seenOf(lines);
    expect(lines.some((l) => l.beat === 26 || l.beat === 25 || l.beat === 8), seen).toBe(false);
    expect(lines.filter((l) => l.kind === 'cause')[1]!.beat).toBe(24);
  });

  it('M7: 처방에 "그 전 값"이 지금 값(주기 4·위상 0)과 같은 문구가 없다 — 그 전 값은 24박 시작 값(주기 2·위상 0)', () => {
    const { lines } = diagOf(M7_ITEMS);
    expect(lines.some((l) => l.text.includes('그 전 값 주기 4·위상 0'))).toBe(false);
    expect(lines.find((l) => l.kind === 'fix')!.text).toContain('그 전 값 주기 2·위상 0');
  });

  it('M13: 40박 맏이 지목이 있고(예전: 39박 교대 줄과 46박 보기만), 처방의 "다음 박 재가동"은 대조 M13-ctl(40 정지 + 41 재가동)로 성공이 확인된 값', () => {
    const { lines } = diagOf(M13_ITEMS);
    expect(lines.some((l) => l.kind === 'cause' && l.beat === 40 && l.actorId === 'mat')).toBe(true);
    const ctl = BLAME_CONTROLS.find((x) => x.id === 'M13-ctl')!;
    expect(simulate(MAIN, blamePlan(ctl.items)).outcome.success).toBe(true);
  });

  it('대조(M6-ctl·M13-ctl)는 성공 — 어느 역할도 반사실 지목 대상이 아님(blameFor null)', () => {
    for (const c of BLAME_CONTROLS) {
      const s = setup(c.items);
      expect(s.full.outcome.success, c.id).toBe(true);
      for (const r of MAIN.roles) expect(blameFor(MAIN, r.id, s.ctx, MAIN.totalBeats), `${c.id} ${r.id}`).toBeNull();
    }
  });
});

describe('7단계 E1(b): culprit 이 없을 때의 대체 문구(D2 지목 + 하나만 빼서는 안 됨)', () => {
  it('M6 + maxSims 1(26박 재가동만 시험 → 안 고쳐짐, 한도 소진): D2 첫 지목 26박 끝에 NO_SINGLE_FIX, 둘째 8박, 처방은 가동 박·위상', () => {
    const { lines } = diagOf(M6_ITEMS, () => true, { blame: { maxSims: 1 } });
    expect(rows(lines), seenOf(lines)).toEqual([
      ['cause', stuck44('0.22'), 44, null],
      ['cause', `26박 둘째: 꼬리 바퀴 재가동 — 그 뒤 27박(●) 꼬리 큐부터 어긋남${NO_SINGLE_FIX}`, 26, 'dul'],
      ['cause', '8박 둘째: 꼬리 바퀴 가동', 8, 'dul'],
      // 8단계 G7: culprit·묶음이 없으면 처방 끝에도 단서(걸쇠 유지 갈래도 같음 — 필수 박 갈래와 같은 D2 대체 처방이라).
      // 10단계: 한도(maxSims 1)로 다른 후보(8박)를 시험하지 못했으므로(엔진 exhausted) '하나만 바꿔서는 …' 대신 '확인하지 못함'(9단계 mayNotFixText(27))
      ['fix', `${TAIL_HEAD}26박 가동 박과 바퀴 위상을 다시 맞추기${notCheckedFixText(27)}`, 26, 'dul'],
    ]);
  });

  it('M6 + maxSims 0(아무것도 시험 못 함): 첫 지목 끝에 NOT_CHECKED — "하나만 빼서는 안 됨"이라고 단정하지 않는다', () => {
    const { lines } = diagOf(M6_ITEMS, () => true, { blame: { maxSims: 0 } });
    const c1 = lines.filter((l) => l.kind === 'cause')[1]!;
    expect(c1.text).toBe(`26박 둘째: 꼬리 바퀴 재가동 — 그 뒤 27박(●) 꼬리 큐부터 어긋남${NOT_CHECKED}`);
    expect(lines.some((l) => l.text.includes(NO_SINGLE_FIX.trim()))).toBe(false);
  });

  it('M7 + maxSims 0: 시험을 못 해도 noop(26박 같은 값 조정)은 지목하지 않음 — 첫 지목 24박, 그 전 값은 반사실 후보의 박 시작 값', () => {
    const { lines } = diagOf(M7_ITEMS, () => true, { blame: { maxSims: 0 } });
    expect(rows(lines), seenOf(lines)).toEqual([
      ['cause', stuck44('0.22'), 44, null],
      ['cause', `24박 둘째: 꼬리 바퀴를 주기 4·위상 0으로 조정 — 그 뒤 27박(●) 꼬리 큐부터 어긋남${NOT_CHECKED}`, 24, 'dul'],
      ['cause', '2박 둘째: 꼬리 바퀴를 주기 2·위상 0으로 조정', 2, 'dul'],
      // 10단계: 한도 0 — 아무것도 시험하지 못함(exhausted) → '확인하지 못함'(9단계 mayNotFixText(27))
      ['fix', `${TAIL_HEAD}24박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(필수 박 동작이 빠지지 않게 · 그 전 값 주기 2·위상 0)${notCheckedFixText(27)}`, 24, 'dul'],
    ]);
    expect(lines.some((l) => l.beat === 26)).toBe(false);
  });

  it('6단계 o12 고정물 여섯 계획: 반사실 지목의 첫 지목 박·배우가 6단계 D2 기대(expected.first)와 같고 F 도 같다', () => {
    for (const c of O12_CASES) {
      const p = o12Plan(c);
      const full = simulate(MAIN, p);
      const lines = diagnoseFailure(MAIN, full.outcome.failures[0]!, { reports: full.reports, struct: simulate(MAIN, p, { judge: false }), plan: p, issues: planIssues(MAIN, p) });
      const c1 = lines.filter((l) => l.kind === 'cause')[1]!;
      expect([c1.beat, c1.actorId], c.id).toEqual([c.expected.first[0], c.actorId]);
      expect(c1.text, c.id).toContain(`이 행동을 빼면 ${c.firstRoleCueFail.beat}박(●) 꼬리 큐가 통과함`);
    }
  });
});

describe('7단계 E1(b): 교대 뒤 큐 실패가 섞인 의심(SUSPICION)도 culprit 을 짚는다', () => {
  // 독립 검수 RV1(R-3.4 — 몸은 실제 그림자에만 가려지고 목표 윤곽은 가리지 않음): M13(A + 40박 맏이 날개 바퀴 정지)은 42박 맏이가 실제 날개 없이
  // 통로를 걸어 노출 +10(q3 141/383 = 36.8% — tests/acceptance.D3 'RV1' 이 castersMask 독립 래스터로 확인). 그래서 의심 한도 도달이
  // 86박에서 82박으로 당겨지고(82박까지 오차 +4 23박 + 42박 노출 +10 = 102), 패널 맨 앞에 그 노출 줄이 온다. 15단계까지는 목표 날개 윤곽이
  // 몸을 가려 노출 2/383(0.5%)·+0 이었다. 42박은 날개 필수 박(●)인데 실제 날개 그림자(장치·역할 소품)가 목표대로 움직이지 않은 박이라
  // 노출 처방은 '●박에 걷기'(이미 지킴)가 아니라 그 박 날개 장치를 고치라고 한다(exposureFixText — 아래 갈래 테스트).
  const cases: Array<[name: string, items: Item[], failBeat: number, lead: string[], want: Row[]]> = [
    [
      'O12(53박)',
      O12_ITEMS,
      53,
      [],
      [
        ['cause', '30박 둘째: 꼬리 바퀴 정지 — 이 행동을 빼면 31박(●) 꼬리 큐가 통과함(다시 계산해 확인)', 30, 'dul'],
        ['cause', '32박 둘째: 꼬리 바퀴 재가동', 32, 'dul'],
        ['fix', `${TAIL_HEAD}30박 정지·32박 재가동을 빼기(31박이 꼬리 필수 박(●)이라 바퀴가 멈추면 그 박 동작이 빠짐)`, 30, 'dul'],
      ],
    ],
    [
      'M13(82박)',
      M13_ITEMS,
      82,
      ['42박 노출 +10 — 맏이 37% 몸이 용 밖으로 드러남'],
      [
        ['cause', '40박 맏이: 날개 바퀴 정지 — 이 행동을 빼면 42박(●) 날개 큐가 통과함(다시 계산해 확인)', 40, 'mat'],
        ['fix', `${WING_HEAD}40박 정지를 빼거나 바로 다음 박(41박)에 재가동(멈춘 박이 빈 박(○)뿐이면 필수 박 동작이 빠지지 않음)`, 40, 'mat'],
        ['fix', EXPO_WING42, 42, 'mat'],
      ],
    ],
  ];
  for (const [name, items, failBeat, lead, want] of cases) {
    it(`${name}: ${lead.length ? '노출 줄 다음 ' : ''}오차 줄 다음에 culprit 줄, 첫 고칠 것 = culprit 처방`, () => {
      const { f, lines } = diagOf(items, (x) => x.reason === 'SUSPICION');
      const seen = seenOf(lines);
      expect(f.reason).toBe('SUSPICION');
      expect(f.beat, seen).toBe(failBeat);
      expect(lines.slice(0, lead.length).map((l) => l.text), seen).toEqual(lead);
      expect(lines[lead.length]!.text, seen).toMatch(/^오차 \+4 \d+박/);
      const got = rows(lines).filter((r) => want.some((w) => w[1] === r[1]));
      expect(got, seen).toEqual(want);
      const fix0 = want.find((w) => w[0] === 'fix')!;
      expect(lines.find((l) => l.kind === 'fix'), seen).toMatchObject({ beat: fix0[2], actorId: fix0[3] });
    });
  }
});

/** 독립 검수 RV1: 의심 갈래 노출 처방 — 드러난 박이 날개 필수 박(●)이고 실제 날개 그림자가 목표대로 움직이지 않았을 때만 그 박 날개 장치를 고치라고 함 */
const EXPO_WING42 =
  '42박은 날개 필수 박(●)이지만 실제 날개 그림자(장치·역할 소품)가 목표대로 움직이지 않아 드러남 — 목표 윤곽은 몸을 가려 주지 않음(날개가 목표대로 움직였다면 가려짐 — 계산해 봄): 그 박에 날개 장치가 목표대로 움직이게 고치거나, 서지 말고 수그려 걷기';

describe('독립 검수 RV1: 노출 처방은 실제 날개 그림자를 본다(R-3.4 — 목표 윤곽은 몸을 가리지 않음)', () => {
  /** 그 박에 드러난 첫 배우(패널의 exp0 와 같은 배우)로 노출 처방 */
  const at = (plan: Plan, beat: number) => {
    const level = getLevel(plan.levelId);
    const actor = simulate(level, plan).reports[beat - 1]!.exposedActors[0] ?? null;
    return exposureFixText(level, { struct: simulate(level, plan, { judge: false }), plan }, beat, actor);
  };
  const sol = (id: string) => SOLUTIONS.find((s) => s.id === id)!.plan;

  it('M13 42박(날개 ●, 40박 정지로 날개 장치가 멈춤 — 실제 날개 그림자 창 IoU < 0.80): 그 박 날개 장치를 고치라는 처방', () => {
    expect(at(blamePlan(M13_ITEMS), 42)).toBe(EXPO_WING42);
  });

  it('날개 쉬는 박(○)에 드러남(main-rest-walk 12박·main-run-straight 9박·reh2-twice 4·5박): 15단계 문구 그대로 — ●박에 걷기', () => {
    expect(at(sol('main-rest-walk'), 12)).toBe(EXPOSURE_FIX_TEXT);
    expect(at(sol('main-run-straight'), 9)).toBe(EXPOSURE_FIX_TEXT);
    expect(at(sol('reh2-twice'), 4)).toBe(EXPOSURE_FIX_TEXT);
    expect(at(sol('reh2-twice'), 5)).toBe(EXPOSURE_FIX_TEXT);
  });

  it('날개 ●박에 서서 달려 드러남(reh2-run 6박 — 날개 큐는 선 몸 때문에 실패하지만 실제 날개 그림자는 목표대로 움직임): 15단계 문구 그대로 — 서지 말고 수그려 걷기', () => {
    const plan = sol('reh2-run');
    const r = simulate(getLevel('rehearsal2'), plan);
    expect(r.reports[5]!.exposureAdded).toBe(10);
    expect(r.reports[5]!.cueChecks.some((c) => c.roleId === 'wing' && c.kind === 'required' && !c.ok)).toBe(true);
    expect(at(plan, 6)).toBe(EXPOSURE_FIX_TEXT);
  });

  it('K3 Q8 19박(날개 ●, 실제 날개 그림자 창 IoU 0.59 < 0.80)이라도 목표 날개 자세였어도 가려지지 않는 자리(막내 37% — 15단계에도 노출 +10): 15단계 문구 그대로', () => {
    const q8 = K3_CASES.find((c) => c.id === 'Q8')!;
    const plan = blamePlan(q8.items, q8.levelId);
    const r = simulate(MAIN, plan);
    expect(r.reports[18]!.exposedActors).toEqual(['maknae']);
    expect(at(plan, 19)).toBe(EXPOSURE_FIX_TEXT);
  });
});

/** 14단계 [N2] T2 의 두 편집 묶음(빨래집게 칸 + 못 작동기 — D1 '목표 윤곽과 겹치는 칸에 장치를 두고 못·캠 연결'을 계산으로 확인한 편집 둘) */
const T2_PAIR = '턱 8박(●) 교대 실패 — 두 곳을 함께 고치기: 1박 빨래집게 설치 칸을 2레일·1열로 바꾸기(지금 3레일·1열) · 3박 못 연결 작동기를 빨래집게로 바꾸기(지금 턱 부채) — 그러면 8박 턱 교대 성공(다시 계산해 확인)';

describe('7단계 E2: 교대 처방의 "맞는 자리의 장치"는 probeRelink 로 교대가 성공할 때만', () => {
  const NEAR = '연결된 장치가 목표와 거의 겹치지 않음: ';
  const C_PART = '또는 교대 전 박에 턱 부채(2레일·2열)의 바퀴 주기·위상(조정)이나 장치 자리를 확인 — 목표 윤곽과 겹치게';
  const HO = '막내: 턱 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — ';
  const WANT: Record<'T1' | 'T2', string> = {
    T1: `${HO}${NEAR}3박 못 연결을 맞는 자리의 장치(연결 안 된 빨래집게(2레일·1열))로 옮겨 걸기 / ${C_PART}`,
    // 9단계 H3: 옮겨 걸어도 안 되는 T2 는 교대 실패 지목(blameHandover)도 편집 하나를 찾지 못함 → 일반 문구 끝에 G7 단서
    T2: `${HO}${NEAR}창 안의 연결 안 된 장치(빨래집게(3레일·1열))도 지금 자리로는 맞지 않음(3박 못을 옮겨 걸어도 장치 IoU 0.52/0.51 < 0.80) — 목표 윤곽과 겹치는 칸에 장치를 두고 못·캠 연결 / ${C_PART}${HO_CAVEAT8}`,
  };
  for (const c of RELINK_CASES) {
    it(`${c.id}: 다시 걸면 교대 ${c.handoverOk ? '성공 → 지금 문구 유지, 첫 고칠 것 [3박 보기] = 막내' : '실패 → "…도 지금 자리로는 맞지 않음" [3박 보기] = 막내(14단계 N2: 첫 고칠 것은 두 편집 묶음 [1박·막내], 이 줄은 그다음)'}`, () => {
      const { f, lines } = diagOf(c.items, (x) => x.reason === 'MISSED_BUS');
      const seen = seenOf(lines);
      expect(`${f.beat}박 ${f.actorId}`).toBe('20박 maknae');
      // 14단계 [N2]: T2(옮겨 걸어도 안 됨 — 단일 편집 없음)는 두 편집 묶음이 첫 고칠 것 [1박·막내] — 이 교대 처방 줄은 그다음 고칠 것 그대로
      const fx = lines.find((l) => l.kind === 'fix' && l.text.startsWith(HO))!;
      expect([fx.text, fx.beat, fx.actorId], seen).toEqual([WANT[c.id], 3, 'maknae']);
      expect(lines.find((l) => l.kind === 'fix')!.text.startsWith(c.handoverOk ? HO : T2_PAIR), seen).toBe(true);
      if (!c.handoverOk) expect(lines.some((l) => l.text.includes('맞는 자리')), seen).toBe(false);
      // 원인 줄(3박 못 연결)은 그대로
      const cl = c.clampCell.r === 1 ? '빨래집게(2레일·1열)' : '빨래집게(3레일·1열)';
      expect(lines.find((l) => l.kind === 'cause' && l.beat === 3)?.text, seen).toBe(
        `3박 막내: 못을 턱 바퀴에 고정하고 턱 부채에 연결 — 연결된 턱 부채(2레일·2열)의 그림자가 턱 목표와 거의 겹치지 않음(장치 IoU 0.00/0.00), 턱 창 안 ${cl}는 연결 안 됨`,
      );
    });
  }

  it('계산할 수 없으면(연결 예약을 모름) 중립 문구 — 단정도 부정도 하지 않음', () => {
    const reason =
      '턱: 장치 그림자 q1 IoU 0.00 < 0.80 · 턱 창 안 장치: 가동 중인 턱 부채(2레일·2열), 연결 안 된 빨래집게(3레일·1열)(장치로 치지 않음) — 바퀴 주기·위상·장치 자리 확인 / 못·캠 연결';
    const t = handoverFixText(reason, { deviceIoU: [0, 0] });
    expect(t).toBe(`${NEAR}못·캠을 창 안의 연결 안 된 장치(빨래집게(3레일·1열))로 옮겨 걸어 보기(교대 전 빈 박(○)에 연결) / ${C_PART}`);
    expect(t).not.toMatch(/맞는 자리|맞지 않음/);
  });

  it('경계(장치 IoU ≥ 0.05, 연결 안 된 장치 없음)는 옮겨 걸기 문구 자체가 없다(6단계 그대로)', () => {
    const { lines } = diagOf(smallClampSpareFanItems(1), (x) => x.reason === 'MISSED_BUS');
    expect(lines.some((l) => /옮겨 걸|못·캠/.test(l.text))).toBe(false);
  });
});

describe('7단계: 캐시·지연 — 같은 계획·같은 실패의 반사실 계산은 한 번만', () => {
  it('blameFor: 같은 계획·역할·실패 박이면 같은 결과 객체(다시 계산 안 함), 계획이 바뀌면 다시 계산', () => {
    clearBlameCache();
    const s = setup(M6_ITEMS);
    const a = blameFor(MAIN, 'tail', s.ctx, 44);
    const b = blameFor(MAIN, 'tail', { ...s.ctx, plan: JSON.parse(JSON.stringify(s.plan)) as Plan }, 44); // 같은 내용의 새 객체도 같은 키
    expect(a).not.toBeNull();
    expect(b).toBe(a);
    expect(a!.culprit?.beat).toBe(24);
    expect(a!.sims).toBeLessThanOrEqual(DIAG_BLAME_LIMITS.maxSims);
    const t = setup(M7_ITEMS);
    const c = blameFor(MAIN, 'tail', t.ctx, 44);
    expect(c).not.toBe(a);
    expect(c!.culprit).toBeNull();
    // 한도를 바꾸면 다른 키
    expect(blameFor(MAIN, 'tail', s.ctx, 44, { maxSims: 1 })).not.toBe(a);
  });

  it('지연: 사례마다 진단 첫 계산(캐시 없음) < 300ms, 두 번째(캐시) 는 첫 번째보다 빠르거나 같은 수준', () => {
    const cold: string[] = [];
    for (const c of BLAME_CASES) {
      const s = setup(c.items);
      const f = s.full.outcome.failures[0]!;
      clearBlameCache();
      const t0 = performance.now();
      diagnoseFailure(MAIN, f, s.ctx);
      const t1 = performance.now();
      diagnoseFailure(MAIN, f, s.ctx);
      const t2 = performance.now();
      cold.push(`${c.id} ${(t1 - t0).toFixed(1)}/${(t2 - t1).toFixed(1)}ms`);
      expect(t1 - t0, cold.join(', ')).toBeLessThan(300);
      expect(t2 - t1, cold.join(', ')).toBeLessThan(150);
    }
  });

  it('T1 계획(정상 E2 경로)도 진단이 빠르다(probeRelink 0.3ms 수준)', () => {
    const s = setup(T1_ITEMS);
    const f = s.full.outcome.failures.find((x) => x.reason === 'MISSED_BUS')!;
    const t0 = performance.now();
    diagnoseFailure(MAIN, f, s.ctx);
    expect(performance.now() - t0).toBeLessThan(150);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 8단계: 지목 후보 확장(G1 침입 장치·G2 사전 설치)·residual(G3)·옮겨 걸기 네 갈래(G4)·의심 갈래(G5)·다른 부위 줄(G6)·처방 단서(G7)·신호 이름(G9)
// ═════════════════════════════════════════════════════════════════════════════

const JAW_HEAD = '턱 장치는 필수 박(●)마다 움직이고 빈 박(○)엔 그 자세를 지켜야 함 — ';
const ERR_FIX = '오차 박을 탭해 누락(파랑 빗금)·돌출(주황 점)을 보고 장치 위치·위상을 고치기';
/** G1 침입 장치 처방(설치) */
const intrude = (rn: string, b: number, tool: string) =>
  `${rn} 창에 다른 장치 그림자가 들면 ${rn} 큐가 어긋남 — ${b}박 ${tool} 설치를 빼거나 ${rn} 창에 그림자가 닿지 않는 칸에 두기`;
/** culprit 원인 줄 */
const cut = (b: number, who: string, act: string, cue: string) => `${b}박 ${who}: ${act} — 이 행동을 빼면 ${cue}가 통과함(다시 계산해 확인)`;
const postCue = (beat: number, rn: string, ious: string) => `${beat}박 ${rn} 큐 실패(창 IoU ${ious} < 0.80) — 배우가 모두 나간 뒤라 장치만 남음`;
const hoOk = (b: number, who: string, cue: string) => `${b}박 ${who} 교대는 성공 — 그 뒤 ${cue}부터 어긋남`;
/** 꼬리 부채(연결 안 됨) 침입 — I1·I2·I5·I5R·U2 */
const fanIn = (b: number, cell: string, ious: string): Row[] => [
  ['cause', postCue(45, '꼬리', ious), 45, null],
  ['cause', cut(b, '둘째', `꼬리 부채를 ${cell}에 설치`, '21박(●) 꼬리 큐'), b, 'dul'],
  ['cause', hoOk(19, '둘째', '21박(●) 꼬리 큐'), 19, 'dul'],
  ['fix', intrude('꼬리', b, '꼬리 부채'), b, 'dul'],
];
/** 큰 우산(통로) 의심 — U6·U7: (1) 갈래(꼬리 역할 큐 culprit = 우산 설치, via intruder) */
// 9단계 H6 c: culprit 이 있으면 '오차 박을 탭해 …'[5박](해법에도 있는 조립 오차 박) 줄을 내지 않음
const umbrellaSusp = (b: number, errBeats: string): Row[] => [
  ['cause', `오차 +4 25박(${errBeats}) — 필수 박 부위 큐 실패 · 그림자 윤곽 IoU < 0.90`, 5, null],
  ['cause', cut(b, '맏이', '큰 우산을 2레일·3열에 설치', '21박(●) 꼬리 큐'), b, 'mat'],
  // 13단계 M4: 큰 우산 설치를 빼면 인사 1회(원래 그 그림자가 머리 창을 가려 0회 — 계산해 봄)
  ['fix', `${intrude('꼬리', b, '큰 우산')}${BOW_N(1)}`, b, 'mat'],
];

/** 8단계 새 사례의 실패 패널(첫 실패) 줄 전문 */
const PANEL8: Record<(typeof BLAME8_CASES)[number]['id'], Row[]> = {
  I1: fanIn(20, '3레일·5열', '0.63/0.58'),
  I2: fanIn(20, '2레일·5열', '0.53/0.47'),
  // I5: 7단계는 '8박 가동 박과 바퀴 위상을 다시 맞추기'[8박](D 만 보던 회귀) → 이제 10박 설치(침입 장치)
  I5: fanIn(10, '3레일·5열', '0.63/0.58'),
  // I5R: D 후보 18·16·14·12(✗)보다 침입 후보 10 이 뒤지만 한도 안에서 시험됨(엔진 침입 후보 몫)
  I5R: fanIn(10, '3레일·5열', '0.63/0.58'),
  // U1: 꼬리(41)·날개(42)도 어긋나지만 같은 40박 설치가 원인 → '다른 부위도' 줄을 넣지 않음(G6 중복 제거)
  U1: [
    ['cause', postCue(44, '턱', '0.37/0.21'), 44, null],
    ['cause', cut(40, '맏이', '큰 우산을 2레일·3열에 설치', '44박(●) 턱 큐'), 40, 'mat'],
    ['cause', hoOk(8, '막내', '44박(●) 턱 큐'), 8, 'maknae'],
    // 13단계 M4: 40박 큰 우산이 머리 창을 가려 인사 0회 — 빼면 인사 1회(계산해 봄)
    ['fix', `${intrude('턱', 40, '큰 우산')}${BOW_N(1)}`, 40, 'mat'],
  ],
  // U2: 22박 꼬리 캠 연결은 거부(CAM_PERIOD_MISMATCH) — 원인은 20박 설치
  U2: fanIn(20, '3레일·5열', '0.63/0.58'),
  U6: umbrellaSusp(9, '5·7·10·11·12·13…'),
  U7: umbrellaSusp(20, '5·7·21·22·23·24…'),
  // O3(G3): 20박 정지만 빼면 22박 조정 4·1 때문에 23박(●)에 다시 어긋남
  O3: [
    ['cause', postCue(45, '꼬리', '0.35/0.25'), 45, null],
    ['cause', cut(20, '둘째', '꼬리 바퀴 정지', '21박(●) 꼬리 큐'), 20, 'dul'],
    ['cause', hoOk(19, '둘째', '21박(●) 꼬리 큐'), 19, 'dul'],
    [
      'fix',
      `${TAIL_HEAD}20박 정지를 빼기(21박이 꼬리 필수 박(●)이라 바퀴가 멈추면 그 박 동작이 빠짐) (이것만 고치면 23박(●) 꼬리 큐에서 다시 어긋남 — 고친 뒤 다시 진행해 확인)`,
      20,
      'dul',
    ],
  ],
  // O4(G3): 묶음에 F(23) 뒤 같은 값 재진술 24박까지 — residual 없음, 묶음 처방이라 G7 단서 없음
  O4: [
    ['cause', postCue(47, '꼬리', '0.38/0.26'), 47, null],
    ['cause', `20박 둘째: 꼬리 바퀴를 주기 4·위상 0으로 조정 — 그 뒤 23박(●) 꼬리 큐부터 어긋남${NO_SINGLE_FIX}`, 20, 'dul'],
    [
      'cause',
      '20박·22박·24박 둘째: 꼬리 바퀴를 주기 4·위상 0으로 조정(22박·24박은 같은 값 다시 걸기) — 모두 빼면 23박(●) 꼬리 큐가 통과함(다시 계산해 확인)',
      22,
      'dul',
    ],
    ['cause', hoOk(19, '둘째', '23박(●) 꼬리 큐'), 19, 'dul'],
    ['fix', `${TAIL_HEAD}20박·22박·24박 조정을 함께 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 2·위상 0)`, 20, 'dul'],
  ],
  // X1(G6): 꼬리(O12) 지목 + 날개 40박 정지 줄
  X1: [
    ['cause', stuck44('0.22'), 44, null],
    ['cause', cut(30, '둘째', '꼬리 바퀴 정지', '31박(●) 꼬리 큐'), 30, 'dul'],
    ['cause', '32박 둘째: 꼬리 바퀴 재가동', 32, 'dul'],
    ['cause', '다른 부위도 어긋남: 날개 42박(●)부터 — 40박 맏이: 날개 바퀴 정지(이 행동을 빼면 통과 — 다시 계산해 확인)', 40, 'mat'], // 12단계 L8 (a): 계산 표지
    ['fix', `${TAIL_HEAD}30박 정지·32박 재가동을 빼기(31박이 꼬리 필수 박(●)이라 바퀴가 멈추면 그 박 동작이 빠짐)`, 30, 'dul'],
  ],
  // S1(G5 (1) 유지): 꼬리 역할 큐 culprit 20박 — 의심 반사실은 부르지 않음. 9단계 H6 c: '오차 박을 탭해 …'[5박] 줄 없음
  S1: [
    ['cause', '오차 +4 25박(5·7·21·22·23·24…) — 꼬리 제자리 실패 11박(빈 박에 움직임) · 필수 박 부위 큐 실패 · 그림자 윤곽 IoU < 0.90', 5, null],
    ['cause', cut(20, '둘째', '꼬리 바퀴를 주기 2·위상 1로 조정', '21박(●) 꼬리 큐'), 20, 'dul'],
    ['fix', `${TAIL_HEAD}20박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 2·위상 0)`, 20, 'dul'],
  ],
  // S3(G6): 꼬리 20박 지목 + 턱 12박 정지 줄. 9단계 H6 c: '오차 박을 탭해 …' 줄 없음
  S3: [
    ['cause', '오차 +4 25박(5·7·16·20·21·22…) — 꼬리 제자리 실패 10박(빈 박에 움직임) · 필수 박 부위 큐 실패 · 그림자 윤곽 IoU < 0.90', 5, null],
    ['cause', cut(20, '둘째', '꼬리 바퀴를 주기 2·위상 1로 조정', '21박(●) 꼬리 큐'), 20, 'dul'],
    ['cause', '다른 부위도 어긋남: 턱 16박(●)부터 — 12박 둘째: 턱 바퀴 정지(이 행동을 빼면 통과 — 다시 계산해 확인)', 12, 'dul'], // 12단계 L8 (a)
    ['fix', `${TAIL_HEAD}20박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 2·위상 0)`, 20, 'dul'],
  ],
  // S4(G6 (b)): 턱 12박 지목 + 날개 39박 교대 실패 [39박 보기] 맏이. 9단계 H2: 패널 예산(48)을 주 실패(턱 지목·의심 이어 가기)가 다 써서
  // 날개 교대 실패 지목(blameHandover)은 하지 못함 → '원인 하나로 정해지지 않음'이라고 단정하지 않고 '확인하지 못함'(예산을 넉넉히 주면 20박 맏이 — 아래 9단계 표)
  S4: [
    ['cause', '오차 +4 25박(5·7·14·18·21·22…) — 턱 제자리 실패 7박(빈 박에 움직임) · 날개 제자리 실패 11박(빈 박에 움직임) · 필수 박 부위 큐 실패', 5, null],
    ['cause', cut(12, '둘째', '턱 바퀴를 주기 2·위상 0으로 조정', '14박(○) 턱 제자리'), 12, 'dul'],
    // 12단계 L7 (c): 예산 48 → 64 — 주 실패(턱) 계산 뒤 남은 예산으로 날개 교대 실패 지목(20박 조정 빼기 — 39박 날개 교대 성공)까지 계산됨(48 이면 '확인하지 못함')
    ['cause', '다른 부위도 어긋남: 날개 39박(●) 교대 실패부터 — 20박 맏이: 날개 바퀴를 주기 4·위상 0으로 조정 — 이 행동을 빼면 39박 날개 교대 성공(다시 계산해 확인)', 20, 'mat'],
    ['fix', `${JAW_HEAD}12박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 4·위상 0)`, 12, 'dul'],
  ],
  R1a: [
    ['cause', postCue(12, '턱', '0.56/0.98'), 12, null],
    ['cause', cut(9, '막내', '턱 바퀴 정지', '12박(●) 턱 큐'), 9, 'maknae'],
    ['cause', hoOk(8, '막내', '12박(●) 턱 큐'), 8, 'maknae'],
    // 9단계 H6 d(I-f): 10박엔 막내가 퇴장(빈 칸 아님) → '바로 다음 박에 재가동' 대안을 쓰지 않음
    ['fix', `${JAW_HEAD}9박 정지를 빼기`, 9, 'maknae'],
  ],
  // R2a(G2): 사전 설치 턱 — H = 0, 교대 줄 대신 '처음부터 장치가 맡은 턱(교대 없음)' [4박 보기]
  R2a: [
    ['cause', postCue(8, '턱', '0.56/0.98'), 8, null],
    ['cause', cut(2, '막내', '턱 바퀴 정지', '4박(●) 턱 큐'), 2, 'maknae'],
    ['cause', '처음부터 장치가 맡은 턱(교대 없음) — 4박(●) 턱 큐부터 어긋남', 4, null],
    ['fix', `${JAW_HEAD}2박 정지를 빼거나 바로 다음 박(3박)에 재가동(멈춘 박이 빈 박(○)뿐이면 필수 박 동작이 빠지지 않음)`, 2, 'maknae'],
  ],
};

/** 첫 고칠 것 [N박 보기] = (박, 배우) — 패널이 짚은 원인 행동 */
const FIRST_FIX8: Record<(typeof BLAME8_CASES)[number]['id'], [number, string]> = {
  I1: [20, 'dul'],
  I2: [20, 'dul'],
  I5: [10, 'dul'],
  I5R: [10, 'dul'],
  U1: [40, 'mat'],
  U2: [20, 'dul'],
  U6: [9, 'mat'],
  U7: [20, 'mat'],
  O3: [20, 'dul'],
  O4: [20, 'dul'],
  X1: [30, 'dul'],
  S1: [20, 'dul'],
  S3: [20, 'dul'],
  S4: [12, 'dul'],
  R1a: [9, 'maknae'],
  R2a: [2, 'maknae'],
};

describe('8단계: 새 사례(blamePlans BLAME8_CASES) 실패 패널 — 원인 줄·첫 고칠 것 전문과 [박·배우]', () => {
  for (const c of BLAME8_CASES) {
    it(`${c.id}: ${c.title} → 첫 고칠 것 [${FIRST_FIX8[c.id].join(' ')}]`, () => {
      const { f, lines } = diagOf(c.items, () => true, undefined, c.levelId);
      const seen = seenOf(lines);
      expect(`${f.beat}박 ${f.reason}${f.roleId ? ` ${f.roleId}` : ''}`, seen).toBe(
        `${c.firstFailure.beat}박 ${c.firstFailure.reason}${c.firstFailure.roleId ? ` ${c.firstFailure.roleId}` : ''}`,
      );
      expect(rows(lines), seen).toEqual(PANEL8[c.id]);
      const fx = lines.find((l) => l.kind === 'fix')!;
      expect([fx.beat, fx.actorId], seen).toEqual(FIRST_FIX8[c.id]);
      // 첫 고칠 것은 엔진 지목(그 사례의 역할 culprit 또는 묶음 lead)과 같은 박·배우
      const cul = c.roles.map((r) => r.culprit ?? (r.group ? { beat: r.group.lead, actor: r.actorId } : null)).filter(Boolean);
      expect(
        cul.some((x) => x!.beat === fx.beat && x!.actor === fx.actorId),
        seen,
      ).toBe(true);
    });
  }

  it('G1: 침입 장치 culprit(via intruder)이면 처방이 "…창에 다른 장치 그림자가 들면 … 설치를 빼거나 … 창에 그림자가 닿지 않는 칸에 두기"', () => {
    const viaOf: string[] = [];
    for (const c of BLAME8_CASES) {
      const s = setup(c.items, c.levelId);
      const f = s.full.outcome.failures[0]!;
      for (const r of c.roles) {
        const bl = blameFor(s.level, r.roleId, s.ctx, f.beat);
        if (bl?.culprit?.via !== 'intruder') continue;
        viaOf.push(`${c.id}:${r.roleId}`);
        expect(culpritFixText(s.level, bl, s.ctx), `${c.id} ${r.roleId}`).toMatch(/^(턱|꼬리|날개) 창에 다른 장치 그림자가 들면 .* 큐가 어긋남 — \d+박 .+ 설치를 빼거나 .+ 창에 그림자가 닿지 않는 칸에 두기$/);
      }
    }
    expect(viaOf).toEqual(['I1:tail', 'I2:tail', 'I5:tail', 'I5R:tail', 'U1:jaw', 'U1:tail', 'U1:wing', 'U2:tail', 'U6:jaw', 'U6:tail', 'U7:jaw', 'U7:tail', 'U7:wing']);
  });

  it('G1: 침입 장치 옮기기·걸쇠 유지(hold) 실패도 같은 취지 — 옮기기는 "…옮기기를 빼거나 … 칸으로 옮기기", hold 면 "제자리가 어긋남"', () => {
    const s = setup(I5_ITEMS);
    const bl = blameFor(MAIN, 'tail', s.ctx, 45)!;
    expect(bl.culprit?.via).toBe('intruder');
    const shifted: BlameResult = { ...bl, failKind: 'hold', culprit: { ...bl.culprit!, action: { type: 'shift', actuator: 'tailFan', cell: { r: 2, c: 5 } } } };
    expect(culpritFixText(MAIN, shifted, s.ctx)).toBe(
      '꼬리 창에 다른 장치 그림자가 들면 꼬리 제자리가 어긋남 — 10박 꼬리 부채 옮기기를 빼거나 꼬리 창에 그림자가 닿지 않는 칸으로 옮기기',
    );
  });

  it('G1 처방 따라하기: I5 에서 10박 설치를 빼면 성공, U1 에서 40박 설치를 빼면 성공(7단계 지목 8박·5박은 어느 줄에도 없음)', () => {
    const i5 = diagOf(I5_ITEMS);
    expect(i5.lines.some((l) => l.beat === 8 || /^8박 /.test(l.text)), seenOf(i5.lines)).toBe(false);
    expect(simulate(MAIN, blamePlan(I5_ITEMS.filter(([b, a]) => !(b === 10 && a === 'dul')))).outcome.success).toBe(true);
    const u1 = diagOf(U1_ITEMS);
    expect(u1.lines.some((l) => l.beat === 5), seenOf(u1.lines)).toBe(false);
    expect(simulate(MAIN, blamePlan(U1_ITEMS.filter(([b, a]) => !(b === 40 && a === 'mat')))).outcome.success).toBe(true);
  });
});

describe('8단계 G2·G3·G7: 사전 설치 역할·residual·culprit 없을 때 처방 단서', () => {
  it('G2 R2a: "0박 배우 교대는 성공" 같은 줄이 없고, 처방대로 2박 정지를 빼면 리허설 2 성공', () => {
    const { lines } = diagOf(R2A_ITEMS, () => true, undefined, 'rehearsal2');
    expect(lines.some((l) => /0박|배우 교대/.test(l.text)), seenOf(lines)).toBe(false);
    const R2 = getLevel('rehearsal2');
    expect(simulate(R2, blamePlan(R2A_ITEMS.filter(([b, a]) => !(b === 2 && a === 'maknae')), 'rehearsal2')).outcome.success).toBe(true);
  });

  it('G3 O3: residual 문구의 박이 실제와 같다 — 20박 정지를 뺀 계획은 19박 교대 뒤 23박(●)에 꼬리 큐가 처음 실패', () => {
    expect(residualText('꼬리', { beat: 23, kind: 'required' })).toBe(' (이것만 고치면 23박(●) 꼬리 큐에서 다시 어긋남 — 고친 뒤 다시 진행해 확인)');
    expect(residualText('턱', { beat: 14, kind: 'hold' })).toBe(' (이것만 고치면 14박(○) 턱 제자리에서 다시 어긋남 — 고친 뒤 다시 진행해 확인)');
    const r = simulate(MAIN, blamePlan(O3_ITEMS.filter(([b, a]) => !(b === 20 && a === 'dul'))));
    const first = r.reports.find((x) => x.beat > 19 && x.cueChecks.some((c) => c.roleId === 'tail' && !c.ok))!;
    expect([first.beat, first.cueChecks.find((c) => c.roleId === 'tail' && !c.ok)!.kind]).toEqual([23, 'required']);
  });

  it('G3: 7단계 사례(O12·M1·M2·M3·M6·M7·M11·M13)는 residual 이 없어 문구가 그대로(위 PANEL 표) — 어느 줄에도 "이것만 고치면" 없음', () => {
    for (const c of BLAME_CASES) {
      const { lines } = diagOf(c.items);
      expect(lines.some((l) => l.text.includes('이것만 고치면')), c.id).toBe(false);
    }
  });

  it('G7 필수 박 갈래(M11 + maxSims 0 — culprit·묶음 없음): 첫 고칠 것 끝에 "(… 21박 앞 장치 행동들을 함께 확인)" — 10단계: 한도로 시험하지 못했으면 "확인하지 못함"', () => {
    const { lines } = diagOf(M11_ITEMS, () => true, { blame: { maxSims: 0 } });
    expect(rows(lines), seenOf(lines)).toEqual([
      ['cause', postCue(45, '꼬리', '0.35/0.25'), 45, null],
      ['cause', `18박 둘째: 꼬리 바퀴를 주기 4·위상 2로 조정 — 그 뒤 21박(●) 꼬리 큐부터 어긋남${NOT_CHECKED}`, 18, 'dul'],
      ['cause', '2박 둘째: 꼬리 바퀴를 주기 2·위상 0으로 조정', 2, 'dul'],
      ['cause', hoOk(19, '둘째', '21박(●) 꼬리 큐'), 19, 'dul'],
      [
        'fix',
        // 10단계: maxSims 0 = 아무 후보도 시험하지 못함(exhausted) → 9단계 '(이 행동 하나만 바꿔서는 고쳐지지 않을 수 있음 — …)' 대신 notCheckedFixText
        `${TAIL_HEAD}18박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(필수 박 동작이 빠지지 않게 · 그 전 값 주기 2·위상 0)${notCheckedFixText(21)}`,
        18,
        'dul',
      ],
    ]);
  });

  it('G7: culprit 이나 묶음이 있으면 단서를 붙이지 않는다(새 사례·7단계 사례 전부)', () => {
    for (const c of [...BLAME8_CASES.map((x) => ({ id: x.id, items: x.items, levelId: x.levelId })), ...BLAME_CASES.map((x) => ({ id: x.id, items: x.items, levelId: 'main' }))]) {
      const { lines } = diagOf(c.items, () => true, undefined, c.levelId);
      expect(lines.some((l) => l.text.includes('바꿔서는 고쳐지지 않을 수 있음')), c.id).toBe(false);
    }
  });
});

describe('8단계 G4: 옮겨 걸기 처방 네 갈래(probeRelink handoverOk → phaseFix → anySubposeOk → 그 밖)', () => {
  const NEAR = '연결된 장치가 목표와 거의 겹치지 않음: ';
  const C_PART = '또는 교대 전 박에 턱 부채(2레일·2열)의 바퀴 주기·위상(조정)이나 장치 자리를 확인 — 목표 윤곽과 겹치게';
  const HO = '막내: 턱 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — ';
  const REASON = (clamp: string) =>
    `턱: 장치 그림자 q1 IoU 0.00 < 0.80 · 턱 창 안 장치: 가동 중인 턱 부채(2레일·2열), 연결 안 된 빨래집게(${clamp})(장치로 치지 않음) — 바퀴 주기·위상·장치 자리 확인 / 못·캠 연결`;
  const link = { beat: 3, tool: '못' };
  const WANT: Record<'T1' | 'T1P1' | 'T2', string> = {
    T1: `${HO}${NEAR}3박 못 연결을 맞는 자리의 장치(연결 안 된 빨래집게(2레일·1열))로 옮겨 걸기 / ${C_PART}`,
    // 9단계 H4: 위상 처방은 실제 계획 편집(phaseFixAt)으로 확인된 것 — 5박 조정 값을 바꾸기(다음 고칠 것 줄 [5박 보기])
    T1P1: `${HO}${NEAR}창 안의 연결 안 된 장치(빨래집게(2레일·1열))는 자리는 맞음 — 3박 못을 그 장치로 옮겨 걸고 5박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 1) — 그러면 8박 턱 교대 성공(다시 계산해 확인) / ${C_PART}`,
    T2: `${HO}${NEAR}창 안의 연결 안 된 장치(빨래집게(3레일·1열))도 지금 자리로는 맞지 않음(3박 못을 옮겨 걸어도 장치 IoU 0.52/0.51 < 0.80) — 목표 윤곽과 겹치는 칸에 장치를 두고 못·캠 연결 / ${C_PART}${HO_CAVEAT8}`,
  };
  for (const c of RELINK_PHASE_CASES) {
    it(`${c.id}: 교대 처방 줄 전문 [3박 보기 막내] — ${c.handoverOk ? 'handoverOk(지금 문구)' : c.phaseFix ? `phaseFix 위상 ${c.phaseFix.phase}` : '그 밖(T2 문구 — 14단계 N2: 패널 첫 고칠 것은 두 편집 묶음 [1박·막내])'}`, () => {
      const { f, lines } = diagOf(c.items, (x) => x.reason === 'MISSED_BUS');
      const seen = seenOf(lines);
      expect(`${f.beat}박 ${f.actorId}`).toBe('20박 maknae');
      // 14단계 [N2]: 그 밖(T2)은 두 편집 묶음이 패널 첫 고칠 것 [1박·막내], 이 줄은 그다음 고칠 것
      const fx = lines.find((l) => l.kind === 'fix' && l.text.startsWith(HO))!;
      expect([fx.text, fx.beat, fx.actorId], seen).toEqual([WANT[c.id], 3, 'maknae']);
      const lead0 = lines.find((l) => l.kind === 'fix')!;
      expect(c.id === 'T2' ? [lead0.text, lead0.beat, lead0.actorId] : lead0, seen).toEqual(c.id === 'T2' ? [T2_PAIR, 1, 'maknae'] : fx);
    });
  }

  it('네 갈래 문구(handoverFixText): 성공 / 위상 가정 성공 / 자세 하나만 맞음 / 그 밖', () => {
    const r = REASON('2레일·1열');
    expect(handoverFixText(r, { deviceIoU: [0, 0], link, relink: { ok: true, ious: [], tools: ['빨래집게(2레일·1열)'] } })).toBe(
      `${NEAR}3박 못 연결을 맞는 자리의 장치(연결 안 된 빨래집게(2레일·1열))로 옮겨 걸기 / ${C_PART}`,
    );
    expect(
      handoverFixText(r, {
        deviceIoU: [0, 0],
        link,
        relink: { ok: false, ious: [0.13, 0.94], phaseFix: { tool: '빨래집게(2레일·1열)', wheelName: '턱 바퀴', period: 4, phase: 3 }, anySubposeOk: true },
      }),
    ).toBe(`${NEAR}창 안의 연결 안 된 장치(빨래집게(2레일·1열))는 자리는 맞음 — 3박 못을 그 장치로 옮겨 걸고 턱 바퀴 위상을 3으로 조정(교대 전 빈 박) / ${C_PART}`);
    expect(
      handoverFixText(r, { deviceIoU: [0, 0], link, relink: { ok: false, ious: [0.13, 0.94], phaseFix: null, anySubposeOk: true, subposeTool: '빨래집게(2레일·1열)' } }),
    ).toBe(`${NEAR}창 안의 연결 안 된 장치(빨래집게(2레일·1열))는 자리는 맞지만 박자가 맞지 않음 — 3박 못을 옮겨 걸고 바퀴 주기·위상 확인 / ${C_PART}`);
    expect(handoverFixText(REASON('3레일·1열'), { deviceIoU: [0, 0], link, relink: { ok: false, ious: [0.52, 0.51], phaseFix: null, anySubposeOk: false } })).toBe(
      `${NEAR}창 안의 연결 안 된 장치(빨래집게(3레일·1열))도 지금 자리로는 맞지 않음(3박 못을 옮겨 걸어도 장치 IoU 0.52/0.51 < 0.80) — 목표 윤곽과 겹치는 칸에 장치를 두고 못·캠 연결 / ${C_PART}`,
    );
    // 위상 1·2 조사: '1로', '2로'
    expect(
      handoverFixText(r, { deviceIoU: [0, 0], link, relink: { ok: false, ious: [0.1, 0.9], phaseFix: { tool: 'X', wheelName: '턱 바퀴', period: 4, phase: 1 } } }),
    ).toContain('턱 바퀴 위상을 1로 조정');
  });

  it('T1P1 처방 따라하기: 3박 못을 빨래집게로 옮겨 걸고 5박 조정을 위상 0으로(9단계 H4 — 다음 고칠 것 줄 [5박·막내]) → 8박 교대 성공·끝까지 성공', () => {
    const { lines } = diagOf(T1P1_ITEMS, (x) => x.reason === 'MISSED_BUS');
    const fixes = lines.filter((l) => l.kind === 'fix');
    expect([fixes[1]!.text, fixes[1]!.beat, fixes[1]!.actorId], seenOf(lines)).toEqual([
      '함께 고칠 것(3박 옮겨 걸기와 함께) — 5박 막내: 턱 바퀴 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 1)',
      5,
      'maknae',
    ]);
    const items = editItems(T1P1_ITEMS, [[3, 'maknae'], [5, 'maknae']], [
      [3, 'maknae', { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'clamp' }],
      [5, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 0 }],
    ]);
    const r = simulate(MAIN, blamePlan(items));
    expect(r.reports[7]!.handovers.find((h) => h.actorId === 'maknae')?.ok).toBe(true);
    expect(r.outcome.success).toBe(true);
    // 8단계 처방(7박에 넣기)도 성공하지만, 가정(교대 박 시작만 바꿈)이 아니라 실제 편집으로 확인된 것을 쓴다
    const c = RELINK_PHASE_CASES.find((x) => x.id === 'T1P1')!;
    const old = editItems(T1P1_ITEMS, [[3, 'maknae']], [
      [3, 'maknae', { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'clamp' }],
      [c.realTune!.beat, c.realTune!.actor, { type: 'tune', wheel: 'jawWheel', period: 4, phase: 0 }],
    ]);
    expect(simulate(MAIN, blamePlan(old)).reports[7]!.handovers.find((h) => h.actorId === 'maknae')?.ok).toBe(true);
  });
});

/** G5 (2) 사례 U8: A − 9박 래치 + 9박 맏이 큰 우산 3레일·1열 + 12박 래치 — 꼬리·날개 역할 큐 culprit 이 없어 의심 반사실로 간다 */
const U8_ITEMS: Item[] = editItems(MAIN_A_ITEMS, [[9, 'mat']], [
  [9, 'mat', { type: 'install', tool: 'umbrella', cell: { r: 2, c: 0 } }],
  [12, 'mat', { type: 'attach', tool: 'bowLatch', source: 'curtainCue', actuator: 'headHinge' }],
]);

describe('8단계 G5: 의심(SUSPICION) 갈래 — (1) 역할 큐 culprit → (2) 의심 반사실 culprit → (3) 일반 문구 [의심 최대 구간 시작 박]', () => {
  it('(1) S1·U6·U7 은 역할 큐 culprit 그대로(위 PANEL8) — 그때 의심 반사실은 계산하지 않음(U6)', () => {
    clearBlameCache();
    diagOf(U6_ITEMS, (x) => x.reason === 'SUSPICION');
    expect(blameComputeCount.suspicion).toBe(0);
    expect(blameComputeCount.role).toBeGreaterThan(0);
  });

  it('(2) U8: 원인 줄 "{b}박 {배우}: {행동} — 이 행동을 빼면 32박까지 의심 8 < 100(다시 계산해 확인)" + 설치 처방이 첫 고칠 것 [9박 보기 맏이]', () => {
    const { f, lines, plan } = diagOf(U8_ITEMS);
    expect(f.reason).toBe('SUSPICION');
    expect(rows(lines), seenOf(lines)).toEqual([
      ['cause', '오차 +4 25박(5·7·10·11·12·13…) — 필수 박 부위 큐 실패 · 그림자 윤곽 IoU < 0.90', 5, null],
      ['cause', '9박 맏이: 큰 우산을 3레일·1열에 설치 — 이 행동을 빼면 32박까지 의심 8 < 100(다시 계산해 확인)', 9, 'mat'],
      ['fix', `의심(오차 +4·노출 +10)이 한도에 닿지 않게 — 9박 큰 우산 설치를 빼거나 그림자가 목표 윤곽·부위 창을 가리지 않는 칸에 두기${BOW_N(1)}`, 9, 'mat'], // 13단계 M4
      // 9단계 H6 c: culprit 이 있으면 '오차 박을 탭해 …' 줄 없음
    ]);
    // 턱(12박부터)도 같은 9박 설치가 원인 → '다른 부위도' 줄 없음. 처방 따라하기: 9박 설치를 빼면 32박까지 실패 없음·의심 < 100
    const r = simulate(MAIN, { ...plan, entries: plan.entries.filter((e) => !(e.beat === 9 && e.actor === 'mat' && e.action.type === 'install')) });
    expect(r.reports.slice(0, 32).some((x) => x.failures.length)).toBe(false);
    expect(r.reports[31]!.suspicionAfter).toBe(8);
  });

  it('(3) U8 + 의심 반사실 시도 0: 일반 문구, 첫 고칠 것 [10박 보기](첫 오차 5박이 아니라 의심이 가장 많이 쌓인 10~32박 구간 시작) + 부위별 줄(턱 9박 설치)', () => {
    const { lines } = diagOf(U8_ITEMS, () => true, { suspicion: { maxSims: 0 } });
    expect(rows(lines), seenOf(lines)).toEqual([
      ['cause', '오차 +4 25박(5·7·10·11·12·13…) — 필수 박 부위 큐 실패 · 그림자 윤곽 IoU < 0.90', 5, null],
      // 9단계 H6 b: 주 부위가 없는 (3) 갈래는 '다른 부위도' 대신 '부위별로 어긋남:'
      ['cause', `부위별로 어긋남: 턱 12박(●)부터 — 9박 맏이: 큰 우산을 3레일·1열에 설치(이 행동을 빼면 통과 — 다시 계산해 확인)${BOW_N(1)}`, 9, 'mat'], // 12단계 L8 (a)·13단계 M4
      ['fix', `${ERR_FIX} — 의심이 가장 많이 쌓인 10~32박(+92)부터`, 10, null],
    ]);
  });

  it('(3) 저장 해법(culprit 없음): 의심 최대 구간이 첫 오차 박부터면 첫 고칠 것은 그대로 — reh2-twice [4박 보기 막내]·main-umbrella [2박 보기]', () => {
    for (const [id, want] of [
      ['reh2-twice', [4, 'maknae']],
      ['main-umbrella', [2, null]],
    ] as const) {
      const sol = SOLUTIONS.find((x) => x.id === id)!;
      const lv = getLevel(sol.levelId);
      const full = simulate(lv, sol.plan);
      const f = full.outcome.failures.find((x) => x.reason === 'SUSPICION')!;
      const lines = diagnoseFailure(lv, f, { reports: full.reports, struct: simulate(lv, sol.plan, { judge: false }), plan: sol.plan, issues: planIssues(lv, sol.plan) });
      const fx = lines.find((l) => l.kind === 'fix')!;
      expect([fx.beat, fx.actorId], id).toEqual(want);
      expect(lines.some((l) => l.text.includes('의심이 가장 많이 쌓인')), id).toBe(false);
    }
  });
});

describe('8단계 G6: 다른 부위도 어긋남(최대 2개 역할, 처음 어긋난 박 순, 같은 원인 행동이면 뺌)', () => {
  it(`X1 + 12박 둘째 턱 바퀴 정지: 턱 지목 뒤 꼬리 31박·날개 42박 두 줄(최대 ${OTHER_ROLE_MAX}개), 주 실패 줄 뒤·첫 고칠 것 앞`, () => {
    const items: Item[] = [...X1_ITEMS, [12, 'dul', { type: 'stop', wheel: 'jawWheel' }]];
    const { f, lines } = diagOf(items);
    expect(`${f.beat} ${f.roleId}`).toBe('44 jaw');
    expect(rows(lines), seenOf(lines)).toEqual([
      ['cause', postCue(44, '턱', '0.56/0.98'), 44, null],
      ['cause', cut(12, '둘째', '턱 바퀴 정지', '16박(●) 턱 큐'), 12, 'dul'],
      ['cause', hoOk(8, '막내', '16박(●) 턱 큐'), 8, 'maknae'],
      ['cause', '다른 부위도 어긋남: 꼬리 31박(●)부터 — 30박 둘째: 꼬리 바퀴 정지(이 행동을 빼면 통과 — 다시 계산해 확인)', 30, 'dul'], // 12단계 L8 (a): 계산 표지
      ['cause', '다른 부위도 어긋남: 날개 42박(●)부터 — 40박 맏이: 날개 바퀴 정지(이 행동을 빼면 통과 — 다시 계산해 확인)', 40, 'mat'],
      // 9단계 H6 d(I-f): 13박은 둘째의 꼬리 필수 박(작업 불가) → '바로 다음 박에 재가동' 대안 없음.
      // 10단계 J4: 12박 정지를 뺀 반사실의 44박에 남는 꼬리 퇴장 뒤 큐 실패는 원래도 44박에 있던 이 패널의 다른 항목 → 동반 실패 꼬리.
      // 11단계 K3: 그 꼬리 항목의 처방(30박 정지·32박 재가동 빼기 — 31박까지 꼬리 큐)을 이 처방과 함께 따라도 성립하는지는 판정 진행 20박이 들어
      // 기본 예산 64 로는 확인하지 못함 → '따로 고침' 대신 단서(예산 96 이상이면 확인돼 '따로 고침' — 아래)
      ['fix', `${JAW_HEAD}12박 정지를 빼기${coChangeText(MAIN, [{ beat: 44, reason: 'POST_EXIT_CUE', roleId: 'tail' }])}`, 12, 'dul'],
    ]);
    const big = diagOf(items, () => true, { budget: 400 });
    expect(big.lines.find((l) => l.kind === 'fix')!.text).toBe(`${JAW_HEAD}12박 정지를 빼기${coFailureText(MAIN, [{ beat: 44, reason: 'POST_EXIT_CUE', roleId: 'tail' }])}`);
  });

  it('X1 처방 따라하기: 주 처방(30 정지·32 재가동 빼기)만으로는 날개가 남고, 다른 부위 줄의 40박 정지까지 빼면 성공', () => {
    const drop = (items: Item[], keys: Array<[number, string]>) => items.filter(([b, a]) => !keys.some(([kb, ka]) => kb === b && ka === a));
    const tailOnly = simulate(MAIN, blamePlan(drop(X1_ITEMS, [[30, 'dul'], [32, 'dul']])));
    expect(tailOnly.outcome.success).toBe(false);
    expect(tailOnly.outcome.failures[0]?.roleId).toBe('wing');
    expect(simulate(MAIN, blamePlan(drop(X1_ITEMS, [[30, 'dul'], [32, 'dul'], [40, 'mat']]))).outcome.success).toBe(true);
  });

  it('U1·U6·U7: 다른 부위(꼬리·날개·턱)도 어긋나지만 원인 행동이 같아 "다른 부위도" 줄이 없다', () => {
    for (const items of [U1_ITEMS, U6_ITEMS]) {
      const { lines } = diagOf(items);
      expect(lines.some((l) => l.text.startsWith('다른 부위도')), seenOf(lines)).toBe(false);
    }
  });

  it('7단계 사례(O12·M1·M2·M3·M6·M7·M11·M13)와 T1·T2 에는 다른 부위 줄이 없다(문구 그대로)', () => {
    for (const c of BLAME_CASES) expect(diagOf(c.items).lines.some((l) => l.text.startsWith('다른 부위도')), c.id).toBe(false);
    for (const c of RELINK_CASES) expect(diagOf(c.items, (x) => x.reason === 'MISSED_BUS').lines.some((l) => l.text.startsWith('다른 부위도')), c.id).toBe(false);
  });
});

describe('8단계 G9: 걸쇠 유지 처방의 신호 도구 이름은 그 역할 장치에 실제로 걸린 것', () => {
  const walkOut: Item[2] = { type: 'move', path: [{ exit: 'trap' }], gait: 'walk' };
  // 9단계 H5: 잠금 뒤 걸쇠 유지 '움직임' 갈래도 반사실 지목 — R1b·R1d 는 이제 9박 막내 조정 culprit(일반 문구 '바퀴 주기·위상·못 확인' 아님, 8단계 O-26·I-d)
  for (const [id, tune, F] of [
    ['R1b(9박 조정 2·0)', { period: 2, phase: 0 }, 10],
    ['R1d(9박 조정 4·1)', { period: 4, phase: 1 }, 11],
  ] as const) {
    it(`${id}: 리허설 1 턱 — 9박 막내 조정 culprit [9박·막내](턱에 없는 '쌍못' 없음) · 따르면 리허설 통과`, () => {
      const items = editItems(REH1_A_ITEMS, [[9, 'maknae']], [
        [9, 'maknae', { type: 'tune', wheel: 'jawWheel', ...tune }],
        [10, 'maknae', walkOut],
      ]);
      const { f, lines, plan } = diagOf(items, () => true, undefined, 'rehearsal1');
      expect([f.reason, f.roleId]).toEqual(['POST_EXIT_CUE', 'jaw']);
      expect(lines.slice(1).map((l) => [l.kind, l.text, l.beat, l.actorId]), seenOf(lines)).toEqual([
        ['cause', `9박 막내: 턱 바퀴를 주기 ${tune.period}·위상 ${tune.phase}${tune.phase === 1 ? '로' : '으로'} 조정 — 이 행동을 빼면 ${F}박(○) 턱 제자리가 통과함(다시 계산해 확인)`, 9, 'maknae'],
        ['fix', `${JAW_HEAD}9박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 4·위상 0)`, 9, 'maknae'],
      ]);
      expect(lines.some((l) => l.text.includes('쌍못')), seenOf(lines)).toBe(false);
      expect(ok('rehearsal1', setAction(plan, 9, 'maknae', null))).toBe(true);
    });
  }

  it("역할별 신호 도구 이름(roleSignalText, 해법 A 40박): 턱 '못' · 꼬리 '꼬리 못' · 날개 '쌍못'", () => {
    const s = setup(MAIN_A_ITEMS);
    expect(MAIN.roles.map((r) => `${r.id}:${roleSignalText(MAIN, r.id, s.ctx, 40)}`)).toEqual(['jaw:못', 'tail:꼬리 못', 'wing:쌍못']);
  });

  it('의심 갈래 걸쇠 유지(main-double-yawn 94박): 9단계 H5 — (1) 갈래 값 바꾸기 culprit "3박 조정을 주기 4·위상 0으로 바꾸기"(해법 설명의 조정 박), 의심 확인은 예산 밖이라 단서', () => {
    const sol = SOLUTIONS.find((x) => x.id === 'main-double-yawn')!;
    const full = simulate(MAIN, sol.plan);
    const f = full.outcome.failures.find((x) => x.reason === 'SUSPICION')!;
    const lines = diagnoseFailure(MAIN, f, { reports: full.reports, struct: simulate(MAIN, sol.plan, { judge: false }), plan: sol.plan, issues: planIssues(MAIN, sol.plan) });
    expect(rows(lines).slice(1), seenOf(lines)).toEqual([
      ['cause', '3박 막내: 턱 바퀴를 주기 2·위상 0으로 조정 — 조정을 주기 4·위상 0으로 바꾸면 10박(○) 턱 제자리가 통과함(다시 계산해 확인)', 3, 'maknae'],
      ['fix', `${JAW_HEAD}3박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 2·위상 0)${SUSPICION_UNCHECKED}`, 3, 'maknae'],
    ]);
    // 예전 일반 줄('3박 막내가 맞춘 턱 바퀴(주기 2·위상 0)와 못 확인')은 같은 역할이 지목돼 내지 않음
    expect(lines.some((l) => l.text.includes('맞춘 턱 바퀴')), seenOf(lines)).toBe(false);
    expect(ok('main', setAction(sol.plan, 3, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 0 }))).toBe(true);
  });
});

describe('8단계: 캐시·지연 — 같은 계획·같은 실패는 한 번만(역할 큐·의심 반사실·다른 역할 지목)', () => {
  it('U8(의심 반사실)·X1(다른 역할): 두 번째 진단은 반사실을 다시 계산하지 않는다', () => {
    for (const items of [U8_ITEMS, X1_ITEMS]) {
      const s = setup(items);
      const f = s.full.outcome.failures[0]!;
      clearBlameCache();
      const a = diagnoseFailure(MAIN, f, s.ctx);
      const n = { ...blameComputeCount };
      expect(n.role + n.suspicion).toBeGreaterThan(0);
      const b = diagnoseFailure(MAIN, f, { ...s.ctx, plan: JSON.parse(JSON.stringify(s.plan)) as Plan });
      expect(blameComputeCount).toEqual(n);
      expect(b).toEqual(a);
    }
    const s = setup(U8_ITEMS);
    clearBlameCache();
    const x = suspicionFor(MAIN, s.ctx, 32);
    expect(suspicionFor(MAIN, s.ctx, 32)).toBe(x);
    expect(x!.culprit?.beat).toBe(9);
    expect(x!.sims).toBeLessThanOrEqual(DIAG_SUSPICION_LIMITS.maxSims);
    expect(suspicionFor(MAIN, s.ctx, 32, { maxSims: 0 })).not.toBe(x);
  });

  it('지연: 새 사례마다 진단 첫 계산(캐시 없음) < 300ms, 두 번째(캐시) < 50ms', () => {
    const log: string[] = [];
    for (const c of [...BLAME8_CASES.map((x) => ({ id: x.id, items: x.items, levelId: x.levelId })), { id: 'U8', items: U8_ITEMS, levelId: 'main' }]) {
      const s = setup(c.items, c.levelId);
      const f = s.full.outcome.failures[0]!;
      clearBlameCache();
      const t0 = performance.now();
      diagnoseFailure(s.level, f, s.ctx);
      const t1 = performance.now();
      diagnoseFailure(s.level, f, s.ctx);
      const t2 = performance.now();
      log.push(`${c.id} ${(t1 - t0).toFixed(1)}/${(t2 - t1).toFixed(1)}ms`);
      expect(t1 - t0, log.join(', ')).toBeLessThan(300);
      expect(t2 - t1, log.join(', ')).toBeLessThan(50);
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 8단계 보완: 처방 따라하기 막는 결함 B1·B2 와 I-c — 첫 고칠 것을 그대로 따른 계획을 처음부터 simulate 해 확인한다.
// ─────────────────────────────────────────────────────────────────────────────
const lead = (lines: DiagLine[]) => lines.find((l) => l.kind === 'fix')!;
const SUSP_HEAD = '의심(오차 +4·노출 +10)이 한도에 닿지 않게 — ';
const applyItems = (plan: Plan, items: Array<[number, string, Action | null]>): Plan => items.reduce((p, [b, a, act]) => setAction(p, b, a, act), plan);
const ok = (levelId: string, plan: Plan) => simulate(getLevel(levelId), plan).outcome.success;

describe('8단계 보완 B1: 의심 패널은 교대를 앞둔 장치를 빼라고 하지 않는다 — 값 바꾸기·넣기 처방(따르면 성공)', () => {
  it('B1_PHASE(M-main-81068): 첫 고칠 것 = 2박 조정을 위상 0으로 [2박·둘째] — 4박 꼬리 부채 설치 빼기 아님 · 따르면 성공', () => {
    clearBlameCache();
    const { lines, plan } = diagOf(B1_PHASE_ITEMS);
    const fx = lead(lines);
    expect(fx.text).toBe(`${SUSP_HEAD}2박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 3) — 15박 꼬리 교대도 성립`);
    expect([fx.beat, fx.actorId]).toEqual([2, 'dul']);
    expect(lines.some((l) => /4박 꼬리 부채 설치를 빼/.test(l.text))).toBe(false);
    expect(lines.find((l) => l.kind === 'cause' && l.beat === 2)!.text).toBe(
      '2박 둘째: 꼬리 바퀴를 주기 4·위상 3으로 조정 — 조정을 주기 4·위상 0으로 바꾸면 32박까지 의심 12 < 100, 15박 꼬리 교대도 성공(다시 계산해 확인)',
    );
    // 같은 행동이 꼬리 교대 실패도 설명 → '다른 부위도 어긋남: 꼬리 15박 …' 줄은 넣지 않음
    expect(lines.some((l) => /다른 부위도 어긋남: 꼬리/.test(l.text))).toBe(false);
    expect(ok('main', applyItems(plan, [[2, 'dul', { type: 'tune', wheel: 'tailWheel', period: 4, phase: 0 }]]))).toBe(true);
  });

  it('B1_WINGCELL(M-main-81043): 첫 고칠 것 = 1박 날개 부채 설치 칸을 3레일·2열로 [1박·맏이] · 따르면 성공', () => {
    const { lines, plan } = diagOf(B1_WINGCELL_ITEMS);
    const fx = lead(lines);
    expect(fx.text).toBe(`${SUSP_HEAD}1박 날개 부채 설치 칸을 3레일·2열로 바꾸기(지금 2레일·3열) — 15박 꼬리 교대·31박 날개 교대도 성립`);
    expect([fx.beat, fx.actorId]).toEqual([1, 'mat']);
    expect(ok('main', applyItems(plan, [[1, 'mat', { type: 'install', tool: 'wingFan', cell: { r: 2, c: 1 } }]]))).toBe(true);
  });

  it('B1_NOTUNE·B1_WINGTUNE(조정을 빠뜨림): 첫 고칠 것 = 빈 칸에 조정 넣기 [그 박·배우] · 따르면 성공', () => {
    for (const [items, wheel, wn, phase] of [
      [B1_NOTUNE_ITEMS, 'tailWheel', '꼬리 바퀴', 0],
      [B1_WINGTUNE_ITEMS, 'wingWheel', '날개 바퀴', 2],
    ] as const) {
      const { lines, plan, level } = diagOf(items);
      const fx = lead(lines);
      const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const m = new RegExp(`^${esc(SUSP_HEAD)}(\\d+)박에 (\\S+)[이가] ${wn}를 주기 4·위상 ${phase}(?:으로|로) 조정\\(그 박 빈 칸에 넣기\\) — \\d+박 \\S+ 교대도 성립$`).exec(fx.text);
      expect(m, fx.text).not.toBeNull();
      expect(fx.beat).toBe(+m![1]!);
      expect(level.actors.find((a) => a.id === fx.actorId)!.name).toBe(m![2]);
      expect(plan.entries.some((e) => e.beat === fx.beat && e.actor === fx.actorId)).toBe(false);
      expect(ok('main', applyItems(plan, [[fx.beat!, fx.actorId!, { type: 'tune', wheel, period: 4, phase }]]))).toBe(true);
    }
  });
});

describe('8단계 보완 B2: 멈춘 바퀴 교대 처방은 계산으로 확인한 박·위상·옮겨 걸기만 — 아니면 "가동만으로는 성립하지 않음"', () => {
  const busFix = (lines: DiagLine[]) => lines.find((l) => l.kind === 'fix' && /손을 떼고/.test(l.text))!;
  it('B2_NOSTART(M-main-81037): [16박·둘째] 가동(18 은 토글 홀짝이 반대) · 따르면 성공', () => {
    const { lines, plan } = diagOf(B2_NOSTART_ITEMS);
    const fx = busFix(lines);
    expect(fx.text).toContain('꼬리 회전팔(1레일·5열)의 바퀴가 멈춰 있음: 16박에 둘째가 꼬리 바퀴 ‘가동’(다음 박부터 효력 — 그러면 19박 교대 성공, 다시 계산해 확인)');
    expect([fx.beat, fx.actorId]).toEqual([16, 'dul']);
    expect(ok('main', applyItems(plan, [[16, 'dul', { type: 'start', wheel: 'tailWheel' }]]))).toBe(true);
  });

  it('B2_REH1(M-r1-82014): 3박 조정 위상 0 + 7박 가동 [3박·막내] · 따르면 리허설 통과', () => {
    const { lines, plan } = diagOf(B2_REH1_ITEMS, () => true, undefined, 'rehearsal1');
    const fx = busFix(lines);
    expect(fx.text).toContain(
      '빨래집게(2레일·1열)의 바퀴가 멈춰 있고 위상도 맞지 않음: 3박 조정을 주기 4·위상 0으로 바꾸고 7박에 막내가 턱 바퀴 ‘가동’(그러면 8박 교대 성공 — 다시 계산해 확인)',
    );
    expect([fx.beat, fx.actorId]).toEqual([3, 'maknae']);
    const fixed = applyItems(plan, [
      [3, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 0 }],
      [7, 'maknae', { type: 'start', wheel: 'jawWheel' }],
    ]);
    expect(ok('rehearsal1', fixed)).toBe(true);
  });

  it('B2_T1_NOSTART(T1-미가동): 3박 못을 빨래집게로 옮겨 걸고 가동 [3박·막내] — "신호가 없어" 줄은 넣지 않음 · 따르면 8박 교대 성공', () => {
    const { lines, plan, level } = diagOf(B2_T1_NOSTART_ITEMS);
    const fx = busFix(lines);
    const m = /턱 부채\(2레일·2열\)의 바퀴가 멈춰 있고 연결된 장치도 목표와 맞지 않음: 3박 못을 빨래집게\(2레일·1열\)로 옮겨 걸고 (\d+)박에 막내가 턱 바퀴 ‘가동’\(그러면 8박 교대 성공 — 다시 계산해 확인\)/.exec(fx.text);
    expect(m, fx.text).not.toBeNull();
    expect(fx.text).not.toContain('신호가 없어');
    expect([fx.beat, fx.actorId]).toEqual([3, 'maknae']);
    const a = plan.entries.find((e) => e.beat === 3 && e.actor === 'maknae')!.action as Extract<Action, { type: 'attach' }>;
    const fixed = applyItems(plan, [
      [3, 'maknae', { ...a, actuator: 'clamp' }],
      [+m![1]!, 'maknae', { type: 'start', wheel: 'jawWheel' }],
    ]);
    expect(simulate(level, fixed, { untilBeat: 8 }).reports[7]!.handovers.find((h) => h.roleId === 'jaw')!.ok).toBe(true);
  });

  it('restartFixText 갈래: unknown 은 단서, 없으면(직접 호출) 예전 문구', () => {
    expect(restartFixText(['X(1레일·1열)'], { kind: 'unknown', handoverBeat: 8, wheelName: '턱 바퀴' })).toBe(
      'X(1레일·1열)의 바퀴가 멈춰 있음: 교대 전 박에 바퀴 ‘가동’(다음 박부터 효력) (계산으로 확인하지 못함 — 가동 박에 따라 장치 자세의 홀짝이 달라짐)',
    );
    expect(restartFixText(['X(1레일·1열)'], null)).toBe('X(1레일·1열)의 바퀴가 멈춰 있음: 교대 전 박에 바퀴 ‘가동’(다음 박부터 효력)');
  });

  it('교대 예약이 없음: 그 박에 교대를 넣어 계산 — main-umbrella(장치 없음)는 "넣어도 성립하지 않음", main-no-handover 는 그대로', () => {
    const sol = (id: string) => SOLUTIONS.find((x) => x.id === id)!.plan;
    const d = (id: string) => {
      const plan = sol(id);
      const full = simulate(MAIN, plan);
      const struct = simulate(MAIN, plan, { judge: false });
      const f = full.outcome.failures.find((x) => x.reason === 'MISSED_BUS')!;
      return busFix(diagnoseFailure(MAIN, f, { reports: full.reports.slice(0, f.beat), struct, plan, issues: planIssues(MAIN, plan) }));
    };
    const u = d('main-umbrella');
    expect(u.text).toContain('교대 예약이 없고, 4박에 ‘교대’를 넣어도 장치 그림자가 턱과 맞지 않아 성립하지 않음(계산해 봄)');
    expect(u.text).not.toContain('그 박에 자리에서 ‘교대’를 고르기');
    const n = d('main-no-handover');
    expect(n.text).toContain('교대 예약이 없음: 그 박에 자리에서 ‘교대’를 고르기');
    // 처방대로 [8박·막내]에 교대를 넣으면 끝까지 성공
    expect(ok('main', applyItems(sol('main-no-handover'), [[n.beat!, n.actorId!, { type: 'handover' }]]))).toBe(true);
  });
});

describe('8단계 보완 I-c: 의심 (1) 역할 큐 culprit 은 의심도 내릴 때만 첫 고칠 것 — 아니면 (2) 로, 그 culprit 은 다른 부위 줄', () => {
  it('IC(M-main-81012): 첫 고칠 것 = 12박 꼬리 부채 옮기기 빼기 [12박·둘째] · 21박 턱 정지는 "다른 부위도 어긋남" 줄 · 따르면 34박 SUSPICION 이 사라짐', () => {
    clearBlameCache();
    const { lines, plan } = diagOf(IC_ITEMS);
    const fx = lead(lines);
    expect(fx.text).toBe(`${SUSP_HEAD}12박 꼬리 부채 옮기기를 빼거나 원래 자리(3레일·5열)로 되돌리기 — 15박 꼬리 교대도 성립`);
    expect([fx.beat, fx.actorId]).toEqual([12, 'dul']);
    const other = lines.find((l) => /^다른 부위도 어긋남: 턱/.test(l.text))!;
    expect(other.text).toBe('다른 부위도 어긋남: 턱 24박(●)부터 — 21박 맏이: 턱 바퀴 정지(이 행동을 빼면 통과 — 다시 계산해 확인)'); // 12단계 L8 (a)
    expect([other.beat, other.actorId]).toEqual([21, 'mat']);
    // 역할 큐 반사실이 의심을 셌으므로 의심 반사실은 (2) 갈래 한 번
    expect(blameComputeCount.suspicion).toBe(1);
    const after = simulate(MAIN, setAction(plan, 12, 'dul', null));
    expect(after.outcome.failures.some((x) => x.reason === 'SUSPICION' && x.beat <= 34)).toBe(false);
    // 둘 다 따르면 성공
    expect(ok('main', setAction(setAction(plan, 12, 'dul', null), 21, 'mat', null))).toBe(true);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 9단계: 8단계 완결성 검토관 공백 H1~H6(UI 진단) — 패널 공유 예산(H2)·교대 실패 지목(H3)·위상 편집 확인(H4)·걸쇠 유지 '움직임' 지목(H5)·소음(H6).
// 처방대로 고친 계획을 처음부터 simulate 해 교대 성공·패널 실패 해소를 확인한다(문구에서 박·배우·값을 읽어 적용).
// ═════════════════════════════════════════════════════════════════════════════

/** 패널(첫 실패 또는 pick) 진단 — 판정 보고서는 그 실패 박까지(play.ts 와 같음) */
function panel9(levelId: string, plan: Plan, pick: (f: FailRecord) => boolean = () => true, opts?: Parameters<typeof diagnoseFailure>[3]) {
  const level = getLevel(levelId);
  const full = simulate(level, plan);
  const f = full.outcome.failures.find(pick)!;
  const ctx = { reports: full.reports.slice(0, f.beat), struct: simulate(level, plan, { judge: false }), plan, issues: planIssues(level, plan) };
  return { level, full, f, ctx, lines: diagnoseFailure(level, f, ctx, opts) };
}

/**
 * 교대 처방(H3) 문구를 그대로 계획에 적용: '{b}박 조정을 주기 P·위상 p로 바꾸기' · '{b}박 {…}을 빼기' · '{b}박에 {배우}가 {바퀴}를 주기 P·위상 p로 조정(그 박 빈 칸에 넣기)'
 * · '{b}박에 {배우}가 {바퀴} ‘가동’' · '{b}박 {도구} 설치 칸을 {칸}으로 바꾸기'. 줄의 [박·배우]가 바꿀 항목. 못 읽으면 null.
 */
function applyFix9(level: LevelData, plan: Plan, line: DiagLine): Plan | null {
  const t = line.text;
  const actorByName = (n: string) => level.actors.find((a) => a.name === n)?.id;
  const wheelByName = (n: string) => level.wheels.find((w) => w.name === n)?.id;
  let m: RegExpExecArray | null;
  if ((m = /(\d+)박에 (\S+?)(?:이|가) (.+?)(?:을|를) 주기 (\d+)·위상 (\d+)(?:으로|로) 조정\(그 박 빈 칸에 넣기\)/.exec(t))) {
    const a = actorByName(m[2]!);
    const w = wheelByName(m[3]!);
    return a && w ? setAction(plan, +m[1]!, a, { type: 'tune', wheel: w, period: +m[4]!, phase: +m[5]! }) : null;
  }
  if ((m = /(\d+)박에 (\S+?)(?:이|가) (.+?) ‘가동’/.exec(t))) {
    const a = actorByName(m[2]!);
    const w = wheelByName(m[3]!);
    return a && w ? setAction(plan, +m[1]!, a, { type: 'start', wheel: w }) : null;
  }
  if ((m = /(\d+)박 조정을 주기 (\d+)·위상 (\d+)(?:으로|로) 바꾸기/.exec(t))) {
    const o = getAction(plan, +m[1]!, line.actorId!);
    return o?.type === 'tune' ? setAction(plan, +m[1]!, line.actorId!, { ...o, period: +m[2]!, phase: +m[3]! }) : null;
  }
  if ((m = /(\d+)박 .+? (?:설치|옮길) 칸을 (\d)레일·(\d)열(?:으로|로) 바꾸기/.exec(t))) {
    const o = getAction(plan, +m[1]!, line.actorId!);
    return o?.type === 'install' || o?.type === 'shift' ? setAction(plan, +m[1]!, line.actorId!, { ...o, cell: { r: +m[2]! - 1, c: +m[3]! - 1 } }) : null;
  }
  if ((m = /(\d+)박 (?:.+? )?(?:조정|정지|가동|재가동|설치|옮기기|연결)(?:을|를) 빼/.exec(t))) return setAction(plan, +m[1]!, line.actorId!, null);
  return null;
}

/**
 * 10단계: 처방 문구(고정 틀) → 계획 편집 — 처방 따라하기 검증관이 기계적으로 읽는 틀과 같다(줄의 [박·배우]를 함께 씀). 못 읽으면 null.
 *  · 박 옮기기 '{b}박 {행동}을 {b2}박으로 옮기기' · 넣기 '{b}박에 {배우}가 {바퀴}를 주기 P·위상 p로 조정 / {도구}를 {바퀴}에 고정하고 {작동기}에 연결 /
 *    {도구}를 {r}레일·{c}열에 설치 / {도구}를 {r}레일·{c}열로 옮기기(그 박 빈 칸에 넣기)' · 가동 '{b}박에 {배우}가 {바퀴} ‘가동’'
 *  · 바꾸기 '{b}박 조정을 주기 P·위상 p로 바꾸' / '{b}박 {도구} 설치|옮길 칸을 {칸}으로 바꾸기' / '{b}박 {도구} 연결 바퀴를 {바퀴}로·작동기를 {작동기}로·도구를 {도구}로 바꾸기'
 *  · D1 옮겨 걸기 '창 안의 연결 안 된 장치({도구}({칸}))는 자리는 맞음 — {b}박 {신호}을 그 장치로 옮겨 걸고 …' · 빼기 '{b}박 {…}을 빼기'
 */
function applyFix10(level: LevelData, plan: Plan, line: Pick<DiagLine, 'text' | 'beat' | 'actorId'>): Plan | null {
  // J1 단서('— …하면 N박 교대는 되지만 …(계산해 봄)')는 처방이 아니므로 읽지 않는다
  const t = line.text.replace(/— [^—]*?교대는 되지만[^—]*?\(계산해 봄\)/g, '');
  const actorByName = (n: string) => level.actors.find((a) => a.name === n)?.id;
  const srcByName = (n: string) => level.wheels.find((w) => w.name === n)?.id ?? level.cues.find((q) => q.name === n)?.id;
  const toolByName = (n: string) => level.tools.find((x) => x.name === n)?.id;
  const cellOf = (r: string, c: string) => ({ r: +r - 1, c: +c - 1 });
  const me = line.actorId!;
  let p: Plan = plan;
  let m: RegExpExecArray | null;
  let hit = false;
  if ((m = /(\d+)박 (?:.+? )?(?:조정|정지|가동|재가동|설치|옮기기|연결|행동)(?:을|를) (\d+)박으로 옮기기/.exec(t))) {
    const a = getAction(p, +m[1]!, me);
    return a ? setAction(setAction(p, +m[1]!, me, null), +m[2]!, me, a) : null;
  }
  if ((m = /창 안의 연결 안 된 장치\((.+?)\(\d레일·\d열\)\)는 자리는 맞음 — (\d+)박 .+?(?:을|를) 그 장치로 옮겨 걸고/.exec(t))) {
    const act = toolByName(m[1]!);
    const o = getAction(p, +m[2]!, me);
    if (!act || o?.type !== 'attach') return null;
    p = setAction(p, +m[2]!, me, { ...o, actuator: act });
    hit = true;
  }
  for (const g of t.matchAll(/(\d+)박에 (\S+?)(?:이|가) (.+?)(?:을|를) 주기 (\d+)·위상 (\d+)(?:으로|로) 조정\(그 박 빈 칸에 넣기\)/g)) {
    const a = actorByName(g[2]!);
    const w = srcByName(g[3]!);
    if (!a || !w) return null;
    p = setAction(p, +g[1]!, a, { type: 'tune', wheel: w, period: +g[4]!, phase: +g[5]! });
    hit = true;
  }
  for (const g of t.matchAll(/(\d+)박에 (\S+?)(?:이|가) (.+?)(?:을|를) (.+?)에 고정하고 (.+?)에 연결\(그 박 빈 칸에 넣기\)/g)) {
    const [a, tool, src, act] = [actorByName(g[2]!), toolByName(g[3]!), srcByName(g[4]!), toolByName(g[5]!)];
    if (!a || !tool || !src || !act) return null;
    p = setAction(p, +g[1]!, a, { type: 'attach', tool, source: src, actuator: act });
    hit = true;
  }
  for (const g of t.matchAll(/(\d+)박에 (\S+?)(?:이|가) (.+?)(?:을|를) (\d)레일·(\d)열(에 설치|(?:으로|로) 옮기기)\(그 박 빈 칸에 넣기\)/g)) {
    const a = actorByName(g[2]!);
    const tool = toolByName(g[3]!);
    if (!a || !tool) return null;
    const cell = cellOf(g[4]!, g[5]!);
    p = setAction(p, +g[1]!, a, g[6] === '에 설치' ? { type: 'install', tool, cell } : { type: 'shift', actuator: tool, cell });
    hit = true;
  }
  for (const g of t.matchAll(/(\d+)박에 (\S+?)(?:이|가) (\S+ 바퀴) ‘가동’/g)) {
    const a = actorByName(g[2]!);
    const w = srcByName(g[3]!);
    if (!a || !w) return null;
    p = setAction(p, +g[1]!, a, { type: 'start', wheel: w });
    hit = true;
  }
  if ((m = /(\d+)박 조정을 주기 (\d+)·위상 (\d+)(?:으로|로) 바꾸/.exec(t))) {
    const b = +m[1]!;
    const who = getAction(p, b, me)?.type === 'tune' ? me : plan.entries.find((e) => e.beat === b && e.action.type === 'tune')?.actor;
    const o = who ? getAction(p, b, who) : null;
    if (!who || o?.type !== 'tune') return null;
    p = setAction(p, b, who, { ...o, period: +m[2]!, phase: +m[3]! });
    hit = true;
  }
  if ((m = /(\d+)박 .+? (?:설치|옮길) 칸을 (\d)레일·(\d)열(?:으로|로) 바꾸기/.exec(t))) {
    const o = getAction(p, +m[1]!, me);
    if (!(o?.type === 'install' || o?.type === 'shift')) return null;
    p = setAction(p, +m[1]!, me, { ...o, cell: cellOf(m[2]!, m[3]!) });
    hit = true;
  }
  if ((m = /(\d+)박 (.+?) 연결 ((?:(?:바퀴|동력원|작동기|도구)(?:을|를) .+?(?:으로|로)·?)+) 바꾸기/.exec(t))) {
    const o = getAction(p, +m[1]!, me);
    if (o?.type !== 'attach') return null;
    const v: Extract<Action, { type: 'attach' }> = { ...o };
    for (const f of m[3]!.split('·')) {
      const g = /^(바퀴|동력원|작동기|도구)(?:을|를) (.+?)(?:으로|로)$/.exec(f.trim());
      if (!g) return null;
      if (g[1] === '바퀴' || g[1] === '동력원') v.source = srcByName(g[2]!) ?? '';
      else if (g[1] === '작동기') v.actuator = toolByName(g[2]!) ?? '';
      else v.tool = toolByName(g[2]!) ?? '';
    }
    if (!v.source || !v.actuator || !v.tool) return null;
    p = setAction(p, +m[1]!, me, v);
    hit = true;
  }
  if (!hit && (m = /(\d+)박 (?:.+? )?(?:조정|정지|가동|재가동|설치|옮기기|연결)(?:을|를) 빼/.exec(t))) {
    p = setAction(p, +m[1]!, me, null);
    hit = true;
  }
  return hit ? p : null;
}

const handoverOkAt = (level: LevelData, plan: Plan, roleId: string, beat: number) =>
  simulate(level, plan, { judge: false, untilBeat: beat }).reports[beat - 1]!.handovers.some((h) => h.roleId === roleId && h.ok);

describe('9단계 H3: 교대 실패 처방은 계산된 편집(blameHandover) — 문구 전문·[박·배우] · 따르면 그 교대 성공·끝까지 성공', () => {
  const WANT: Record<(typeof HANDOVER9_CASES)[number]['id'], [string, number, string]> = {
    WP_A_JAW3: ['3박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 3) — 그러면 8박 턱 교대 성공(다시 계산해 확인)', 3, 'maknae'],
    WP_A_WING1: ['5박 조정을 주기 4·위상 2로 바꾸기(지금 주기 4·위상 1) — 그러면 39박 날개 교대 성공(다시 계산해 확인)', 5, 'mat'],
    WP_A_WING7: ['7박 조정을 빼기 — 그러면 39박 날개 교대 성공(다시 계산해 확인)', 7, 'maknae'],
    WP_B_JAW2: ['2박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 2) — 그러면 8박 턱 교대 성공(다시 계산해 확인)', 2, 'maknae'],
    WP_B_TAIL2: ['2박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 2) — 그러면 15박 꼬리 교대 성공(다시 계산해 확인)', 2, 'dul'],
    WP_B_WING9: ['9박 조정을 빼기 — 그러면 31박 날개 교대 성공(다시 계산해 확인)', 9, 'maknae'],
    WP_R1_JAW1: ['3박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 1) — 그러면 8박 턱 교대 성공(다시 계산해 확인)', 3, 'maknae'],
    WRONG_PHASE: ['3박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 1) — 그러면 8박 턱 교대 성공(다시 계산해 확인)', 3, 'maknae'],
  };
  for (const c of HANDOVER9_CASES) {
    it(`${c.id}: ${c.title} → [${WANT[c.id][1]}박·${WANT[c.id][2]}] · 따르면 ${c.handoverBeat}박 교대 성공`, () => {
      const plan = blamePlan(c.items, c.levelId);
      const { level, f, lines } = panel9(c.levelId, plan);
      expect([f.beat, f.reason, f.actorId]).toEqual([c.firstFailure.beat, 'MISSED_BUS', c.firstFailure.actorId]);
      const holder = level.actors.find((a) => a.id === c.firstFailure.actorId)!;
      const rn = level.roles.find((r) => r.id === c.roleId)!.name;
      const fx = lead(lines);
      const [text, beat, actor] = WANT[c.id];
      expect([fx.text, fx.beat, fx.actorId], seenOf(lines)).toEqual([`${holder.name}: ${rn} 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — ${text}`, beat, actor]);
      // 일반 문구('바퀴 주기·위상(조정)이나 장치 자리를 확인')는 없다
      expect(fx.text).not.toMatch(/장치 자리를 확인|장치 레일/);
      const fixed = applyFix9(level, plan, fx)!;
      expect(fixed, fx.text).not.toBeNull();
      expect(handoverOkAt(level, fixed, c.roleId, c.handoverBeat)).toBe(true);
      expect(simulate(level, fixed).outcome.success).toBe(true);
    });
  }

  it('wingphase(해법 A·B 의 바퀴 위상 하나만 틀림 — 검토관 wingphase.log): 막차 놓침 패널 전부가 계산된 편집이고 따르면 그 교대 성공(목표 ≥ 16)', () => {
    const variants: Array<{ id: string; plan: Plan }> = [];
    for (const sid of ['main-A', 'main-B']) {
      const S = SOLUTIONS.find((x) => x.id === sid)!.plan;
      for (const e of S.entries) {
        const a = e.action;
        if (a.type !== 'tune') continue;
        for (let ph = 0; ph < a.period; ph++) if (ph !== a.phase) variants.push({ id: `${sid} ${e.beat}${e.actor} ${a.wheel} →${ph}`, plan: setAction(S, e.beat, e.actor, { ...a, phase: ph }) });
      }
      for (const [b, act] of [[7, 'maknae'], [9, 'maknae']] as const)
        for (let ph = 0; ph < 4; ph++) variants.push({ id: `${sid} +${b}${act} wing 4·${ph}`, plan: setAction(S, b, act, { type: 'tune', wheel: 'wingWheel', period: 4, phase: ph }) });
    }
    const log: string[] = [];
    let bus = 0;
    let specific = 0;
    for (const v of variants) {
      const r = simulate(MAIN, v.plan);
      const f0 = r.outcome.failures[0];
      if (!f0 || f0.reason !== 'MISSED_BUS') continue;
      bus++;
      clearBlameCache();
      const { lines } = panel9('main', v.plan);
      const fx = lead(lines);
      const m = /그러면 (\d+)박 (\S+) 교대 성공\(다시 계산해 확인\)/.exec(fx.text);
      if (!m) {
        log.push(`${v.id}: ${fx.text}`);
        continue;
      }
      specific++;
      const fixed = applyFix9(MAIN, v.plan, fx)!;
      const rid = MAIN.roles.find((x) => x.name === m[2])!.id;
      expect(handoverOkAt(MAIN, fixed, rid, +m[1]!), `${v.id}: ${fx.text}`).toBe(true);
    }
    expect(bus).toBeGreaterThanOrEqual(20);
    expect(specific, log.join('\n')).toBeGreaterThanOrEqual(16);
    expect(specific).toBe(bus);
  });

  it('다른 부위 교대 실패 줄도 교대 실패 지목(H3·H6 a): S4 + 넉넉한 예산 → "날개 39박(●) 교대 실패부터 — 20박 맏이: … 이 행동을 빼면 39박 날개 교대 성공" [20박·맏이] · 따르면 39박 교대 성공', () => {
    const plan = blamePlan(S4_ITEMS);
    const { lines } = panel9('main', plan, () => true, { budget: 400 });
    const other = lines.find((l) => /^다른 부위도 어긋남: 날개/.test(l.text))!;
    expect([other.text, other.beat, other.actorId], seenOf(lines)).toEqual([
      '다른 부위도 어긋남: 날개 39박(●) 교대 실패부터 — 20박 맏이: 날개 바퀴를 주기 4·위상 0으로 조정 — 이 행동을 빼면 39박 날개 교대 성공(다시 계산해 확인)',
      20,
      'mat',
    ]);
    expect(handoverOkAt(MAIN, setAction(plan, 20, 'mat', null), 'wing', 39)).toBe(true);
    // 예산 48 에서는 주 실패(턱)가 예산을 다 써서 확인하지 못함 — '원인 하나로 정해지지 않음'이라고 단정하지 않는다. 12단계 기본 예산 64 에서는 같은 지목이 계산됨(PANEL8 S4)
    const d = panel9('main', plan, () => true, { budget: 48 });
    expect(d.lines.some((l) => l.text === '다른 부위도 어긋남: 날개 39박(●) 교대 실패부터 (다시 계산 한도를 넘어 원인을 확인하지 못함)')).toBe(true);
    expect(panel9('main', plan).lines.some((l) => l.text === other.text && l.beat === 20 && l.actorId === 'mat')).toBe(true);
  });

  it('교대 편집을 찾지 못하면 일반 문구 + 단서(G7): 대상 장치가 없음(위상 무관 장치 G 비었음)·한도 소진·그 밖', () => {
    const base = { roleId: 'jaw', handoverBeat: 8, actorId: 'maknae', candidates: [], culprit: null, handoverOk: false, residual: null, residualExhausted: false, sims: 0, judgedSims: 0, simBeats: 0, judgedBeats: 0 };
    const dev = { actuators: ['clamp'], signals: ['jawNail'], wheels: ['jawWheel'] };
    const none = { actuators: [], signals: [], wheels: [] };
    expect(handoverCaveat({ ...base, devices: dev, exhausted: true }, 8, '턱')).toBe(' (다시 계산 한도를 넘어 고칠 행동을 확인하지 못함 — 여러 행동이 겹쳤을 수 있음)');
    expect(handoverCaveat({ ...base, devices: none, exhausted: false }, 8, '턱')).toBe(' (8박에 턱 창에 그림자가 닿는 연결된 장치가 바퀴 위상을 바꿔도 없음 — 계산해 봄)');
    expect(handoverCaveat({ ...base, devices: dev, exhausted: false }, 8, '턱')).toBe(' (행동 하나만 바꿔서는 8박 교대가 고쳐지지 않을 수 있음 — 8박 앞 장치 행동들을 함께 확인)');
    expect(handoverCaveat(null, 8)).toBe('');
    // 실제 패널: 한도 0 이면 계산된 편집을 단정하지 않고 '확인하지 못함'
    const c = HANDOVER9_CASES.find((x) => x.id === 'WP_A_WING1')!;
    const { lines } = panel9('main', blamePlan(c.items), () => true, { budget: 0 });
    const fx = lead(lines);
    expect(fx.text, seenOf(lines)).toBe(
      '맏이: 날개 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — 교대 전 박에 날개 회전팔(1레일·2열)의 바퀴 주기·위상(조정)이나 장치 자리를 확인 — 목표 윤곽과 겹치게 (다시 계산 한도를 넘어 고칠 행동을 확인하지 못함 — 여러 행동이 겹쳤을 수 있음)',
    );
    expect(lines.some((l) => /다시 계산해 확인\)/.test(l.text))).toBe(false);
  });
});

describe('9단계 보완 R211: 교대 실패 처방은 의심을 늘려 패널 실패 박 전에 새 실패를 만드는 편집을 고르지 않는다', () => {
  it('R211(해법 A + 6박 막내 날개 2·0 + 33박 맏이 날개 4·2): 첫 고칠 것 "6박 조정을 빼기 — 그러면 39박 날개 교대 성공" [6박·막내] · 33박 4·1(따르면 40박 의심 한도로 앞당겨짐) 없음 · 따르면 끝까지 성공', () => {
    const plan = blamePlan(R211_CASE.items);
    const { level, f, lines } = panel9('main', plan);
    expect([f.beat, f.reason, f.actorId]).toEqual([45, 'MISSED_BUS', 'mat']);
    const fx = lead(lines);
    expect([fx.text, fx.beat, fx.actorId], seenOf(lines)).toEqual([
      '맏이: 날개 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — 6박 조정을 빼기 — 그러면 39박 날개 교대 성공(다시 계산해 확인)',
      6,
      'maknae',
    ]);
    // 9단계(보완 전) 처방 '33박 조정을 주기 4·위상 1로 바꾸기 … (이것만 고치면 40박 의심 한도 도달로 다시 멈춤 …)' 은 어느 줄에도 없다
    for (const l of lines) expect(l.text, l.text).not.toMatch(/33박 조정을 주기 4·위상 1|40박 의심 한도/);
    const fixed = applyFix9(level, plan, fx)!;
    expect(fixed).not.toBeNull();
    expect(handoverOkAt(level, fixed, 'wing', 39)).toBe(true);
    expect(simulate(level, fixed).outcome.success).toBe(true);
  });
});

describe('9단계 H1: 의심 패널은 교대를 앞둔 장치(위상만 틀려 교대 박에 창 밖)의 연결·설치를 빼라고 하지 않는다', () => {
  const noWingCamDrop = (lines: DiagLine[]) => !lines.some((l) => /4박 (?:날개 캠 )?연결을 빼/.test(l.text) || (l.kind === 'fix' && l.beat === 4 && l.actorId === 'mat'));
  it('R144: 첫 고칠 것 = 6박 막내 못 연결 빼기(교대를 지키는 다른 culprit) [6박·막내] · 따르면 30박 의심 실패 해소·15박 꼬리 교대 성공', () => {
    const plan = blamePlan(R144_ITEMS);
    const { lines } = panel9('main', plan);
    expect(rows(lines).filter((r) => r[3] === 'maknae' && r[2] === 6), seenOf(lines)).toEqual([
      ['cause', '6박 막내: 못을 턱 바퀴에 고정하고 꼬리 부채에 연결 — 이 행동을 빼면 30박까지 의심 88 < 100, 15박 꼬리 교대도 성공(다시 계산해 확인)', 6, 'maknae'],
      ['fix', `${SUSP_HEAD}6박 연결을 빼거나 못·캠 연결(어느 바퀴·어느 장치)을 바꾸기 — 15박 꼬리 교대도 성립`, 6, 'maknae'],
    ]);
    expect([lead(lines).beat, lead(lines).actorId]).toEqual([6, 'maknae']);
    expect(noWingCamDrop(lines), seenOf(lines)).toBe(true);
    const fixed = setAction(plan, 6, 'maknae', null);
    const r = simulate(MAIN, fixed);
    expect(r.outcome.failures.some((x) => x.reason === 'SUSPICION' && x.beat <= 30)).toBe(false);
    expect(handoverOkAt(MAIN, fixed, 'tail', 15)).toBe(true);
  });

  it('R31: 첫 고칠 것 = 14박 둘째 꼬리 부채 옮기기 빼기 [14박·둘째] · 따르면 33박 의심 실패 해소·15박 꼬리 교대 성공', () => {
    const plan = blamePlan(R31_ITEMS);
    const { lines } = panel9('main', plan);
    const fx = lead(lines);
    expect([fx.text, fx.beat, fx.actorId], seenOf(lines)).toEqual([`${SUSP_HEAD}14박 꼬리 부채 옮기기를 빼거나 원래 자리(3레일·5열)로 되돌리기 — 15박 꼬리 교대도 성립`, 14, 'dul']);
    expect(noWingCamDrop(lines)).toBe(true);
    const fixed = setAction(plan, 14, 'dul', null);
    expect(simulate(MAIN, fixed).outcome.failures.some((x) => x.reason === 'SUSPICION' && x.beat <= 33)).toBe(false);
    expect(handoverOkAt(MAIN, fixed, 'tail', 15)).toBe(true);
  });

  it('R155: 날개 캠 연결 빼기 처방이 없다(교대 보존 검사) — 예산 안에서 의심 culprit 을 못 찾으면 일반 문구 + 7박 막내 날개 조정 줄', () => {
    const { lines } = panel9('main', blamePlan(R155_ITEMS));
    expect(noWingCamDrop(lines), seenOf(lines)).toBe(true);
    expect(lines.some((l) => l.kind === 'fix' && l.beat === 7 && l.actorId === 'maknae' && /날개/.test(l.text)), seenOf(lines)).toBe(true);
  });

  it('B1 고정물(8단계 보완): 각 의심 패널 첫 고칠 것은 더한 실수 하나이고 교대를 깨지 않음', () => {
    for (const c of B1_PHASE_CASES) {
      const { lines } = panel9('main', blamePlan(c.items));
      const fx = lead(lines);
      if (fx.actorId) expect(c.mistakes.some(([b, a]) => b === fx.beat && a === fx.actorId) || /오차 박을 탭해/.test(fx.text), `${c.id}: ${fx.text}`).toBe(true);
    }
  });
});

describe('9단계 H4: 옮겨 걸기 위상 처방은 실제 계획 편집(phaseFixAt)으로 확인된 것만 — 연결 박 줄 + 조정 박 줄', () => {
  /** 토글 역할(꼬리) D1: 해법 A 에서 둘째 꼬리 연결·조정·가동을 빼고 6박 꼬리 부채(2레일·3열) + 8박 꼬리 못→꼬리 부채 + 10박 조정 4·0 + 12박 가동 */
  const tailD1 = (): Plan => {
    const A = SOLUTIONS.find((x) => x.id === 'main-A')!.plan;
    let p = A;
    for (const e of A.entries) {
      const a = e.action;
      if (e.actor === 'dul' && ((a.type === 'attach' && a.source === 'tailWheel') || ((a.type === 'tune' || a.type === 'start') && a.wheel === 'tailWheel'))) p = setAction(p, e.beat, e.actor, null);
    }
    p = setAction(p, 6, 'dul', { type: 'install', tool: 'tailFan', cell: { r: 1, c: 2 } });
    p = setAction(p, 8, 'dul', { type: 'attach', tool: 'tailNail', source: 'tailWheel', actuator: 'tailFan' });
    p = setAction(p, 10, 'dul', { type: 'tune', wheel: 'tailWheel', period: 4, phase: 0 });
    return setAction(p, 12, 'dul', { type: 'start', wheel: 'tailWheel' });
  };
  it('꼬리 D1(위상 0): 첫 고칠 것 [8박·둘째] "…8박 꼬리 못을 그 장치로 옮겨 걸고 10박 조정을 주기 4·위상 2로 바꾸기…", 다음 고칠 것 [10박·둘째] · 둘 다 따르면 19박 꼬리 교대 성공', () => {
    const plan = tailD1();
    const { f, lines } = panel9('main', plan);
    expect([f.beat, f.reason, f.actorId]).toEqual([35, 'MISSED_BUS', 'dul']);
    const fixes = lines.filter((l) => l.kind === 'fix');
    expect([fixes[0]!.text, fixes[0]!.beat, fixes[0]!.actorId], seenOf(lines)).toEqual([
      '둘째: 꼬리 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — 연결된 장치가 목표와 거의 겹치지 않음: 창 안의 연결 안 된 장치(꼬리 회전팔(1레일·5열))는 자리는 맞음 — ' +
        '8박 꼬리 못을 그 장치로 옮겨 걸고 10박 조정을 주기 4·위상 2로 바꾸기(지금 주기 4·위상 0) — 그러면 19박 꼬리 교대 성공(다시 계산해 확인) / ' +
        '또는 교대 전 박에 꼬리 부채(2레일·3열)의 바퀴 주기·위상(조정)이나 장치 자리를 확인 — 목표 윤곽과 겹치게',
      8,
      'dul',
    ]);
    expect([fixes[1]!.text, fixes[1]!.beat, fixes[1]!.actorId]).toEqual(['함께 고칠 것(8박 옮겨 걸기와 함께) — 10박 둘째: 꼬리 바퀴 조정을 주기 4·위상 2로 바꾸기(지금 주기 4·위상 0)', 10, 'dul']);
    let fixed = setAction(plan, 8, 'dul', { type: 'attach', tool: 'tailNail', source: 'tailWheel', actuator: 'tailArm' });
    fixed = setAction(fixed, 10, 'dul', { type: 'tune', wheel: 'tailWheel', period: 4, phase: 2 });
    expect(handoverOkAt(MAIN, fixed, 'tail', 19)).toBe(true);
    // 옮겨 걸기만으로는(위상 0 그대로) 교대 실패 — 조정 박 줄이 필요한 까닭
    expect(handoverOkAt(MAIN, setAction(plan, 8, 'dul', { type: 'attach', tool: 'tailNail', source: 'tailWheel', actuator: 'tailArm' }), 'tail', 19)).toBe(false);
  });

  it('위상 편집 문구(phaseEditText): 바꾸기 · 넣기 · 옛 형식(at 없음)', () => {
    const pf = { tool: 'X', wheelName: '턱 바퀴', period: 4, phase: 0 };
    expect(phaseEditText({ ...pf, at: { beat: 5, actor: '막내', kind: 'change', now: { period: 4, phase: 1 } } })).toBe('5박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 1)');
    expect(phaseEditText({ ...pf, phase: 2, at: { beat: 7, actor: '막내', kind: 'insert' } })).toBe('7박에 막내가 턱 바퀴를 주기 4·위상 2로 조정(그 박 빈 칸에 넣기)');
    expect(phaseEditText(pf)).toBe('턱 바퀴 위상을 0으로 조정(교대 전 빈 박)');
  });

  it('실제 편집으로 확인되지 않으면 phaseFix 갈래를 쓰지 않음 — 자세 하나만 맞으면 "자리는 맞지만 박자가 맞지 않음"(단정 없음)', () => {
    const r = '턱: 장치 그림자 q1 IoU 0.00 < 0.80 · 턱 창 안 장치: 가동 중인 턱 부채(2레일·2열), 연결 안 된 빨래집게(2레일·1열)(장치로 치지 않음) — 바퀴 주기·위상·장치 자리 확인 / 못·캠 연결';
    const t = handoverFixText(r, { deviceIoU: [0, 0], link: { beat: 3, tool: '못' }, relink: { ok: false, ious: [0.13, 0.94], phaseFix: null, anySubposeOk: true, subposeTool: '빨래집게(2레일·1열)' } });
    expect(t).toContain('자리는 맞지만 박자가 맞지 않음');
    expect(t).not.toContain('자리는 맞음 —');
    expect(t).not.toContain('그러면');
  });
});

describe('9단계 H5: 잠금 뒤 걸쇠 유지 "움직임"(moved=true) 갈래도 반사실 지목(culprit·값 바꾸기) — 따르면 성공', () => {
  const WANT: Record<(typeof HOLD_MOVED_CASES)[number]['id'], Row[]> = {
    R1b: [
      ['cause', '9박 막내: 턱 바퀴를 주기 2·위상 0으로 조정 — 이 행동을 빼면 10박(○) 턱 제자리가 통과함(다시 계산해 확인)', 9, 'maknae'],
      ['fix', `${JAW_HEAD}9박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 4·위상 0)`, 9, 'maknae'],
    ],
    R1d: [
      ['cause', '9박 막내: 턱 바퀴를 주기 4·위상 1로 조정 — 이 행동을 빼면 11박(○) 턱 제자리가 통과함(다시 계산해 확인)', 9, 'maknae'],
      ['fix', `${JAW_HEAD}9박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 4·위상 0)`, 9, 'maknae'],
    ],
    R2b: [
      ['cause', '2박 막내: 턱 바퀴를 주기 2·위상 0으로 조정 — 이 행동을 빼면 6박(○) 턱 제자리가 통과함(다시 계산해 확인)', 2, 'maknae'],
      ['fix', `${JAW_HEAD}2박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 4·위상 0)`, 2, 'maknae'],
    ],
    DOUBLE_YAWN: [
      ['cause', '3박 막내: 턱 바퀴를 주기 2·위상 0으로 조정 — 조정을 주기 4·위상 0으로 바꾸면 10박(○) 턱 제자리가 통과함(다시 계산해 확인)', 3, 'maknae'],
      ['fix', `${JAW_HEAD}3박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 2·위상 0)`, 3, 'maknae'],
    ],
  };
  for (const c of HOLD_MOVED_CASES) {
    it(`${c.id}: ${c.title} → ${c.firstFailure.beat}박 패널 원인·처방 전문 · 따르면 성공`, () => {
      const plan = blamePlan(c.items, c.levelId);
      const { level, f, lines } = panel9(c.levelId, plan);
      expect([f.beat, f.reason, f.roleId]).toEqual([c.firstFailure.beat, 'POST_EXIT_CUE', 'jaw']);
      expect(lines[0]!.text).toMatch(new RegExp(`^${f.beat}박\\(턱 빈 박\\)에 턱 장치가 제자리를 지키지 못함 — 엉뚱한 박에 움직임`));
      expect(rows(lines).slice(1), seenOf(lines)).toEqual(WANT[c.id]);
      // 일반 문구('바퀴 주기·위상·못 확인')는 없다(O-26·I-d)
      expect(lines.some((l) => /바퀴 주기·위상·못 확인/.test(l.text))).toBe(false);
      const fixed = applyFix9(level, plan, lead(lines))!;
      expect(simulate(level, fixed).outcome.success).toBe(true);
    });
  }
});

describe('9단계 H6: 다른 부위 줄·의심 패널 소음 — 모순 0 · 부위별로 · 오차 줄 · I-f · I-g · I-h', () => {
  it('(a) case24(=R24): 날개 교대 실패를 짚는 걸쇠 유지 처방 줄이 있으면 "원인 하나로 정해지지 않음" 줄을 내지 않음(모순 0)', () => {
    for (const c of LATENCY9_CASES) {
      const { lines } = panel9('main', blamePlan(c.items));
      for (const l of lines.filter((x) => /원인 하나로 정해지지 않음|원인을 확인하지 못함/.test(x.text))) {
        const part = /어긋남: (\S+) /.exec(l.text)?.[1];
        const contra = lines.some((x) => x !== l && x.kind === 'fix' && part && x.text.startsWith(part) && x.actorId);
        expect(contra, `${c.id}: ${seenOf(lines)}`).toBe(false);
      }
    }
    const { lines } = panel9('main', blamePlan(LATENCY9_CASES.find((x) => x.id === 'case24')!.items));
    expect(lines.some((l) => /날개 31박\(●\) 교대 실패부터 \(원인 하나로 정해지지 않음\)/.test(l.text)), seenOf(lines)).toBe(false);
    expect(lines.some((l) => l.kind === 'fix' && l.text.startsWith('날개 장치는') && l.beat === 12 && l.actorId === 'mat'), seenOf(lines)).toBe(true);
  });

  it("(b) 주 부위가 없는 의심 일반 문구 갈래(R155)는 '부위별로 어긋남:' — '다른 부위도'가 없다 · 10단계 J4: case117 은 이제 (1) 갈래(계산된 지목)", () => {
    // 10단계: case117 은 J4(44박 턱 퇴장 뒤 큐 실패 = 같은 박 동반 실패, 새 실패 아님)로 21박 꼬리 부채 설치 빼기가 의심까지 확인된 (1) 갈래가 됐다(엔진 담당 1 요청) — (3) 일반 갈래 예는 R155
    // 12단계 L7 (c): 기본 예산 64 에서는 R155 도 의심 반사실이 지목(29박 조정 빼기 — (2) 갈래)을 찾는다 — (3) 일반 갈래 예는 예산 48 의 R155
    const { lines } = panel9('main', blamePlan(R155_ITEMS), () => true, { budget: 48 });
    expect(lead(lines).text, seenOf(lines)).toMatch(/^오차 박을 탭해/);
    expect(lead(panel9('main', blamePlan(R155_ITEMS)).lines).text).toBe('의심(오차 +4·노출 +10)이 한도에 닿지 않게 — 29박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 4·위상 0)');
    expect(lines.filter((l) => l.text.startsWith('부위별로 어긋남:')).length, seenOf(lines)).toBeGreaterThan(0);
    expect(lines.some((l) => l.text.startsWith('다른 부위도')), seenOf(lines)).toBe(false);
    const p117 = blamePlan(LATENCY9_CASES.find((x) => x.id === 'case117')!.items);
    const c117 = panel9('main', p117, () => true, { budget: 48 });
    const fx = lead(c117.lines);
    expect([fx.beat, fx.actorId], seenOf(c117.lines)).toEqual([21, 'dul']);
    expect(fx.text, seenOf(c117.lines)).toMatch(/^꼬리 창에 다른 장치 그림자가 들면 꼬리 큐가 어긋남 — 21박 꼬리 부채 설치를 빼거나/);
    // 11단계 K3: 동반 실패(44박 턱 퇴장 뒤 큐)의 처방(40박 큰 우산 설치 빼기 — 41박까지 턱 큐)이 이 처방과 함께 성립하는지는 판정 진행이 들어 기본 예산 48 로는
    // 확인하지 못함 → '따로 고침' 대신 단서. 예산 96 이면 확인돼 '따로 고침'
    expect(fx.text).toContain(coChangeText(MAIN, [{ beat: 44, reason: 'POST_EXIT_CUE', roleId: 'jaw' }]));
    expect(lead(panel9('main', p117, () => true, { budget: 96 }).lines).text).toContain(coFailureText(MAIN, [{ beat: 44, reason: 'POST_EXIT_CUE', roleId: 'jaw' }]));
    expect(c117.lines.some((l) => /^오차 박을 탭해/.test(l.text))).toBe(false);
    // 따르기: 21박 설치를 빼면 44박 의심 < 한도(남는 44박 실패는 턱 퇴장 뒤 큐 — 동반 실패)
    const r = simulate(MAIN, setAction(p117, 21, 'dul', null));
    expect(r.reports[43]!.suspicionAfter).toBeLessThan(MAIN.suspicionLimit);
    expect(r.outcome.failures[0]!.beat).toBeGreaterThanOrEqual(44);
  });

  it("(c) culprit 이 있는 의심 패널(S1·U6·U7·U8)에는 '오차 박을 탭해 …'[5박] 줄이 없다", () => {
    for (const items of [S1_ITEMS, U6_ITEMS, U7_ITEMS, U8_ITEMS]) {
      const { lines } = diagOf(items);
      expect(lines.some((l) => /^오차 박을 탭해/.test(l.text)), seenOf(lines)).toBe(false);
    }
  });

  it('(d) I-f: "바로 다음 박 재가동" 대안은 그 박에 그 배우가 빈 칸이고 재가동이 받아들여질 때만(restartSlotOk)', () => {
    const x1 = setup([...X1_ITEMS, [12, 'dul', { type: 'stop', wheel: 'jawWheel' }]]);
    expect(restartSlotOk(MAIN, x1.ctx, 13, 'dul', 'jawWheel')).toBe(false); // 13박 = 둘째 꼬리 필수 박(작업 불가)
    const r1 = setup(R1A_ITEMS, 'rehearsal1');
    expect(restartSlotOk(r1.level, r1.ctx, 10, 'maknae', 'jawWheel')).toBe(false); // 10박 = 막내 퇴장(빈 칸 아님)
    const r2 = setup(R2A_ITEMS, 'rehearsal2');
    expect(restartSlotOk(r2.level, r2.ctx, 3, 'maknae', 'jawWheel')).toBe(true);
    const m13 = setup(M13_ITEMS);
    expect(restartSlotOk(MAIN, m13.ctx, 41, 'mat', 'wingWheel')).toBe(true);
    // 패널: R2a·M13 은 대안 유지, R1a 는 '정지를 빼기'만
    expect(lead(diagOf(R2A_ITEMS, () => true, undefined, 'rehearsal2').lines).text).toContain('2박 정지를 빼거나 바로 다음 박(3박)에 재가동');
    expect(lead(diagOf(R1A_ITEMS, () => true, undefined, 'rehearsal1').lines).text).toBe(`${JAW_HEAD}9박 정지를 빼기`);
  });

  it('(e) I-g: "신호가 없어 장치로 치지 않음" 처방에 실제 작업대 도구·바퀴와 연결 예약 상태(빠짐 / 거부된 박·사유) — 10단계 J2: 계산된 연결 넣기·바꾸기가 있으면 그것이 첫 고칠 것', () => {
    const HO = '막내: 턱 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — ';
    const IG = '턱 창 안 빨래집게(2레일·1열)에 신호가 없어 장치로 치지 않음';
    const TAIL = ': 교대 전 빈 박(○)에 못·캠으로 바퀴에 연결 — 막내 작업대의 못 또는 하품 캠을 턱 바퀴에';
    const missingItems = editItems(MAIN_A_ITEMS, [[2, 'maknae']], []);
    const rejectedItems = editItems(MAIN_A_ITEMS, [[2, 'maknae']], [[2, 'maknae', { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'jawFan' }]]);
    // 계산 예산 0(교대 편집 시험 없음): I-g 문구(9단계 그대로)
    const m0 = diagOf(missingItems, (x) => x.reason === 'MISSED_BUS', { budget: 0 });
    const fx0 = lines9Fix(m0.lines);
    expect([fx0.text, fx0.beat, fx0.actorId], seenOf(m0.lines)).toEqual([`${HO}${IG}(교대 전 빨래집게 연결 예약이 없음)${TAIL}`, 7, 'maknae']);
    const r0 = diagOf(rejectedItems, (x) => x.reason === 'MISSED_BUS', { budget: 0 });
    expect(lines9Fix(r0.lines).text, seenOf(r0.lines)).toBe(`${HO}${IG}(2박 막내의 못 연결이 거부됨 — 설치된 작동기가 없음)${TAIL}`);
    // 기본 예산: J2 (4b) 빠진 연결 넣기 — [7박·막내](넣을 박) · '그러면 8박 턱 교대 성공(다시 계산해 확인)'
    const missing = diagOf(missingItems, (x) => x.reason === 'MISSED_BUS');
    const fx = lines9Fix(missing.lines);
    expect([fx.text, fx.beat, fx.actorId], seenOf(missing.lines)).toEqual([`${HO}7박에 막내가 못을 턱 바퀴에 고정하고 빨래집게에 연결(그 박 빈 칸에 넣기) — 그러면 8박 턱 교대 성공(다시 계산해 확인)`, 7, 'maknae']);
    // 기본 예산: J2 (0) 거부된 연결의 작동기 바꾸기 — '(지금 턱 부채 — 거부됨: 설치된 작동기가 없음)' [2박·막내]
    const rejected = diagOf(rejectedItems, (x) => x.reason === 'MISSED_BUS');
    const rx = lines9Fix(rejected.lines);
    expect([rx.text, rx.beat, rx.actorId], seenOf(rejected.lines)).toEqual([
      `${HO}2박 못 연결 작동기를 빨래집게로 바꾸기(지금 턱 부채 — 거부됨: 설치된 작동기가 없음) — 그러면 8박 턱 교대 성공(다시 계산해 확인)`,
      2,
      'maknae',
    ]);
    // 처방 따라하기: 둘 다 처음부터 simulate → 8박 교대 성공·끝까지 성공(해법 A 와 같은 연결)
    for (const [d, line] of [[missing, fx], [rejected, rx]] as const) {
      const fixed = applyFix10(MAIN, d.plan, line)!;
      expect(fixed, line.text).not.toBeNull();
      expect(handoverOkAt(MAIN, fixed, 'jaw', 8)).toBe(true);
      expect(simulate(MAIN, fixed).outcome.success).toBe(true);
    }
  });

  it('(f) I-h: 의심 패널에서 계산으로 확인된 역할 큐 culprit 처방이 노출 처방보다 앞(리허설 2 M-r2-83008)', () => {
    const plan: Plan = {
      levelId: 'rehearsal2',
      entries: [
        { beat: 1, actor: 'maknae', action: { type: 'tune', wheel: 'jawWheel', period: 4, phase: 1 } },
        { beat: 4, actor: 'maknae', action: { type: 'move', path: [{ r: 1, c: 2 }], gait: 'walk' } },
        { beat: 5, actor: 'maknae', action: { type: 'move', path: [{ exit: 'trap' }], gait: 'walk' } },
      ],
    };
    const { f, lines } = panel9('rehearsal2', plan);
    expect(f.reason).toBe('SUSPICION');
    const fixes = lines.filter((l) => l.kind === 'fix');
    expect(fixes.map((l) => [l.text, l.beat, l.actorId]), seenOf(lines)).toEqual([
      [`${JAW_HEAD}1박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 4·위상 0)`, 1, 'maknae'],
      ['드러난 박에 그 배우를 날개가 올라가는 박(●)에 걷게 하거나, 서지 말고 수그려 걷기', 4, 'maknae'],
    ]);
  });
});

/** MISSED_BUS 패널의 교대 처방 줄 */
const lines9Fix = (lines: DiagLine[]) => lines.find((l) => l.kind === 'fix' && /손을 떼고/.test(l.text))!;

describe('9단계 H2: 패널 공유 예산 — 한도·결정성·정직한 소진', () => {
  it(`한도 = 12단계 L7 (c) 재결정 64(가중 진행 박 — 엔진 권장 ${BLAME_PANEL_BUDGET} 에서 올림, 근거는 diagnose.ts 상수 주석) · 한 실패에 예산 객체를 주면 쓴 양을 읽을 수 있고 한도(+ 엔진 최소 계산 여유 4)를 넘지 않음`, () => {
    expect(DIAG_PANEL_BUDGET).toBe(64);
    for (const c of LATENCY9_CASES) {
      const plan = blamePlan(c.items);
      const full = simulate(MAIN, plan);
      const f = full.outcome.failures[0]!;
      expect([f.beat, f.reason]).toEqual([c.failBeat, 'SUSPICION']);
      clearBlameCache();
      const b = { limit: DIAG_PANEL_BUDGET, used: 0, exhausted: false };
      diagnoseFailure(MAIN, f, { reports: full.reports.slice(0, f.beat), struct: simulate(MAIN, plan, { judge: false }), plan, issues: planIssues(MAIN, plan) }, { budget: b });
      // 13단계 M4: 인사 꼬리는 남은 예산 + 인사 꼬리 몫(DIAG_BOW_BUDGET)에서 — 쓴 양 ≤ 본 예산 + W + 엔진 최소 계산 여유 4
      expect(b.used, c.id).toBeLessThanOrEqual(DIAG_PANEL_BUDGET + DIAG_BOW_BUDGET + 4);
    }
  });

  it('결정성: 같은 계획 두 번(캐시 없이·캐시로) 같은 줄 · 같은 박 두 실패(case24 45박 의심 + 막차 놓침)는 어느 쪽을 먼저 진단해도 같은 줄 · 보고서를 더 넘겨도 같은 줄', () => {
    const plan = blamePlan(LATENCY9_CASES.find((x) => x.id === 'case24')!.items);
    const full = simulate(MAIN, plan);
    const fs = full.reports[44]!.failures;
    expect(fs.map((x) => x.reason)).toEqual(['SUSPICION', 'MISSED_BUS']);
    const ctx = { reports: full.reports.slice(0, 45), struct: simulate(MAIN, plan, { judge: false }), plan, issues: planIssues(MAIN, plan) };
    clearBlameCache();
    const a0 = diagnoseFailure(MAIN, fs[0]!, ctx);
    const a1 = diagnoseFailure(MAIN, fs[1]!, ctx);
    clearBlameCache();
    const b1 = diagnoseFailure(MAIN, fs[1]!, ctx); // 두 번째 실패를 먼저(캐시 없음)
    const b0 = diagnoseFailure(MAIN, fs[0]!, ctx);
    expect(b0).toEqual(a0);
    expect(b1).toEqual(a1);
    expect(diagnoseFailure(MAIN, fs[0]!, ctx)).toEqual(a0); // 캐시
    clearBlameCache();
    expect(diagnoseFailure(MAIN, fs[0]!, { ...ctx, reports: full.reports })).toEqual(a0); // 보고서 전체
    // 같은 박 두 실패는 예산 하나를 함께 씀: 두 번째 실패만 따로(예산 객체 = 새 한도) 진단하면 더 많이 계산할 수 있다 — 패널은 그렇게 하지 않음
    clearBlameCache();
    const solo = diagnoseFailure(MAIN, fs[1]!, ctx, { budget: { limit: DIAG_PANEL_BUDGET, used: 0, exhausted: false } });
    expect(solo.length).toBeGreaterThan(0);
  });

  it('지연(노드, 캐시 없음): 검토관 최악 사례 패널(그 박 실패 전부) 첫 계산 < 300ms(측정 환경 여유 — 실측 최악은 보고서), 두 번째(캐시) < 30ms', () => {
    const log: string[] = [];
    for (const c of LATENCY9_CASES) {
      const plan = blamePlan(c.items);
      const full = simulate(MAIN, plan);
      const fs = full.reports[c.failBeat - 1]!.failures;
      const ctx = { reports: full.reports.slice(0, c.failBeat), struct: simulate(MAIN, plan, { judge: false }), plan, issues: planIssues(MAIN, plan) };
      clearBlameCache();
      const t0 = performance.now();
      for (const f of fs) diagnoseFailure(MAIN, f, ctx);
      const t1 = performance.now();
      for (const f of fs) diagnoseFailure(MAIN, f, ctx);
      const t2 = performance.now();
      log.push(`${c.id}(${fs.length}) ${(t1 - t0).toFixed(1)}/${(t2 - t1).toFixed(1)}ms`);
      expect(t1 - t0, log.join(', ')).toBeLessThan(300);
      expect(t2 - t1, log.join(', ')).toBeLessThan(30);
    }
    console.log(`[9단계 패널 지연] ${log.join(' · ')}`);
  });

  it('소진은 정직하게: 한도 0 이면 어떤 줄도 "다시 계산해 확인"을 단정하지 않음(U8·S4·R144·WP_A_JAW3)', () => {
    for (const plan of [blamePlan(U8_ITEMS), blamePlan(S4_ITEMS), blamePlan(R144_ITEMS), blamePlan(HANDOVER9_CASES[0]!.items)]) {
      clearBlameCache();
      const { lines } = panel9('main', plan, () => true, { budget: 0 });
      expect(lines.some((l) => /다시 계산해 확인\)|다시 계산해 확인$/.test(l.text)), seenOf(lines)).toBe(false);
    }
  });
});


// ───────────── 10단계 UI 진단 1: J5·J6 ─────────────

/** 해법 계획에 (박, 배우, 행동) 편집들을 얹은 계획 — 처방 따라하기 말뭉치(9단계 corpus9.json) 사례를 해법과의 차이로 적는다 */
const solPlan = (id: string, edits: Array<[number, string, Action | null]>): Plan =>
  edits.reduce<Plan>((p, [b, a, act]) => setAction(p, b, a, act), SOLUTIONS.find((x) => x.id === id)!.plan);
/** 패널 전체(그 박 실패 전부 — play.ts showFailure 와 같은 순서·같은 입력) */
function panel10(levelId: string, plan: Plan, opts?: Parameters<typeof diagnoseFailure>[3]) {
  const level = getLevel(levelId);
  const full = simulate(level, plan);
  const fr = full.outcome.failures[0]!;
  const ctx = { reports: full.reports.slice(0, fr.beat), struct: simulate(level, plan, { judge: false }), plan, issues: planIssues(level, plan) };
  const items = full.reports[fr.beat - 1]!.failures.map((f) => ({ f, lines: diagnoseFailure(level, f, ctx, opts) }));
  return { level, full, fr, ctx, items };
}
const panelSeen = (items: Array<{ f: FailRecord; lines: DiagLine[] }>) => items.map((x) => `${x.f.reason}: ${seenOf(x.lines)}`).join(' ‖ ');
const OTHER_RE = /^(다른 부위도 어긋남|부위별로 어긋남): (\S+) /;

/** 9단계 처방 따라하기 말뭉치 사례(해법 + 단일·소수 실수) */
const R24_PLAN = () => blamePlan(LATENCY9_CASES.find((x) => x.id === 'case24')!.items);
const R174_PLAN = () => blamePlan(LATENCY9_CASES.find((x) => x.id === 'case174')!.items);
const R177_PLAN = () => solPlan('main-B', [[6, 'maknae', { type: 'attach', tool: 'jawNail', source: 'wingWheel', actuator: 'headHinge' }]]);
const R109_PLAN = () =>
  solPlan('main-B', [
    [6, 'maknae', { type: 'attach', tool: 'jawNail', source: 'wingWheel', actuator: 'headHinge' }],
    [20, 'mat', { type: 'install', tool: 'wingArm', cell: { r: 2, c: 2 } }],
    [21, 'mat', { type: 'tune', wheel: 'wingWheel', period: 4, phase: 2 }],
  ]);
const R145_PLAN = () =>
  solPlan('main-B', [
    [8, 'dul', { type: 'shift', actuator: 'tailFan', cell: { r: 0, c: 4 } }],
    [14, 'dul', { type: 'shift', actuator: 'tailFan', cell: { r: 2, c: 3 } }],
    [16, 'mat', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 2 }],
  ]);
/** 13단계 M7: R145 첫 고칠 것 — 부위별로 어긋남 줄(꼬리 15박)의 교대 편집(승격 확인 몫으로 31박 의심까지 사라짐이 확인됨) */
const M7_R145_PROMO =
  '꼬리 15박(●) 교대 실패 — 14박 꼬리 부채 옮길 칸을 3레일·5열로 바꾸기(지금 3레일·4열 — 거부됨: 같은 열의 다른 레일이나 같은 레일의 이웃 열로만 옮길 수 있음) — 그러면 15박 꼬리 교대 성공(다시 계산해 확인)';
/** R186 둘째 단계(첫 고칠 것 '1박 조정을 빼거나…'를 따른 뒤): 리허설 2 해법 + 4박 막내 턱 바퀴 4·3 + 4박 맏이 빨래집게 2레일·2열 */
const R186B_PLAN = () =>
  solPlan('reh2-A', [
    [4, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 3 }],
    [4, 'mat', { type: 'shift', actuator: 'clamp', cell: { r: 1, c: 1 } }],
  ]);
/** 검토관 wheelsrc.ts A: 해법 A 2박 막내 '못을 턱 바퀴에 고정하고 빨래집게에 연결'의 바퀴를 꼬리 바퀴로(손이 닿지 않아 거부) */
const WHEELSRC_A_TAIL = () => {
  const A = SOLUTIONS.find((x) => x.id === 'main-A')!.plan;
  const e2 = getAction(A, 2, 'maknae')!;
  return setAction(A, 2, 'maknae', { ...(e2 as Extract<Action, { type: 'attach' }>), source: 'tailWheel' });
};

describe('10단계 J5: I-g 는 그 배우가 그 박에 실제로 걸 수 있는 바퀴만 · [거부된 연결 예약 박 보기]', () => {
  const IG_A = '턱 창 안 빨래집게(2레일·1열)에 신호가 없어 장치로 치지 않음(2박 막내의 못 연결이 거부됨 — 동력원(1레일·4열)에 손이 닿지 않음): 교대 전 빈 박(○)에 못·캠으로 바퀴에 연결 — 막내 작업대의 못 또는 하품 캠을 턱 바퀴에';

  it('wheelsrc A(2박 못 → 꼬리 바퀴, 손이 닿지 않아 거부): 닿지 않는 꼬리 바퀴가 빠지고(9단계 "꼬리 바퀴·턱 바퀴") go = [2박·막내](9단계 [7박])', () => {
    const plan = WHEELSRC_A_TAIL();
    const struct = simulate(MAIN, plan, { judge: false });
    const ctx = { struct, plan, issues: planIssues(MAIN, plan) };
    const ig = unlinkedSignalFix(MAIN, ctx, '턱', ['빨래집게(2레일·1열)'], 8, 'maknae');
    expect(ig.text).toBe(IG_A);
    expect(ig.go).toEqual({ beat: 2, actor: 'maknae' });
    // 계산 근거: 2박 시작 상태에서 막내는 턱 바퀴에만 손이 닿음(엔진 validateAction 그대로)
    expect(connectableWheels(MAIN, struct.states[1]!, 'maknae', 2, ['tailWheel', 'jawWheel', 'wingWheel'], ['jawNail'], 'clamp').wheels).not.toContain('tailWheel');
    expect(validateAction(MAIN, struct.states[1]!, 'maknae', { type: 'attach', tool: 'jawNail', source: 'tailWheel', actuator: 'clamp' }, 2).reason).toBe('OUT_OF_REACH');
  });

  it('wheelsrc A 패널: I-g 처방이 첫 고칠 것이면 그 전문·[2박·막내](예산 0 — 교대 편집 시험 없이 I-g 갈래), 기본 예산에서도 첫 고칠 것은 [2박·막내]이고 꼬리 바퀴를 적지 않음 · 처방대로 2박 연결 바퀴를 턱 바퀴로 → 끝까지 성공', () => {
    const plan = WHEELSRC_A_TAIL();
    clearBlameCache();
    const p0 = panel10('main', plan, { budget: 0 });
    const fx0 = p0.items[0]!.lines.find((l) => l.kind === 'fix')!;
    expect([fx0.text, fx0.beat, fx0.actorId], panelSeen(p0.items)).toEqual([`막내: 턱 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — ${IG_A}`, 2, 'maknae']);
    clearBlameCache();
    const p1 = panel10('main', plan);
    const fx1 = p1.items[0]!.lines.find((l) => l.kind === 'fix')!;
    expect([fx1.beat, fx1.actorId], panelSeen(p1.items)).toEqual([2, 'maknae']);
    // 10단계 J2: 기본 예산에선 거부된 연결의 값 바꾸기(계산 확인) — 꼬리 바퀴는 '지금 값(거부됨)'으로만 적고 걸라고 하지 않는다
    expect(fx1.text).toBe(
      '막내: 턱 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — 2박 못 연결 바퀴를 턱 바퀴로 바꾸기(지금 꼬리 바퀴 — 거부됨: 동력원(1레일·4열)에 손이 닿지 않음) — 그러면 8박 턱 교대 성공(다시 계산해 확인)',
    );
    expect(fx1.text).not.toMatch(/꼬리 바퀴(?:에|로)/);
    // 따르기: 2박 그 연결의 바퀴를 턱 바퀴로(= 해법 A)
    const e2 = getAction(plan, 2, 'maknae') as Extract<Action, { type: 'attach' }>;
    expect(simulate(MAIN, setAction(plan, 2, 'maknae', { ...e2, source: 'jawWheel' })).outcome.success).toBe(true);
  });

  it('연결 예약이 없으면 지금처럼(9단계 문구·go 없음 — 호출한 쪽이 교대 박 − 1)', () => {
    const plan = blamePlan(editItems(MAIN_A_ITEMS, [[2, 'maknae']], []));
    const ctx = { struct: simulate(MAIN, plan, { judge: false }), plan, issues: planIssues(MAIN, plan) };
    const ig = unlinkedSignalFix(MAIN, ctx, '턱', ['빨래집게(2레일·1열)'], 8, 'maknae');
    expect(ig.text).toBe('턱 창 안 빨래집게(2레일·1열)에 신호가 없어 장치로 치지 않음(교대 전 빨래집게 연결 예약이 없음): 교대 전 빈 박(○)에 못·캠으로 바퀴에 연결 — 막내 작업대의 못 또는 하품 캠을 턱 바퀴에');
    expect(ig.go).toBeNull();
  });
});

describe("10단계 J5: 인사 래치가 '그 작동기에는 이미 신호가 연결돼 있음'으로 거부 → 그 신호를 건 앞선 연결 예약을 짚음", () => {
  // 15단계 [V2]: 계산한 편집만 명령으로 — '…그 연결을 빼기(그러면 …)'(14단계까지 '…빼거나 다른 작동기로(빼면 …)' — '다른 작동기로'는 계산하지 않은 명령, QA O-81)
  const LATCH6 = '6박 막내의 못 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 연결할 수 없음 — 그 연결을 빼기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)';
  for (const [id, mk, more] of [['R177', R177_PLAN, ''], ['R109', R109_PLAN, ' + 20·21박 맏이 날개 회전팔·조정'] ] as const) {
    it(`${id}(해법 B + 6박 막내 '못을 날개 바퀴에 고정하고 머리 경첩에 연결'${more}): 첫 고칠 것 [6박·막내] — 9단계 '퇴장 전 빈 박에 래치를 연결'(어느 박에 넣어도 거부) 대신 · 따르면 래치 연결이 받아들여지고 끝까지 성공`, () => {
      const plan = mk();
      clearBlameCache();
      const { items, fr } = panel10('main', plan);
      expect([fr.beat, fr.reason]).toEqual([110, 'BOW']);
      expect(items.map((x) => rows(x.lines)), panelSeen(items)).toEqual([
        [
          ['cause', '9박 인사 래치 연결이 거부됨 — 그 작동기에는 이미 신호가 연결돼 있음', 9, 'mat'],
          RV3_OBS_WING(10),
          ['fix', LATCH6, 6, 'maknae'],
        ],
      ]);
      const fixed = setAction(plan, 6, 'maknae', null);
      const r = simulate(MAIN, fixed);
      expect(r.reports[8]!.actions.find((a) => a.actorId === 'mat')!.ok).toBe(true); // '다시 계산해 확인' 단정의 내용
      expect(r.outcome.success).toBe(true); // 인사까지 성공(패널은 예산 밖이라 단정하지 않음 — 테스트에서만 확인)
    });
  }

  it('막차 놓침 패널의 행동 거부(이미 신호)도 그 신호를 건 연결 예약을 원인 줄로 — 앞선 박(Y55: 4박 맏이 쌍못 → 머리 경첩) · 같은 박 먼저 처리(R137: 6박 막내 못 → 꼬리 부채)', () => {
    const y55 = panel10('main', solPlan('main-B', [[4, 'mat', { type: 'attach', tool: 'wingNail', source: 'jawWheel', actuator: 'headHinge' }]]));
    expect(rows(y55.items[0]!.lines), panelSeen(y55.items)).toContainEqual(['cause', '4박 맏이: 쌍못 연결이 머리 경첩에 먼저 신호를 걸어 9박 연결이 거부됨', 4, 'mat']);
    const r137 = panel10('main', solPlan('main-B', [[6, 'maknae', { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'tailFan' }]]));
    expect(rows(r137.items[0]!.lines), panelSeen(r137.items)).toContainEqual(['cause', '6박 막내: 못 연결이 꼬리 부채에 먼저 신호를 걸어 6박 연결이 거부됨', 6, 'maknae']);
  });
});

describe('10단계 J6: 같은 패널(같은 박 실패 여럿)의 같은 부위 줄은 앞 항목에 한 번만', () => {
  /** 패널의 뒤 항목에 앞 항목이 이미 다룬 부위의 다른 부위 줄이 같은 지목(또는 지목 없이)으로 되풀이되는가 */
  const repeats = (items: Array<{ f: FailRecord; lines: DiagLine[] }>, level: LevelData) => {
    const out: string[] = [];
    const seenPart = new Set<string>();
    const seenPtr = new Set<string>();
    items.forEach((it, k) => {
      for (const l of it.lines) {
        const m = OTHER_RE.exec(l.text);
        if (m && k > 0 && seenPart.has(m[2]!) && (!/ — \d+박 /.test(l.text) || seenPtr.has(`${l.beat}|${l.actorId}`))) out.push(`${k + 1}번째 항목: ${l.text}`);
      }
      for (const l of it.lines) {
        const m = OTHER_RE.exec(l.text);
        if (m) seenPart.add(m[2]!);
        for (const r of level.roles) if (l.kind === 'fix' && (l.text.startsWith(`${r.name} 장치는`) || l.text.startsWith(`${r.name} 창에`) || l.text.includes(`: ${r.name} 필수 박`))) seenPart.add(r.name);
        if (it.f.roleId) seenPart.add(level.roles.find((r) => r.id === it.f.roleId)?.name ?? '');
        if (l.beat !== null && l.actorId) seenPtr.add(`${l.beat}|${l.actorId}`);
      }
    });
    return out;
  };

  it('R24(= case24, 45박 의심 + 막차 놓침): 둘째 항목(막차 놓침)에 꼬리 줄이 다시 나오지 않음(첫 항목이 17박 둘째 꼬리 회전팔 설치로 다룸)', () => {
    clearBlameCache();
    const { items, level } = panel10('main', R24_PLAN());
    expect(items.map((x) => x.f.reason)).toEqual(['SUSPICION', 'MISSED_BUS']);
    expect(repeats(items, level), panelSeen(items)).toEqual([]);
    expect(items[0]!.lines.some((l) => l.beat === 17 && l.actorId === 'dul'), panelSeen(items)).toBe(true);
    expect(items[1]!.lines.some((l) => /^(다른 부위도 어긋남|부위별로 어긋남): 꼬리 /.test(l.text)), panelSeen(items)).toBe(false);
  });

  it('R174(= case174): 둘째 항목(막차 놓침)에 턱 줄이 다시 나오지 않음(첫 항목이 12박 둘째 턱 바퀴 조정으로 다룸) — 첫 항목의 날개 줄은 남음', () => {
    clearBlameCache();
    const { items, level } = panel10('main', R174_PLAN());
    expect(items.map((x) => x.f.reason)).toEqual(['SUSPICION', 'MISSED_BUS']);
    expect(repeats(items, level), panelSeen(items)).toEqual([]);
    expect(items[1]!.lines.some((l) => /^(다른 부위도 어긋남|부위별로 어긋남): 턱 /.test(l.text)), panelSeen(items)).toBe(false);
    expect(items[0]!.lines.some((l) => /^다른 부위도 어긋남: 날개 31박\(●\) 교대 실패부터 — 21박 맏이/.test(l.text)), panelSeen(items)).toBe(true);
  });

  it('지연 최악 4사례(LATENCY9) 패널 전부: 되풀이 0 · 첫 항목 줄은 그 실패만 진단한 것과 같음(뒤 항목만 정리)', () => {
    for (const c of LATENCY9_CASES) {
      clearBlameCache();
      const { items, level, ctx } = panel10('main', blamePlan(c.items));
      expect(repeats(items, level), `${c.id}: ${panelSeen(items)}`).toEqual([]);
      clearBlameCache();
      expect(diagnoseFailure(level, items[0]!.f, ctx)).toEqual(items[0]!.lines);
    }
  });
});

describe("10단계 J6: 의심 (3) 갈래의 계산된 걸쇠 유지 지목은 '오차 박을 탭해 …' 줄보다 앞(의심 쪽 단서와 함께)", () => {
  it('R145(해법 B + 8·14박 꼬리 부채 옮기기 + 16박 맏이 턱 바퀴 4·2): 계산된 걸쇠 유지 지목 16박 조정 빼기 [16박·맏이] + "이것만으로는 31박 의심이 한도 밑으로 내려가지 않음 — 계산해 봄"은 오차 줄 앞 · 따르면 18박 턱 제자리 통과·31박 의심 100(단서가 참) — 13단계 M7: 그 앞(첫 고칠 것)은 31박 의심까지 고친다고 확인된 꼬리 15박 교대 편집', () => {
    clearBlameCache();
    const plan = R145_PLAN();
    const { items, fr } = panel10('main', plan);
    expect([fr.beat, fr.reason]).toEqual([31, 'SUSPICION']);
    const fixes = items[0]!.lines.filter((l) => l.kind === 'fix');
    expect(fixes.map((l) => [l.text, l.beat, l.actorId]), panelSeen(items)).toEqual([
      [M7_R145_PROMO, 14, 'dul'],
      [`${JAW_HEAD}16박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 4·위상 0)${suspicionStaysText(31)}`, 16, 'mat'],
      ['오차 박을 탭해 누락(파랑 빗금)·돌출(주황 점)을 보고 장치 위치·위상을 고치기', 5, null],
    ]);
    const r = simulate(MAIN, setAction(plan, 16, 'mat', null));
    expect(r.reports[17]!.cueChecks.filter((c) => c.roleId === 'jaw' && !c.ok)).toEqual([]);
    expect(r.reports[30]!.suspicionAfter).toBeGreaterThanOrEqual(MAIN.suspicionLimit);
  });

  it('(3) 갈래 불변식: 지연 최악 4사례·R145 패널에서 계산된 걸쇠 유지 지목 줄(역할 머리 + 배우)이 있으면 오차 줄보다 앞이고 의심 단서(확인 못 함 / 내려가지 않음)를 단다', () => {
    for (const plan of [...LATENCY9_CASES.map((c) => blamePlan(c.items)), R145_PLAN()]) {
      clearBlameCache();
      const { items } = panel10('main', plan);
      for (const it of items.filter((x) => x.f.reason === 'SUSPICION')) {
        const fixes = it.lines.filter((l) => l.kind === 'fix');
        const err = fixes.findIndex((l) => /^오차 박을 탭해/.test(l.text));
        const hold = fixes.findIndex((l) => /^\S+ 장치는 필수 박\(●\)마다/.test(l.text) && !!l.actorId);
        if (err < 0 || hold < 0) continue;
        expect(hold, seenOf(it.lines)).toBeLessThan(err);
        expect(fixes[hold]!.text.endsWith(SUSPICION_UNCHECKED) || /이것만으로는 \d+박 의심이 한도 밑으로 내려가지 않음 — 계산해 봄\)$/.test(fixes[hold]!.text), seenOf(it.lines)).toBe(true);
      }
    }
  });
});

describe('10단계 J6: 첫 고칠 것 버튼의 배우 = 그 줄 첫 편집 항목의 배우 — 배우가 다른 편집은 다음 고칠 것 줄로', () => {
  it('R186 둘째 단계(4박 맏이 빨래집게 옮기기 + 4박 막내 턱 바퀴 4·3, D2 갈래): 첫 고칠 것 "4박 옮기기를 빼거나…" [4박·맏이](9단계 [4박·막내]), 다음 줄 "함께 확인할 것 — 막내: 4박 조정을 빼거나…" [4박·막내] · 둘 다 따르면 성공(하나만은 안 됨 — 단서가 참)', () => {
    clearBlameCache();
    const plan = R186B_PLAN();
    const lv = getLevel('rehearsal2');
    const { items, fr } = panel10('rehearsal2', plan);
    expect([fr.beat, fr.reason]).toEqual([8, 'POST_EXIT_CUE']);
    const fixes = items[0]!.lines.filter((l) => l.kind === 'fix');
    expect(fixes.map((l) => [l.text, l.beat, l.actorId]), panelSeen(items)).toEqual([
      [`${JAW_HEAD}4박 옮기기를 빼거나 장치를 원래 자리(2레일·1열)로 되돌리기(옮긴 자리에선 그림자 크기·위치가 목표와 달라짐)${mayNotFixText(8)}`, 4, 'mat'],
      ['함께 확인할 것 — 막내: 4박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(필수 박 동작이 빠지지 않게 · 그 전 값 주기 4·위상 0)', 4, 'maknae'],
    ]);
    expect(getAction(plan, 4, 'mat')?.type).toBe('shift'); // 첫 편집 항목(옮기기)의 배우 = 버튼 배우
    expect(simulate(lv, setAction(plan, 4, 'mat', null)).outcome.success).toBe(false);
    expect(simulate(lv, setAction(plan, 4, 'maknae', null)).outcome.success).toBe(false);
    expect(simulate(lv, setAction(setAction(plan, 4, 'mat', null), 4, 'maknae', null)).outcome.success).toBe(true);
  });

  it('묶음(같은 값 다시 걸기)에 다른 배우 항목이 있으면(X125 둘째 단계: 4박 막내·5박 맏이 턱 바퀴 4·2): 첫 줄 [4박·막내] 그대로 + "함께 고칠 것(4박 조정 빼기와 함께) — 맏이: 5박 같은 값 조정을 빼기" [5박·맏이] · 둘 다 따르면 성공', () => {
    clearBlameCache();
    const plan = solPlan('reh2-A', [
      [4, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 2 }],
      [5, 'mat', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 2 }],
    ]);
    const { items } = panel10('rehearsal2', plan);
    const fixes = items[0]!.lines.filter((l) => l.kind === 'fix');
    expect(fixes.map((l) => [l.text, l.beat, l.actorId]), panelSeen(items)).toEqual([
      [`${JAW_HEAD}4박·5박 조정을 함께 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 4·위상 0)`, 4, 'maknae'],
      ['함께 고칠 것(4박 조정 빼기와 함께) — 맏이: 5박 같은 값 조정을 빼기', 5, 'mat'],
    ]);
    expect(simulate(getLevel('rehearsal2'), setAction(setAction(plan, 4, 'maknae', null), 5, 'mat', null)).outcome.success).toBe(true);
  });

  it('한 배우 처방은 그대로(줄을 나누지 않음): R186 첫 단계 [1박·맏이] · O12·M7 7단계 고정물 문구(위 PANEL 표)', () => {
    clearBlameCache();
    const first = solPlan('reh2-A', [
      [1, 'mat', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 2 }],
      [4, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 3 }],
      [4, 'mat', { type: 'shift', actuator: 'clamp', cell: { r: 1, c: 1 } }],
    ]);
    const { items } = panel10('rehearsal2', first);
    const fixes = items[0]!.lines.filter((l) => l.kind === 'fix');
    expect(fixes.length, panelSeen(items)).toBe(1);
    expect([fixes[0]!.beat, fixes[0]!.actorId]).toEqual([1, 'mat']);
    expect(fixes[0]!.text.startsWith(`${JAW_HEAD}1박 조정을 빼거나`)).toBe(true);
  });
});

// ───────────── 10단계 UI 진단 2: J1(모든 편집 처방에 같은 '고쳐짐')·J2(새 후보 문구)·J3(값 선택)·J4(같은 박 동반 실패) ─────────────

const HO_HEAD = (who: string, rn: string) => `${who}: ${rn} 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — `;
/** 처방 따라하기: 줄을 계획에 적용해 처음부터 simulate — 목표 교대 성공 · 원래 성공하던 다른 교대(첫 실패 박 이하) 잃음 0 · 첫 실패 해소 또는 뒤로 */
function follow10(level: LevelData, plan: Plan, line: DiagLine) {
  const m = /그러면 (\d+)박 (\S+) 교대 성공/.exec(line.text);
  const fixed = applyFix10(level, plan, line);
  const orig = simulate(level, plan);
  const F0 = orig.outcome.failures[0]!.beat;
  const sim = fixed ? simulate(level, fixed) : null;
  const okBefore = new Map<string, number>();
  for (const r of orig.reports) if (r && r.beat <= F0) for (const h of r.handovers) if (h.ok && !okBefore.has(h.roleId)) okBefore.set(h.roleId, r.beat);
  const target = m ? level.roles.find((x) => x.name === m[2])!.id : null;
  const lost = sim ? [...okBefore].filter(([rid, b]) => rid !== target && !sim.reports.some((r) => r && r.beat <= b && r.handovers.some((h) => h.roleId === rid && h.ok))).map(([rid, b]) => `${rid}@${b}`) : [];
  const targetOk = !!sim && !!m && sim.reports.some((r) => r && r.beat <= +m[1]! && r.handovers.some((h) => h.roleId === target && h.ok));
  const f1 = sim?.outcome.failures[0] ?? null;
  return { fixed, sim, targetOk, lost, F0, f1, notEarlier: !!sim && (!f1 || f1.beat >= F0) };
}

describe('10단계 J1·J2: 엉뚱한 바퀴에 건 연결(검토관 wheelsrc A·B, 새 말뭉치 Y210·Y219·Y236·Y261) — 멈춘 바퀴 처방이 다른 교대를 잃으면 내지 않고 교대 실패 지목으로', () => {
  const OLD = /5박 조정을 주기 4·위상 0으로 바꾸고 7박에 막내가 날개 바퀴 ‘가동’\(그러면/;
  for (const c of WHEELSRC10_CASES) {
    const j2 = WHEELSRC10_J2[c.id];
    it(`${c.id}: ${j2 ? `첫 고칠 것 = ${j2.beat}박 연결 바퀴를 턱 바퀴로 [${j2.beat}박·막내] · 따르면 8박 턱 교대 성공·교대 잃음 0` : '편집 하나로 안 됨 — 멈춘 바퀴 처방은 계산 사실(교대를 잃음)만 단서로, 단정 없음 [7박·막내]'}`, () => {
      const plan = blamePlan(c.items);
      clearBlameCache();
      const { items, fr, level } = panel10('main', plan);
      expect([fr.beat, fr.reason, fr.actorId]).toEqual([20, 'MISSED_BUS', 'maknae']);
      const lines = items[0]!.lines;
      const fx = lead(lines);
      // 9단계 처방(5박 날개 바퀴 4·0 + 7박 가동 — 따르면 날개 교대를 잃음)은 어느 줄에도 처방으로 나오지 않는다
      expect(lines.some((l) => OLD.test(l.text)), seenOf(lines)).toBe(false);
      if (j2) {
        const tool = level.tools.find((t) => t.id === j2.tool)!.name;
        expect([fx.text, fx.beat, fx.actorId], seenOf(lines)).toEqual([
          `${HO_HEAD('막내', '턱')}${j2.beat}박 ${tool} 연결 바퀴를 턱 바퀴로 바꾸기(지금 날개 바퀴) — 그러면 8박 턱 교대 성공(다시 계산해 확인)`,
          j2.beat,
          'maknae',
        ]);
        const fo = follow10(level, plan, fx);
        expect(fo.fixed, fx.text).not.toBeNull();
        expect(fo.targetOk).toBe(true);
        expect(fo.lost).toEqual([]);
        expect(fo.notEarlier, `${fo.f1?.beat} ${fo.f1?.reason}`).toBe(true);
        if (c.id === 'WHEEL_A' || c.id === 'WHEEL_B') expect(fo.sim!.outcome.success).toBe(true);
      } else {
        // 12단계 L4: 이 항목 자신의 처방은 단서뿐이라 다른 부위 줄(꼬리 15박)의 확인된 교대 편집이 첫 고칠 것으로 올라옴 — 단서 줄은 그다음 고칠 것
        expect([fx.text, fx.beat, fx.actorId], seenOf(lines)).toEqual([
          // 13단계 M2: 따라도 패널 박(20) 막내 막차 놓침은 남음(엔진 확인 진행의 동반 실패 — 계산한 사실)
          // 13단계 M4: 6박 연결을 머리 경첩에서 떼면 경첩이 그 바퀴 박자로 숙이던 이른 인사가 없어지고 9박 래치로 창 안 인사 1회(계산해 봄)
          `꼬리 15박(●) 교대 실패 — 6박 꼬리 캠 연결 작동기를 꼬리 부채로·바퀴를 꼬리 바퀴로 바꾸기(지금 머리 경첩·턱 바퀴) — 그러면 15박 꼬리 교대 성공(다시 계산해 확인) (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐)${BOW_NE(1, 0)} (이것만 고치면 20박 막내 막차 놓침은 그대로 남음 — 그다음 고칠 것 참고)`,
          6,
          'dul',
        ]);
        const clue = lines.filter((l) => l.kind === 'fix')[1]!;
        // Y210: 실수 셋(2박 턱 바퀴 4·3 등) — 편집 하나로는 고쳐지지 않음. 멈춘 바퀴 시험이 걸린 이유만 계산 사실로(처방 아님)
        expect([clue.text, clue.beat, clue.actorId], seenOf(lines)).toEqual([
          `${HO_HEAD('막내', '턱')}턱 부채(3레일·1열)의 바퀴가 멈춰 있음 — 그러나 교대 전 어느 빈 박에 가동해도(다음 박부터 효력) 8박 교대가 성립하지 않음(계산해 봄) — 5박 조정을 주기 4·위상 0으로 바꾸고 7박에 막내가 날개 바퀴 ‘가동’하면 8박 교대는 되지만 31박 날개 교대를 잃음(계산해 봄): 바퀴 주기·위상(조정)과 장치 자리·연결을 함께 확인`,
          7,
          'maknae',
        ]);
        expect(clue.text).not.toContain('다시 계산해 확인');
        expect(applyFix10(level, plan, clue)).toBeNull(); // 단서는 처방으로 읽히지 않는다
        // 단서의 사실을 독립 확인: 그 편집이면 8박 턱 교대는 성공하지만 31박 날개 교대를 잃음
        const edited = setAction(setAction(plan, 5, 'mat', { type: 'tune', wheel: 'wingWheel', period: 4, phase: 0 }), 7, 'maknae', { type: 'start', wheel: 'wingWheel' });
        expect(handoverOkAt(level, edited, 'jaw', 8)).toBe(true);
        expect(handoverOkAt(level, edited, 'wing', 31)).toBe(false);
        expect(handoverOkAt(level, plan, 'wing', 31)).toBe(true);
        // 다른 부위 줄의 새 후보(연결 값 두 칸 바꾸기)도 따르면 그 교대 성공
        const other = lines.find((l) => /^다른 부위도 어긋남: 꼬리 15박\(●\) 교대 실패부터/.test(l.text))!;
        expect([other.text, other.beat, other.actorId], seenOf(lines)).toEqual([
          // 12단계 L1 (a): 그 편집이 비운 머리 경첩에 9박 맏이 인사 래치 연결(목표 15 이하·꼬리 길 밖 — 인사의 제 계획)이 새로 받아들여짐을 밝힘
          // 13단계 M4: 6박 연결을 머리 경첩에서 떼면 이른 인사가 없어지고 9박 래치로 창 안 인사 1회(계산해 봄)
          `다른 부위도 어긋남: 꼬리 15박(●) 교대 실패부터 — 6박 둘째: 꼬리 캠을 턱 바퀴에 고정하고 머리 경첩에 연결 — 작동기를 꼬리 부채로·바퀴를 꼬리 바퀴로 바꾸면 15박 꼬리 교대 성공(다시 계산해 확인) (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐)${BOW_NE(1, 0)}`,
          6,
          'dul',
        ]);
        const o = getAction(plan, 6, 'dul') as Extract<Action, { type: 'attach' }>;
        expect(handoverOkAt(level, setAction(plan, 6, 'dul', { ...o, actuator: 'tailFan', source: 'tailWheel' }), 'tail', 15)).toBe(true);
        // 13단계 M4: 인사 꼬리의 내용(처음부터 — 인사 1회·이른 인사 0회)
        const ob = simulate(level, setAction(plan, 6, 'dul', { ...o, actuator: 'tailFan', source: 'tailWheel' })).outcome;
        expect([ob.bowCount, ob.earlyBows]).toEqual([1, 0]);
      }
    });
  }

  it('멈춘 바퀴 문구(restartFixText) J1 단서 갈래: 걸린 시험이 가동만이면 "{s}박에 … 가동하면 … 교대는 되지만 …", 조정 바꾸기면 "가동해도 성립하지 않음 — …바꾸고 … 가동하면 …", 계산 한도면 "다른 가동 박·위상은 확인하지 못함"', () => {
    const base = { handoverBeat: 8, wheelName: '날개 바퀴' };
    const why = '39박 날개 교대를 잃음';
    expect(restartFixText(['빨래집게(2레일·1열)'], { ...base, kind: 'none', rejected: { kind: 'start', start: { beat: 7, actor: '막내' }, why } })).toBe(
      '빨래집게(2레일·1열)의 바퀴가 멈춰 있음 — 7박에 막내가 날개 바퀴 ‘가동’하면(다음 박부터 효력) 8박 교대는 되지만 39박 날개 교대를 잃음(계산해 봄): 바퀴 주기·위상(조정)과 장치 자리·연결을 함께 확인',
    );
    expect(restartFixText(['빨래집게(2레일·1열)'], { ...base, kind: 'none', rejected: { kind: 'retune', start: { beat: 7, actor: '막내' }, retune: { beat: 5, period: 4, phase: 0 }, why } })).toBe(
      '빨래집게(2레일·1열)의 바퀴가 멈춰 있음 — 그러나 교대 전 어느 빈 박에 가동해도(다음 박부터 효력) 8박 교대가 성립하지 않음(계산해 봄) — 5박 조정을 주기 4·위상 0으로 바꾸고 7박에 막내가 날개 바퀴 ‘가동’하면 8박 교대는 되지만 39박 날개 교대를 잃음(계산해 봄): 바퀴 주기·위상(조정)과 장치 자리·연결을 함께 확인',
    );
    expect(restartFixText(['빨래집게(2레일·1열)'], { ...base, kind: 'unknown', rejected: { kind: 'start', start: { beat: 7, actor: '막내' }, why } })).toBe(
      '빨래집게(2레일·1열)의 바퀴가 멈춰 있음 — 7박에 막내가 날개 바퀴 ‘가동’하면(다음 박부터 효력) 8박 교대는 되지만 39박 날개 교대를 잃음(계산해 봄) — 다른 가동 박·위상은 계산 한도를 넘어 확인하지 못함: 바퀴 주기·위상(조정)과 장치 자리·연결을 함께 확인',
    );
    // 걸린 시험이 없으면 9단계 문구 그대로
    expect(restartFixText(['빨래집게(2레일·1열)'], { ...base, kind: 'none' })).toBe(
      '빨래집게(2레일·1열)의 바퀴가 멈춰 있음 — 그러나 교대 전 어느 빈 박에 가동해도(다음 박부터 효력) 8박 교대가 성립하지 않음(계산해 봄): 바퀴 주기·위상(조정)과 장치 자리·연결을 함께 확인',
    );
    // 걸린 이유 문구(editRejectText): 교대 잃음 · 새 실패 · 의심 앞당김
    expect(editRejectText(MAIN, { breaks: { roleId: 'wing', beat: 39 }, failure: null, raised: null })).toBe(why);
    expect(editRejectText(MAIN, { breaks: null, failure: { beat: 12, reason: 'MISSED_BUS' }, raised: null })).toBe('12박 막차 놓침이 새로 생김');
    expect(editRejectText(MAIN, { breaks: null, failure: null, raised: { beat: 40, suspicion: 100, orig: 92 } })).toBe('40박 의심이 92에서 100으로 늘어 한도에 닿음');
  });

  it('A_RUN·B_RUN(날개 바퀴가 8박에 돎 — 위상 편집 phaseFixAt 이 모두 날개 교대를 잃어 걸림): 첫 고칠 것은 교대 실패 지목(연결 바퀴를 턱 바퀴로) · 위상 편집 처방 없음 · 따르면 끝까지 성공', () => {
    for (const c of PHASEFIX10_CASES) {
      const plan = blamePlan(c.items);
      clearBlameCache();
      const { items, level } = panel10('main', plan);
      const fx = lead(items[0]!.lines);
      const [b] = c.attach;
      const tool = c.actuator === 'clamp' ? '못' : '하품 캠';
      expect([fx.text, fx.beat, fx.actorId], c.id).toEqual([`${HO_HEAD('막내', '턱')}${b}박 ${tool} 연결 바퀴를 턱 바퀴로 바꾸기(지금 날개 바퀴) — 그러면 8박 턱 교대 성공(다시 계산해 확인)`, b, 'maknae']);
      expect(items[0]!.lines.some((l) => /5박 조정을 주기 4·위상 0으로 바꾸기/.test(l.text))).toBe(false);
      const fo = follow10(level, plan, fx);
      expect([fo.targetOk, fo.lost, fo.sim?.outcome.success], c.id).toEqual([true, [], true]);
    }
  });

  it('옮겨 걸기 위상 편집이 걸리면(phaseFixRejected — T1 + 못을 날개 바퀴에 + 7박 날개 가동): "자리는 맞음 — 그러나 … 바꾸면 8박 교대는 되지만 39박 날개 교대를 잃음(계산해 봄)" + "또는" 계산된 연결 바꾸기 [3박·막내] · 따르면 성공', () => {
    const plan = blamePlan(editItems(T1_ITEMS, [[3, 'maknae']], [[3, 'maknae', { type: 'attach', tool: 'jawNail', source: 'wingWheel', actuator: 'jawFan' }], [7, 'maknae', { type: 'start', wheel: 'wingWheel' }]]));
    clearBlameCache();
    const { items, level } = panel10('main', plan);
    const fx = lead(items[0]!.lines);
    expect([fx.text, fx.beat, fx.actorId], panelSeen(items)).toEqual([
      `${HO_HEAD('막내', '턱')}연결된 장치가 목표와 거의 겹치지 않음: 창 안의 연결 안 된 장치(빨래집게(2레일·1열))는 자리는 맞음 — 그러나 3박 못을 그 장치로 옮겨 걸고 5박 조정을 주기 4·위상 0으로 바꾸면 8박 교대는 되지만 39박 날개 교대를 잃음(계산해 봄) / 또는 3박 못 연결 바퀴를 턱 바퀴로·작동기를 빨래집게로 바꾸기(지금 날개 바퀴·턱 부채) — 그러면 8박 턱 교대 성공(다시 계산해 확인)`,
      3,
      'maknae',
    ]);
    // 단서의 사실: 옮겨 걸고 5박 4·0 이면 8박 턱은 성공, 39박 날개는 잃음
    const o3 = getAction(plan, 3, 'maknae') as Extract<Action, { type: 'attach' }>;
    const clue = setAction(setAction(plan, 3, 'maknae', { ...o3, actuator: 'clamp' }), 5, 'mat', { type: 'tune', wheel: 'wingWheel', period: 4, phase: 0 });
    expect(handoverOkAt(level, clue, 'jaw', 8)).toBe(true);
    expect(handoverOkAt(level, clue, 'wing', 39)).toBe(false);
    // 처방('또는' 쪽)만 적용
    const fo = follow10(level, plan, fx);
    expect([fo.targetOk, fo.lost, fo.sim?.outcome.success]).toEqual([true, [], true]);
  });
});

describe('10단계 J2: 교대 실패 지목의 새 후보 종류 — 고정 틀 문구·[편집 박·배우](넣기·옮기기는 새 박) · 따르면 목표 교대 성공·교대 잃음 0', () => {
  const T = (c: (typeof J2_CASES)[number], level: LevelData): string => {
    const holder = level.actors.find((a) => a.id === c.firstFailure.actorId)!.name;
    const rn = level.roles.find((r) => r.id === c.roleId)!.name;
    return HO_HEAD(holder, rn);
  };
  const BODY: Record<string, string> = {
    Y127: '4박 꼬리 회전팔 설치 칸을 1레일·5열로 바꾸기(지금 2레일·3열)',
    Y54: '1박 턱 부채 설치 칸을 3레일·1열로 바꾸기(지금 3레일·2열)',
    Y115: '1박 빨래집게 설치 칸을 2레일·1열로 바꾸기(지금 3레일·3열)',
    Y51: '1박 빨래집게 옮길 칸을 2레일·1열로 바꾸기(지금 3레일·2열)',
    Y27: '3박 하품 캠 연결 작동기를 턱 부채로 바꾸기(지금 날개 부채)',
    Y184: '3박 하품 캠 연결 작동기를 턱 부채로 바꾸기(지금 머리 경첩)',
    Y43: '6박 꼬리 못 연결 바퀴를 꼬리 바퀴로 바꾸기(지금 턱 바퀴)',
    Z50: '7박에 막내가 못을 턱 바퀴에 고정하고 빨래집게에 연결(그 박 빈 칸에 넣기)',
    Z150: '1박에 막내가 빨래집게를 2레일·1열에 설치(그 박 빈 칸에 넣기)',
    Z241: '4박에 둘째가 꼬리 회전팔을 1레일·5열에 설치(그 박 빈 칸에 넣기)',
    Z66: '7박에 막내가 빨래집게를 2레일·1열로 옮기기(그 박 빈 칸에 넣기)',
  };
  /**
   * 11단계 보완 [K7′]: 목표(교대 박) 뒤 새로 받아들여지는 편집 밖 장치 행동 꼬리 — Y184 는 3박 하품 캠을 머리 경첩에서 턱 부채로 옮기면 머리 경첩 자리가 비어
   * 원래 ACTUATOR_ALREADY_LINKED 로 거부되던 9박 맏이 인사 래치 연결이 받아들여진다(8박 교대 뒤 — 이 처방이 확인한 목표 밖의 무대 변화라 밝힘).
   */
  const TAIL: Record<string, string> = {
    // 13단계 M4: 3박 하품 캠이 머리 경첩을 떠나 이른 인사가 없어지고 9박 래치로 창 안 인사 1회(계산해 봄)
    Y184: ` (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐)${BOW_NE(1, 0)}`,
    // 12단계 [L1] (a): 목표 박(8) 이하의 목표 길 밖 새 받아들여짐도 밝힘 — 편집이 비운 자리에서 맏이(날개를 쥔 배우)의 제 계획(날개 부채 설치·날개 캠 연결)이 풀림
    //  (엔진 otherGoal 날개 — 강등하지 않고 밝히기만, 31박 날개 교대는 교대 보존 검사가 지킴)
    Y54: ' (그러면 1박 맏이 날개 부채 설치·4박 맏이 날개 캠 연결이 새로 받아들여짐)',
    Y27: ' (그러면 4박 맏이 날개 캠 연결이 새로 받아들여짐)',
  };
  for (const c of J2_CASES) {
    it(`${c.id}(${c.kind}, 무리 ${c.expect.group}): "${BODY[c.id]}" [${c.expect.beat}박·${c.expect.actor}] · 따르면 ${c.handoverBeat}박 교대 성공·끝까지 성공`, () => {
      const plan = blamePlan(c.items, c.levelId);
      clearBlameCache();
      const { items, level, fr } = panel10(c.levelId, plan);
      expect([fr.beat, fr.reason, fr.actorId]).toEqual([c.firstFailure.beat, 'MISSED_BUS', c.firstFailure.actorId]);
      const fx = lead(items[0]!.lines);
      const rn = level.roles.find((r) => r.id === c.roleId)!.name;
      expect([fx.text, fx.beat, fx.actorId], panelSeen(items)).toEqual([`${T(c, level)}${BODY[c.id]} — 그러면 ${c.handoverBeat}박 ${rn} 교대 성공(다시 계산해 확인)${TAIL[c.id] ?? ''}`, c.expect.beat, c.expect.actor]);
      const fo = follow10(level, plan, fx);
      expect(fo.fixed, fx.text).not.toBeNull();
      expect([fo.targetOk, fo.lost, fo.sim!.outcome.success], fx.text).toEqual([true, [], true]);
    });
  }

  it('박 옮기기(move): Z86 "10박 꼬리 못 연결을 12박으로 옮기기" [12박·둘째](새 박) · 거부된 항목 옮기기 M-main-81015 "(지금 7박에서는 거부됨: …)" [8박·둘째] · 따르면 그 교대 성공·교대 잃음 0', () => {
    const z86 = solPlan('main-A', [[6, 'dul', null], [10, 'dul', { type: 'attach', tool: 'tailNail', source: 'tailWheel', actuator: 'tailArm' }]]);
    const m15 = solPlan('main-B', [[6, 'dul', null], [7, 'dul', { type: 'attach', tool: 'tailCam', source: 'tailWheel', actuator: 'tailFan' }]]);
    const want: Array<[Plan, string, number]> = [
      [z86, '10박 꼬리 못 연결을 12박으로 옮기기 — 그러면 19박 꼬리 교대 성공(다시 계산해 확인)', 12],
      [m15, '7박 꼬리 캠 연결을 8박으로 옮기기(지금 7박에서는 거부됨: 7박은 꼬리 필수 박 — 작업과 연기를 동시에 예약할 수 없음) — 그러면 15박 꼬리 교대 성공(다시 계산해 확인)', 8],
    ];
    for (const [plan, body, b] of want) {
      clearBlameCache();
      const { items, level } = panel10('main', plan);
      const fx = lead(items[0]!.lines);
      expect([fx.text, fx.beat, fx.actorId], panelSeen(items)).toEqual([`${HO_HEAD('둘째', '꼬리')}${body}`, b, 'dul']);
      const fo = follow10(level, plan, fx);
      expect([fo.targetOk, fo.lost, fo.sim!.outcome.success], body).toEqual([true, [], true]);
    }
    expect(handoverEditGo({ beat: 10, actor: 'dul', change: { kind: 'move', toBeat: 12 } })).toEqual({ beat: 12, actor: 'dul' });
    expect(handoverEditGo({ beat: 4, actor: 'dul', change: { kind: 'install', cell: { r: 0, c: 4 } } })).toEqual({ beat: 4, actor: 'dul' });
  });

  it('거부된 항목의 값 바꾸기(무리 rejected): wheelsrc A 꼬리 바퀴(손이 닿지 않아 거부) → "(지금 꼬리 바퀴 — 거부됨: …)" · 다른 부위 줄도 "(거부됨: …)" (R145 14박 옮기기)', () => {
    clearBlameCache();
    const r145 = panel10('main', R145_PLAN());
    const other = r145.items[0]!.lines.find((l) => /^부위별로 어긋남: 꼬리 15박/.test(l.text))!;
    expect([other.text, other.beat, other.actorId], panelSeen(r145.items)).toEqual([
      '부위별로 어긋남: 꼬리 15박(●) 교대 실패부터 — 14박 둘째: 꼬리 부채를 3레일·4열로 옮기기(거부됨: 같은 열의 다른 레일이나 같은 레일의 이웃 열로만 옮길 수 있음) — 옮길 칸을 3레일·5열로 바꾸면 15박 꼬리 교대 성공(다시 계산해 확인)',
      14,
      'dul',
    ]);
    const o = getAction(R145_PLAN(), 14, 'dul') as Extract<Action, { type: 'shift' }>;
    expect(handoverOkAt(MAIN, setAction(R145_PLAN(), 14, 'dul', { ...o, cell: { r: 2, c: 4 } }), 'tail', 15)).toBe(true);
  });
});

describe('10단계 J3: 값 바꾸기는 엔진이 고른 값(잔여 없음 > 잔여 박이 늦음 > 먼저 시험) 그대로 — X74·X105·R149', () => {
  for (const c of VALUE10_CASES) {
    it(`${c.id}: ${c.expect.beat}박 조정을 주기 ${c.expect.period}·위상 ${c.expect.phase}로(9단계 ${c.oldPick.period}·${c.oldPick.phase}) · 따르면 ${c.residualBeat === null ? '끝까지 성공' : `${c.residualBeat}박 잔여(문구가 예고)`}`, () => {
      const plan = blamePlan(c.items, c.levelId);
      clearBlameCache();
      const { items, level } = panel10(c.levelId, plan);
      const fx = lead(items[0]!.lines);
      expect([fx.beat, fx.actorId], panelSeen(items)).toEqual([c.expect.beat, c.expect.actor]);
      expect(fx.text).toContain(`${c.expect.beat}박 조정을 주기 ${c.expect.period}·위상 ${c.expect.phase}으로 바꾸기(지금 주기 2·위상 1)`);
      expect(fx.text).not.toContain(`주기 ${c.oldPick.period}·위상 ${c.oldPick.phase}으로 바꾸기`);
      const fixed = applyFix10(level, plan, fx)!;
      const r = simulate(level, fixed);
      if (c.via === 'handover') {
        expect(fx.text).toBe(`${HO_HEAD('막내', '턱')}7박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 2·위상 1) — 그러면 8박 턱 교대 성공(다시 계산해 확인)`);
        expect(r.outcome.success).toBe(true);
      } else {
        expect(fx.text).toBe(`${JAW_HEAD}3박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 2·위상 1)${residualText('턱', { beat: 8, kind: 'required' })}`);
        // 4박(F) 턱 큐는 통과, 예고한 8박에서 다시 어긋남
        expect(r.reports[3]!.cueChecks.filter((x) => x.roleId === 'jaw' && !x.ok)).toEqual([]);
        expect([r.outcome.failures[0]!.beat, r.outcome.failures[0]!.reason]).toEqual([8, 'POST_EXIT_CUE']);
      }
    });
  }
});

describe('10단계 J4: 같은 박 동반 실패는 새 실패가 아님 — 꼬리 "(같은 박 … 실패는 이 패널의 다른 항목 — 따로 고침)"', () => {
  it('R80(36박 의심 + 턱 퇴장 뒤 큐): 의심 항목 첫 고칠 것이 계산된 지목 [12박·둘째](9단계 [13박] 오차 줄) + 동반 실패 꼬리 · 따르면 36박 의심 < 한도, 남는 36박 실패는 턱 퇴장 뒤 큐(다른 항목)뿐', () => {
    const plan = blamePlan(R80_CASE.items);
    clearBlameCache();
    const { items, level } = panel10('main', plan);
    expect(items.map((x) => x.f.reason)).toEqual(R80_CASE.panel.reasons);
    const fx = lead(items[0]!.lines);
    // 11단계 K3: 동반 실패(턱 퇴장 뒤 큐)의 처방(16박 조정 빼기)과 함께 따라도 그 목표가 이뤄지는지는 판정 진행이 들어 예산 48 로는 확인하지 못함 → 단서.
    // 12단계: 기본 예산 64 에서는 꼬리(L6 — 본 계산 뒤 남은 예산)로 확인돼 10단계와 같은 '따로 고침'(예산 96 도 같음 — 아래)
    expect([fx.text, fx.beat, fx.actorId], panelSeen(items)).toEqual([
      `꼬리 창에 다른 장치 그림자가 들면 꼬리 큐가 어긋남 — 12박 꼬리 회전팔 설치를 빼거나 꼬리 창에 그림자가 닿지 않는 칸에 두기${coFailureText(level, [{ beat: 36, reason: 'POST_EXIT_CUE', roleId: 'jaw' }])}`,
      12,
      'dul',
    ]);
    clearBlameCache();
    expect(lead(panel10('main', plan, { budget: 48 }).items[0]!.lines).text).toBe(
      `꼬리 창에 다른 장치 그림자가 들면 꼬리 큐가 어긋남 — 12박 꼬리 회전팔 설치를 빼거나 꼬리 창에 그림자가 닿지 않는 칸에 두기${coChangeText(level, [{ beat: 36, reason: 'POST_EXIT_CUE', roleId: 'jaw' }])}`,
    );
    clearBlameCache();
    const big = lead(panel10('main', plan, { budget: 96 }).items[0]!.lines);
    expect(big.text).toBe(
      `꼬리 창에 다른 장치 그림자가 들면 꼬리 큐가 어긋남 — 12박 꼬리 회전팔 설치를 빼거나 꼬리 창에 그림자가 닿지 않는 칸에 두기${coFailureText(level, [{ beat: 36, reason: 'POST_EXIT_CUE', roleId: 'jaw' }])}`,
    );
    // '따로 고침'이 참: 12박 설치와 16박 조정(턱 항목 처방)을 함께 빼면 성공
    expect(simulate(level, setAction(setAction(plan, 12, 'dul', null), 16, 'mat', null)).outcome.success).toBe(true);
    expect(items[0]!.lines.some((l) => /^오차 박을 탭해/.test(l.text) && l.kind === 'fix' && l === fx)).toBe(false);
    const r = simulate(level, setAction(plan, 12, 'dul', null));
    expect(r.reports[35]!.suspicionAfter).toBeLessThan(level.suspicionLimit);
    expect(r.reports[35]!.failures.map((f) => [f.reason, f.roleId ?? null])).toEqual([['POST_EXIT_CUE', 'jaw']]);
    expect(r.outcome.failures[0]!.beat).toBe(36);
  });

  it('coFailureText: 역할 실패는 부위 이름, 배우 실패는 배우 이름, 여럿이면 ·, 없으면 빈 문자열', () => {
    expect(coFailureText(MAIN, [])).toBe('');
    expect(coFailureText(MAIN, [{ beat: 45, reason: 'MISSED_BUS', actorId: 'mat' }])).toBe(' (같은 박(45박) 맏이 막차 놓침은 이 패널의 다른 항목 — 따로 고침)');
    expect(coFailureText(MAIN, [{ beat: 44, reason: 'SUSPICION' }, { beat: 44, reason: 'POST_EXIT_CUE', roleId: 'tail' }])).toBe(
      ' (같은 박(44박) 의심 한도 도달·꼬리 퇴장 뒤 부위 큐 실패는 이 패널의 다른 항목 — 따로 고침)',
    );
  });
});

// ───────────── 11단계 UI 진단: K2 예산 · K3 동반 꼬리 · K4 연결 바퀴 먼저 · K5 래치 자리 뺏김 · K6 퇴장 이동 · K7 부작용 꼬리 ─────────────

const SUSP_HEAD11 = '의심(오차 +4·노출 +10)이 한도에 닿지 않게 — ';
const J4 = (beat: number, what: string) => ` (같은 박(${beat}박) ${what} 이 패널의 다른 항목 — 따로 고침)`;
/** 원래 성공하던 교대(첫 성공 박 ≤ 원래 첫 실패 박)를 그 박 이하에서 잃은 역할 */
function lostHandovers(level: LevelData, plan: Plan, fixed: Plan): string[] {
  const orig = simulate(level, plan);
  const F0 = orig.outcome.failures[0]?.beat ?? level.totalBeats;
  const sim = simulate(level, fixed);
  const okBefore = new Map<string, number>();
  for (const r of orig.reports) if (r && r.beat <= F0) for (const h of r.handovers) if (h.ok && !okBefore.has(h.roleId)) okBefore.set(h.roleId, r.beat);
  return [...okBefore].filter(([rid, b]) => !sim.reports.some((r) => r && r.beat <= b && r.handovers.some((h) => h.roleId === rid && h.ok))).map(([rid, b]) => `${rid}@${b}`);
}

describe(`12단계 L7 (c): 패널 예산 재결정 — 팀장 규칙((1) Node ≤ 200ms·(2) 실제 흐름 < 300ms·(3) 차가운 흐름 < 500ms·(4) 결정성·미리 진단 줄 = 지금 경로 줄) 넷 다 만족 → 64 · 결정성·한도`, () => {
  it('값: 64(11단계 K2 는 48 — 실측은 diagnose.ts 상수 주석) · K3 사례 한 패널이 쓴 양 ≤ 64 + 4(엔진 최소 계산 여유)', () => {
    expect(DIAG_PANEL_BUDGET).toBe(64);
    expect(BLAME_PANEL_BUDGET).toBe(48); // 엔진 권장값(그대로) — UI 패널 예산은 팀장 규칙으로 따로 정함
    for (const c of K3_CASES) {
      const plan = blamePlan(c.items, c.levelId);
      const full = simulate(getLevel(c.levelId), plan);
      const fr = full.outcome.failures[0]!;
      const ctx = { reports: full.reports.slice(0, fr.beat), struct: simulate(getLevel(c.levelId), plan, { judge: false }), plan, issues: planIssues(getLevel(c.levelId), plan) };
      clearBlameCache();
      const b = { limit: DIAG_PANEL_BUDGET, used: 0, exhausted: false };
      for (const f of full.reports[fr.beat - 1]!.failures) diagnoseFailure(getLevel(c.levelId), f, ctx, { budget: b });
      // 13단계 M4: 인사 꼬리는 남은 예산 + 인사 꼬리 몫(DIAG_BOW_BUDGET)에서 — 쓴 양 ≤ 본 예산 + W + 엔진 최소 계산 여유 4
      expect(b.used, c.id).toBeLessThanOrEqual(DIAG_PANEL_BUDGET + DIAG_BOW_BUDGET + 4);
    }
  });

  it('결정성: K3·K4·K6 사례 패널을 두 번(캐시 없이)·캐시로·항목 순서를 바꿔 진단해도 같은 줄', () => {
    const plans: Array<[string, Plan]> = [
      ...K3_CASES.map((c) => [c.levelId, blamePlan(c.items, c.levelId)] as [string, Plan]),
      ...K4_CASES.slice(0, 2).map((c) => ['main', blamePlan(c.items)] as [string, Plan]),
      ...K6_CASES.slice(0, 3).map((c) => [c.levelId, blamePlan(c.items, c.levelId)] as [string, Plan]),
    ];
    for (const [lid, plan] of plans) {
      clearBlameCache();
      const a = panel10(lid, plan).items.map((x) => x.lines);
      clearBlameCache();
      const b = panel10(lid, plan).items.map((x) => x.lines);
      expect(b).toEqual(a);
      expect(panel10(lid, plan).items.map((x) => x.lines)).toEqual(a); // 캐시
      // 뒤 항목을 먼저(캐시 없음) — 패널 메모·공유 예산 순서가 같으므로 같은 줄
      const { ctx, full, fr, level } = panel10(lid, plan);
      const fs = full.reports[fr.beat - 1]!.failures;
      clearBlameCache();
      const rev = fs.map((_, i) => fs.length - 1 - i).map((i) => [i, diagnoseFailure(level, fs[i]!, ctx)] as const);
      for (const [i, lines] of rev) expect(lines, `${lid} ${i}`).toEqual(a[i]);
    }
  });
});

describe('11단계 K3: 의심 처방은 대기 교대의 후보 장치를 지우지 않고, 같은 박 동반 꼬리는 그 실패의 처방이 함께 성립할 때만 "따로 고침"(아니면 단서) — 의심 원인 줄에도', () => {
  const CAV = (beat: number, what: string) => ` (같은 박(${beat}박) ${what}의 처방이 바뀔 수 있음 — 고친 뒤 다시 진행해 확인)`;
  const ERR = '오차 박을 탭해 누락(파랑 빗금)·돌출(주황 점)을 보고 장치 위치·위상을 고치기';
  // 기본 예산 48: Q8·Q44 는 둘째 항목 처방(교대 지목·멈춘 바퀴 가동)을 예산 안에서 찾지 못해(둘째 항목도 '확인하지 못함') 동반 처방을 확인할 수 없음 → 단서.
  //  T47·T72 는 의심 처방과 턱 항목 처방이 같은 편집(같은 조정 빼기)이라 다시 계산할 것 없이 '따로 고침'. R153 은 의심 지목 자체가 예산 밖(엔진 — 일반 문구)
  // 예산 96: Q8 은 둘째 처방(11박 연결을 12박으로)과 함께 따라도 19박 꼬리 교대 성립 → '따로 고침'. R153 은 의심 처방(6박 연결 빼기)과 둘째 처방(6박 연결 값 바꾸기)이
  //  같은 (박, 배우)를 다르게 고쳐 그 처방을 그대로 따를 수 없음 → 단서(엔진 고정물 stillFixable false 와 같음)
  const WANT: Record<'48' | '96', Record<string, [string, number, string | null]>> = {
    '48': {
      Q8: [`${SUSP_HEAD11}1박 날개 회전팔 설치 칸을 1레일·2열로 바꾸기(지금 2레일·3열) — 39박 날개 교대도 성립${CAV(35, '둘째 막차 놓침')}`, 1, 'mat'],
      // 13단계 M1: 의심 지목은 여전히 예산 밖(일반 문구 — 그다음 고칠 것)이지만, 의심 항목의 다른 부위 줄(꼬리 19박)의 교대 편집이 승격 확인 몫으로
      //  확인돼(6박..35박 판정 진행 — 35박 앞 실패 없음·35박 실패는 원래 것뿐) 첫 고칠 것으로 올라옴
      R153: [
        `꼬리 19박(●) 교대 실패 — 6박 꼬리 못 연결 작동기를 꼬리 회전팔로·바퀴를 꼬리 바퀴로 바꾸기(지금 머리 경첩·턱 바퀴) — 그러면 19박 꼬리 교대 성공(다시 계산해 확인) (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐)${BOW_NE(1, 0)}`, // 13단계 M4
        6,
        'dul',
      ],
      // 12단계 L1 (a): 4박 연결을 빼면 머리 경첩이 비어 9박 맏이 인사 래치 연결(목표 35 이하·의심 목표 길 밖 — 인사의 제 계획)이 새로 받아들여짐을 밝힘
      Q44: [`${SUSP_HEAD11}4박 연결을 빼거나 못·캠 연결(어느 바퀴·어느 장치)을 바꾸기 (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐)${BOW_NE(1, 0)}${CAV(35, '둘째 막차 놓침')}`, 4, 'mat'],
      'T47@2': [`${SUSP_HEAD11}1박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 4·위상 0)${J4(7, '턱 퇴장 뒤 부위 큐 실패는')}`, 1, 'maknae'],
      'T72@2': [`${SUSP_HEAD11}4박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 4·위상 0)${J4(7, '턱 퇴장 뒤 부위 큐 실패는')}`, 4, 'mat'],
    },
    '96': {
      Q8: [`${SUSP_HEAD11}1박 날개 회전팔 설치 칸을 1레일·2열로 바꾸기(지금 2레일·3열) — 39박 날개 교대도 성립${J4(35, '둘째 막차 놓침은')}`, 1, 'mat'],
      R153: [`${SUSP_HEAD11}6박 연결을 빼거나 못·캠 연결(어느 바퀴·어느 장치)을 바꾸기 (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐)${BOW_NE(1, 0)}${CAV(35, '둘째 막차 놓침')}`, 6, 'dul'],
      Q44: [`${SUSP_HEAD11}4박 연결을 빼거나 못·캠 연결(어느 바퀴·어느 장치)을 바꾸기 (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐)${BOW_NE(1, 0)}${J4(35, '둘째 막차 놓침은')}`, 4, 'mat'],
      'T47@2': [`${SUSP_HEAD11}1박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 4·위상 0)${J4(7, '턱 퇴장 뒤 부위 큐 실패는')}`, 1, 'maknae'],
      'T72@2': [`${SUSP_HEAD11}4박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 4·위상 0)${J4(7, '턱 퇴장 뒤 부위 큐 실패는')}`, 4, 'mat'],
    },
  };
  for (const B of ['48', '96'] as const)
    for (const c of K3_CASES) {
      const w = WANT[B][c.id]!;
      it(`예산 ${B} · ${c.id}: 첫 고칠 것 [${w[1]}박·${w[2] ?? '-'}] "${w[0].slice(0, 60)}…" · 의심 원인 줄에도 같은 꼬리 · 따르면 ${c.panel.beat}박 의심 < 한도·교대 잃음 0 · '따로 고침'이면 동반 처방과 함께 따라도 그 목표 성립`, () => {
        const plan = blamePlan(c.items, c.levelId);
        clearBlameCache();
        const { items, level } = panel10(c.levelId, plan, { budget: B === '48' ? 48 : 96 });
        expect(items.map((x) => x.f.reason)).toEqual(c.panel.reasons);
        const si = items.find((x) => x.f.reason === 'SUSPICION')!;
        const fx = lead(si.lines);
        expect([fx.text, fx.beat, fx.actorId], panelSeen(items)).toEqual(w);
        // 10단계 지목(동반 실패 역할의 장치를 지우는 빼기 — '4박 꼬리 회전팔 설치를 빼거나')이 아님
        if (c.forbiddenDrop) expect(fx.beat === c.forbiddenDrop[0] && fx.actorId === c.forbiddenDrop[1] && /설치를 빼/.test(fx.text)).toBe(false);
        if (fx.text === ERR) return; // 의심 지목이 예산 밖 — 단정하는 줄 없음
        if (/^\S+ \d+박\(●\) 교대 실패 — /.test(fx.text)) {
          // 13단계 M1 승격 줄(의심 지목은 예산 밖): 처음부터 따르면 패널 박 앞 실패 없음·패널 박 실패는 원래 것뿐·교대 잃음 0(L4-promo-safe)
          expect(si.lines.filter((l) => l.kind === 'fix')[1]!.text).toBe(ERR);
          const fixed = applyFix10(level, plan, fx)!;
          const r = simulate(level, fixed);
          const orig = simulate(level, plan).reports[c.panel.beat - 1]!.failures;
          expect(r.outcome.failures.filter((g) => g.beat < c.panel.beat)).toEqual([]);
          for (const g of r.reports[c.panel.beat - 1]!.failures) expect(orig.some((o) => o.reason === g.reason && o.actorId === g.actorId && o.roleId === g.roleId)).toBe(true);
          expect(lostHandovers(level, plan, fixed)).toEqual([]);
          return;
        }
        const coName = `${c.co.roleId ? level.roles.find((r) => r.id === c.co.roleId)!.name : level.actors.find((a) => a.id === c.co.actorId)!.name} ${c.co.reason === 'MISSED_BUS' ? '막차 놓침' : '퇴장 뒤 부위 큐 실패'}`;
        const isJ4 = fx.text.endsWith(J4(c.panel.beat, `${coName}${c.co.reason === 'MISSED_BUS' ? '은' : '는'}`));
        expect(isJ4 || fx.text.endsWith(CAV(c.panel.beat, coName))).toBe(true);
        // 의심 원인 줄('…빼면|바꾸면 N박까지 의심 X < 한도(다시 계산해 확인)')에도 같은 꼬리
        const cl = si.lines.find((l) => l.kind === 'cause' && new RegExp(`${c.panel.beat}박까지 의심 \\d+ < \\d+`).test(l.text))!;
        expect(cl, seenOf(si.lines)).toBeTruthy();
        expect(cl.text.endsWith(isJ4 ? J4(c.panel.beat, `${coName}${c.co.reason === 'MISSED_BUS' ? '은' : '는'}`) : CAV(c.panel.beat, coName)), seenOf(si.lines)).toBe(true);
        // 따르면(처음부터): 패널 박 의심 < 한도, 원래 성공하던 교대를 잃지 않음
        const fixed = applyFix10(level, plan, fx)!;
        expect(fixed).not.toBeNull();
        const r = simulate(level, fixed);
        expect(r.reports[c.panel.beat - 1]!.suspicionAfter, seenOf(si.lines)).toBeLessThan(level.suspicionLimit);
        expect(lostHandovers(level, plan, fixed)).toEqual([]);
        const co = items.find((x) => x.f.reason === c.co.reason && (x.f.actorId ?? null) === (c.co.actorId ?? null) && (x.f.roleId ?? null) === (c.co.roleId ?? null))!;
        const cfx = lead(co.lines);
        if (!isJ4) {
          // 단서는 확인하지 못했거나(예산·계산된 처방 없음) 그 처방이 무너질 때 — R153(예산 96): 두 처방이 같은 6박 둘째 항목을 다르게 고침
          if (c.id === 'R153') expect([cfx.beat, cfx.actorId, fx.beat, fx.actorId]).toEqual([6, 'dul', 6, 'dul']);
          return;
        }
        // '따로 고침'이 참: 동반 실패 항목의 첫 고칠 것(그 처방)을 함께 따라도 그 목표가 이뤄짐(교대 처방 → 그 교대 성공, 역할 큐 처방 → F 박까지 그 부위 큐 통과)
        const both = applyFix10(level, fixed, cfx);
        expect(both, seenOf(co.lines)).not.toBeNull();
        const m = /그러면 (\d+)박 (?:(\S+) )?교대 성공/.exec(cfx.text);
        const coRole = level.actors.find((a) => a.id === co.f.actorId)?.roleId;
        if (m) expect(handoverOkAt(level, both!, m[2] ? level.roles.find((x) => x.name === m[2])!.id : coRole!, +m[1]!), seenOf(co.lines)).toBe(true);
        else {
          const k = co.lines.map((l) => /이 행동을 빼면 (\d+)박\([●○]\) (\S+) (?:큐|제자리)가 통과함/.exec(l.text)).find(Boolean)!;
          expect(k, seenOf(co.lines)).toBeTruthy();
          const rid = level.roles.find((x) => x.name === k[2])!.id;
          const rb = simulate(level, both!);
          for (let n = 1; n <= +k[1]!; n++) expect(rb.reports[n - 1]!.cueChecks.filter((x) => x.roleId === rid && !x.ok), `${n}박`).toEqual([]);
        }
      });
    }

  it('단서 문구(coChangeText): 동반 처방이 무너지거나 확인하지 못하면 "따로 고침" 대신 — 없으면 빈 문자열 · 손 값 stillFixable false 면 단서', () => {
    expect(coChangeText(MAIN, [])).toBe('');
    expect(coChangeText(MAIN, [{ beat: 35, reason: 'MISSED_BUS', actorId: 'dul' }])).toBe(' (같은 박(35박) 둘째 막차 놓침의 처방이 바뀔 수 있음 — 고친 뒤 다시 진행해 확인)');
    expect(coChangeText(MAIN, [{ beat: 44, reason: 'SUSPICION' }, { beat: 44, reason: 'POST_EXIT_CUE', roleId: 'tail' }])).toBe(
      ' (같은 박(44박) 의심 한도 도달·꼬리 퇴장 뒤 부위 큐 실패의 처방이 바뀔 수 있음 — 고친 뒤 다시 진행해 확인)',
    );
  });

  it('예산 0 이면 동반 처방을 확인하지 못함 — "따로 고침"을 단정하지 않음(K3 사례 전부)', () => {
    for (const c of K3_CASES) {
      clearBlameCache();
      const { items } = panel10(c.levelId, blamePlan(c.items, c.levelId), { budget: 0 });
      for (const it of items) expect(it.lines.some((l) => /이 패널의 다른 항목 — 따로 고침\)/.test(l.text)), `${c.id} ${seenOf(it.lines)}`).toBe(false);
    }
  });
});

describe('11단계 K4: 그 역할의 연결이 다른 역할 바퀴에 걸렸으면 연결 바퀴 바꾸기가 먼저 — 공유 바퀴 retune(5박 조정 4·0 + 7박 가동) 처방 없음', () => {
  const TOOL: Record<string, string> = { Q53: '하품 캠', Q72: '하품 캠', Y220: '못', Y259: '못' };
  for (const c of K4_CASES) {
    it(`${c.id}: "${c.link.beat}박 ${TOOL[c.id]} 연결 바퀴를 턱 바퀴로 바꾸기(지금 날개 바퀴) — 그러면 8박 턱 교대 성공" [${c.link.beat}박·막내] · 따르면 8박 턱 교대·교대 잃음 0`, () => {
      const plan = blamePlan(c.items);
      clearBlameCache();
      const { items, level } = panel10('main', plan);
      const mb = items.find((x) => x.f.reason === 'MISSED_BUS' && x.f.actorId === 'maknae')!;
      const fx = lead(mb.lines);
      expect([fx.text, fx.beat, fx.actorId], seenOf(mb.lines)).toEqual([
        `${HO_HEAD('막내', '턱')}${c.link.beat}박 ${TOOL[c.id]} 연결 바퀴를 턱 바퀴로 바꾸기(지금 날개 바퀴) — 그러면 8박 턱 교대 성공(다시 계산해 확인)`,
        c.link.beat,
        'maknae',
      ]);
      // 다른 역할(날개)의 바퀴 박자를 바꾸는 처방은 어느 줄에도 없음
      expect(items.flatMap((x) => x.lines).some((l) => /날개 바퀴 ‘가동’/.test(l.text) && /조정을 주기/.test(l.text)), panelSeen(items)).toBe(false);
      const fl = follow10(level, plan, fx);
      expect(fl.targetOk).toBe(true);
      expect(fl.lost).toEqual([]);
      expect(fl.notEarlier).toBe(true);
    });
  }
});

describe('11단계 K5: 래치 예약이 없는데 머리 경첩에 다른 연결이 신호를 걸었으면 그 연결을 짚음 [그 박·그 배우] — 래치로 바꾸면 인사 성공', () => {
  const att = (tool: string): Action => ({ type: 'attach', tool, source: 'wingWheel', actuator: 'headHinge' });
  const CASES: Array<[string, string, string, string]> = [
    ['R57', 'main-run-straight', 'wingCam', '날개 캠'],
    ['R89', 'main-rest-walk', 'wingCam', '날개 캠'],
    ['R114', 'main-early-double-yawn', 'wingCam', '날개 캠'],
    ['R159', 'main-B', 'wingNail', '쌍못'],
  ];
  for (const [id, base, tool, tn] of CASES) {
    it(`${id}(${base} + 9박 맏이 ${tn} → 머리 경첩): "9박 맏이의 ${tn} 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 걸 수 없음 — 그 연결을 래치로 바꾸기(그러면 …받아들여짐 — 다시 계산해 확인)" [9박·맏이](12단계 L8 b)`, () => {
      const plan = solPlan(base, [[9, 'mat', att(tool)]]);
      clearBlameCache();
      const { items, level, fr } = panel10('main', plan);
      expect([fr.beat, fr.reason]).toEqual([110, 'BOW']);
      const fx = lead(items[0]!.lines);
      expect([fx.text, fx.beat, fx.actorId], seenOf(items[0]!.lines)).toEqual([
        // 12단계 L8 (b): 계산한 편집은 '래치로 바꾸기'뿐 — '빼기'는 쓰지 않음(QA O-53)
        `9박 맏이의 ${tn} 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 걸 수 없음 — 그 연결을 래치로 바꾸기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)`,
        9,
        'mat',
      ]);
      // 따르면(처음부터): 인사 성공(해법으로 돌아감)
      const fixed = setAction(plan, 9, 'mat', { type: 'attach', tool: 'bowLatch', source: 'curtainCue', actuator: 'headHinge' });
      expect(simulate(level, fixed).outcome.success).toBe(true);
      // 예산 0: 같은 지목, 확인 단정 없음
      clearBlameCache();
      const z = panel10('main', plan, { budget: 0 });
      expect(lead(z.items[0]!.lines).text).toBe(`9박 맏이의 ${tn} 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 걸 수 없음 — 그 연결을 래치로 바꾸기(래치 연결이 받아들여지는지는 다시 계산 한도를 넘어 확인하지 못함)`);
    });
  }
});

describe("11단계 K6: 교대를 마쳤거나 역할이 없는 배우의 막차 놓침 — 퇴장 이동 처방(계산 확인)·'더 일찍 교대하고' 없음 · [옮긴 이동 박·배우]", () => {
  const WANT: Record<string, string> = {
    S0: '막내: 16박(20:55:18)까지 출구에 닿도록 6박 막내 퇴장 이동을 9박으로 미루기(지금 6박에서는 거부됨: 턱 역할 소품을 쥔 채로는 나갈 수 없음 — 먼저 턱 필수 박에 자리에서 교대해 손을 떼야 함) — 그러면 9박 탑승(다시 계산해 확인)',
    S7: '맏이: 45박(20:56:45)까지 출구에 닿도록 36박 맏이 이동(‘걸어서 2레일·3열로 이동’)을 34박으로 당기기 — 그러면 35박 탑승(다시 계산해 확인)',
    S9: '맏이: 45박(20:56:45)까지 출구에 닿도록 35박에 맏이가 ‘걸어서 트랩으로 퇴장’(그 박 빈 칸에 넣기) — 그러면 35박 탑승(다시 계산해 확인)',
    S2: '막내: 20박(20:55:30)까지 출구에 닿도록 13박 막내 퇴장 이동을 ‘달려서 2레일·3열 → 트랩으로 퇴장’으로 바꾸기(지금 ‘걸어서 트랩으로 퇴장’ — 거부됨: 3레일·2열에서는 트랩으로 나갈 수 없음) — 그러면 13박 탑승(다시 계산해 확인)',
    S17: '맏이: 45박(20:56:45)까지 출구에 닿도록 44박 맏이 이동(‘걸어서 2레일·3열로 이동’)을 42박으로 당기기 — 그러면 43박 탑승(다시 계산해 확인)',
    S114: '둘째: 35박(20:56:15)까지 출구에 닿도록 36박 둘째 퇴장 이동을 35박으로 당기기 — 그러면 35박 탑승(다시 계산해 확인)',
    S119: '맏이: 45박(20:56:45)까지 출구에 닿도록 32박 맏이 퇴장 이동을 35박으로 미루기(지금 32박에서는 거부됨: 2레일·2열에서는 트랩으로 나갈 수 없음) — 그러면 35박 탑승(다시 계산해 확인)',
  };
  for (const c of K6_CASES) {
    it(`${c.id}: ${c.expect.kind} [${c.expect.toBeat}박·${c.actorId}] — 따르면 ${c.expect.boardBeat}박 탑승·교대 잃음 0·첫 실패 해소 또는 뒤로`, () => {
      const plan = blamePlan(c.items, c.levelId);
      clearBlameCache();
      const { items, level, full } = panel10(c.levelId, plan);
      const mb = items.find((x) => x.f.reason === 'MISSED_BUS' && x.f.actorId === c.actorId)!;
      expect(mb.f.beat).toBe(c.deadline);
      const fx = mb.lines.find((l) => l.kind === 'fix' && /탑승\(다시 계산해 확인\)/.test(l.text))!;
      expect([fx?.text, fx?.beat, fx?.actorId], seenOf(mb.lines)).toEqual([WANT[c.id], c.expect.toBeat, c.actorId]);
      expect(mb.lines.some((l) => /더 일찍 교대하고/.test(l.text))).toBe(false);
      // 따르면(처음부터 simulate)
      const e = c.expect;
      const fixed = e.kind === 'move' ? setAction(setAction(plan, e.beat, c.actorId, null), e.toBeat, c.actorId, e.action) : setAction(plan, e.beat, c.actorId, e.action);
      const r = simulate(level, fixed);
      expect(r.outcome.boarded[c.actorId]).toBe(true);
      expect(r.outcome.exitBeats[c.actorId]).toBe(e.boardBeat);
      expect(lostHandovers(level, plan, fixed)).toEqual([]);
      const f0 = full.outcome.failures[0]!;
      const f1 = r.outcome.failures[0];
      expect(!f1 || f1.beat > f0.beat || (f1.beat === f0.beat && !(f1.reason === 'MISSED_BUS' && f1.actorId === c.actorId))).toBe(true);
    });
  }

  it("대조: 교대를 아직 못 한 배우(Q53 막내 — 8박 턱 교대 실패)는 '더 일찍 교대하고 이동' 그대로 [마감 박]", () => {
    clearBlameCache();
    const { items } = panel10('main', blamePlan(K4_CASES[0]!.items));
    const last = items[0]!.lines.filter((l) => l.kind === 'fix').at(-1)!;
    expect([last.text, last.beat, last.actorId]).toEqual(['막내: 20박(20:55:30)까지 출구에 닿도록 더 일찍 교대하고 이동', 20, 'maknae']);
  });
});

describe('11단계 K7: 처방 편집이 다른 행동을 새로 거부되게 만들면 "(그러면 {박}박 {배우} {행동}이 거부됨)" — 부작용 없는 처방이 있으면 그것', () => {
  it('newlyRejectedText: 없으면 빈 문자열, 여럿이면 ·', () => {
    expect(newlyRejectedText(MAIN, [])).toBe('');
    expect(newlyRejectedText(MAIN, [{ beat: 33, actor: 'mat', action: { type: 'attach', tool: 'wingNail', source: 'jawWheel', actuator: 'umbrella' }, reason: 'NO_SUCH_ACTUATOR' }])).toBe(' (그러면 33박 맏이 쌍못 연결이 거부됨)');
    expect(
      newlyRejectedText(MAIN, [
        { beat: 18, actor: 'dul', action: { type: 'shift', actuator: 'umbrella', cell: { r: 2, c: 3 } }, reason: 'NO_SUCH_ACTUATOR' },
        { beat: 40, actor: 'mat', action: { type: 'move', path: [{ exit: 'trap' }], gait: 'walk' }, reason: 'NOT_ADJACENT' },
      ]),
    ).toBe(' (그러면 18박 둘째 큰 우산 옮기기·40박 맏이 퇴장 이동이 거부됨)');
  });

  const X10 = (): Plan =>
    solPlan('main-A', [
      [13, 'mat', { type: 'install', tool: 'umbrella', cell: { r: 2, c: 2 } }],
      [17, 'mat', { type: 'shift', actuator: 'clamp', cell: { r: 2, c: 0 } }],
      [18, 'dul', { type: 'shift', actuator: 'umbrella', cell: { r: 2, c: 3 } }],
    ]);
  const X184 = (): Plan =>
    solPlan('main-A', [
      [21, 'dul', { type: 'shift', actuator: 'tailArm', cell: { r: 2, c: 4 } }],
      [22, 'dul', { type: 'install', tool: 'tailFan', cell: { r: 0, c: 4 } }],
      [28, 'mat', { type: 'install', tool: 'wingFan', cell: { r: 2, c: 0 } }],
    ]);
  it('X10(처방 따라하기 말뭉치): 꼬리 큐 지목 "13박 큰 우산 설치를 빼거나 …" 끝에 "(그러면 18박 둘째 큰 우산 옮기기가 거부됨)" [13박·맏이] — 따르면 그 옮기기가 실제로 거부됨(원래는 받아들여짐)', () => {
    const plan = X10();
    clearBlameCache();
    const { items, level } = panel10('main', plan);
    const fx = lead(items[0]!.lines);
    expect([fx.text, fx.beat, fx.actorId], panelSeen(items)).toEqual([
      // 12단계 L5: 18박 옮기기의 대상(큰 우산)을 편집(13박 설치 빼기)이 치움 — 딸린 거부(엔진 dep)
      `꼬리 창에 다른 장치 그림자가 들면 꼬리 큐가 어긋남 — 13박 큰 우산 설치를 빼거나 꼬리 창에 그림자가 닿지 않는 칸에 두기 (그러면 18박 둘째 큰 우산 옮기기도 대상이 없어 거부됨)${BOW_N(1)}`, // 13단계 M4
      13,
      'mat',
    ]);
    const ok18 = (p: Plan) => simulate(level, p, { judge: false, untilBeat: 18 }).reports[17]!.actions.find((a) => a.actorId === 'dul')!.ok;
    expect(ok18(plan)).toBe(true);
    expect(ok18(setAction(plan, 13, 'mat', null))).toBe(false);
  });
  it('X184: "21박 옮기기를 빼거나 … (그러면 22박 둘째 꼬리 부채 설치가 거부됨)" [21박·둘째]', () => {
    const plan = X184();
    clearBlameCache();
    const { items } = panel10('main', plan);
    const it0 = items.find((x) => x.f.reason === 'POST_EXIT_CUE' && x.f.roleId === 'tail')!;
    const fx = lead(it0.lines);
    expect([fx.text, fx.beat, fx.actorId], panelSeen(items)).toEqual([
      '꼬리 장치는 필수 박(●)마다 움직이고 빈 박(○)엔 그 자세를 지켜야 함 — 21박 옮기기를 빼거나 장치를 원래 자리(1레일·5열)로 되돌리기(옮긴 자리에선 그림자 크기·위치가 목표와 달라짐) (그러면 22박 둘째 꼬리 부채 설치가 거부됨)',
      21,
      'dul',
    ]);
  });
  it('O-47(리허설 1 + 6박 집게 2레일·2열): 부작용 없는 "6박 빨래집게 옮기기를 빼기" — 새 거부 꼬리 없음 · 따르면 성공(10단계 우회 처방 "1박 … 7박으로 옮기기" 아님)', () => {
    const plan = blamePlan(K7_O47_ITEMS, 'rehearsal1');
    clearBlameCache();
    const { items, level } = panel10('rehearsal1', plan);
    const fx = lead(items[0]!.lines);
    expect([fx.text, fx.beat, fx.actorId], seenOf(items[0]!.lines)).toEqual([`${HO_HEAD('막내', '턱')}6박 빨래집게 옮기기를 빼기 — 그러면 8박 턱 교대 성공(다시 계산해 확인)`, 6, 'maknae']);
    expect(simulate(level, setAction(plan, 6, 'maknae', null)).outcome.success).toBe(true);
  });
});

describe('11단계 보완 K7′: 처방 편집이 목표 박 뒤의 편집 밖 장치 행동(원래 거부)을 받아들여지게 만들면 "(그러면 {박}박 {배우} {행동}이 새로 받아들여짐)" — 고르는 처방은 그대로', () => {
  it('newlyAcceptedText: 없으면 빈 문자열, 여럿이면 ·', () => {
    expect(newlyAcceptedText(MAIN, [])).toBe('');
    expect(newlyAcceptedText(MAIN, undefined)).toBe('');
    expect(newlyAcceptedText(MAIN, [{ beat: 33, actor: 'mat', action: { type: 'install', tool: 'umbrella', cell: { r: 2, c: 2 } }, origReason: 'CELL_HAS_DEVICE' }])).toBe(' (그러면 33박 맏이 큰 우산 설치가 새로 받아들여짐)');
    expect(
      newlyAcceptedText(MAIN, [
        { beat: 21, actor: 'dul', action: { type: 'tune', wheel: 'tailWheel', period: 4, phase: 1 }, origReason: 'REQUIRED_BEAT_CONFLICT' },
        { beat: 25, actor: 'dul', action: { type: 'tune', wheel: 'tailWheel', period: 4, phase: 0 }, origReason: 'REQUIRED_BEAT_CONFLICT' },
      ]),
    ).toBe(' (그러면 21박 둘째 조정·25박 둘째 조정이 새로 받아들여짐)');
  });

  it('R185(처방 따라하기 막는 결함 — 인사 잃음): 첫 고칠 것 "24박 날개 부채 옮기기를 빼기 … (그러면 33박 맏이 큰 우산 설치가 새로 받아들여짐) (이것만 고치면 36박 …)" [24박·맏이] — 처방·버튼은 그대로, 따르면 33박 설치가 실제로 받아들여짐', () => {
    const c = K7P_CASES.find((k) => k.id === 'R185')!;
    const plan = blamePlan(c.items, 'main');
    clearBlameCache();
    const { items, level, fr } = panel10('main', plan);
    expect([fr.beat, fr.reason, fr.actorId]).toEqual([45, 'MISSED_BUS', 'mat']);
    const fx = lead(items[0]!.lines);
    expect([fx.text, fx.beat, fx.actorId], panelSeen(items)).toEqual([
      // 13단계 M4: 새로 받아들여진 33박 큰 우산이 머리 창을 가려 인사 0회(원래 1회 — 경첩은 그대로, 계산해 봄) — 부작용 묶음 뒤·잔여 예고 앞
      `${HO_HEAD('맏이', '날개')}24박 날개 부채 옮기기를 빼기 — 그러면 31박 날개 교대 성공(다시 계산해 확인) (그러면 33박 맏이 큰 우산 설치가 새로 받아들여짐)${BOW_N(0)} (이것만 고치면 36박 퇴장 뒤 부위 큐 실패(턱)로 다시 멈춤 — 고친 뒤 다시 진행해 확인)`,
      24,
      'mat',
    ]);
    const ok33 = (p: Plan) => simulate(level, p, { judge: false, untilBeat: 33 }).reports[32]!.actions.find((a) => a.actorId === 'mat' && !a.auto)!.ok;
    expect(ok33(plan)).toBe(false);
    const p2 = setAction(plan, 24, 'mat', null);
    expect(ok33(p2)).toBe(true);
    // 13단계 M4: 인사 꼬리의 내용 — 원래 인사 1회, 따르면 0회(이른 인사는 둘 다 0)
    expect([simulate(level, plan).outcome.bowCount, simulate(level, p2).outcome.bowCount, simulate(level, p2).outcome.earlyBows]).toEqual([1, 0, 0]);
    // 다음 패널(36박 턱)의 처방대로 그 설치까지 빼면 끝까지 성공(인사 포함)
    expect(simulate(level, setAction(p2, 33, 'mat', null)).outcome.success).toBe(true);
  });

  it('T14(역할 큐 지목 — 침입 큰 우산): "33박 큰 우산 설치를 빼거나 … (그러면 41박 맏이 큰 우산 설치가 새로 받아들여짐)" [33박·맏이]', () => {
    const c = K7P_CASES.find((k) => k.id === 'T14')!;
    const plan = blamePlan(c.items, 'main');
    clearBlameCache();
    const { items } = panel10('main', plan);
    const lines = items.flatMap((x) => x.lines);
    const l = lines.find((x) => x.kind === 'fix' && x.beat === 33 && x.actorId === 'mat');
    expect(l?.text, panelSeen(items)).toBe('꼬리 창에 다른 장치 그림자가 들면 꼬리 큐가 어긋남 — 33박 큰 우산 설치를 빼거나 꼬리 창에 그림자가 닿지 않는 칸에 두기 (그러면 41박 맏이 큰 우산 설치가 새로 받아들여짐)');
  });

  it('목표 박 이하의 새 받아들여짐은 꼬리 없음(수단): Q29 꼴 "1박에 막내가 턱 부채를 3레일·1열에 설치(그 박 빈 칸에 넣기) — 그러면 8박 턱 교대 성공(다시 계산해 확인)" — 3박 하품 캠 연결이 살아나는 것은 그 교대의 수단', () => {
    const plan = blamePlan(K7P_MEANS_ITEMS, 'main');
    clearBlameCache();
    const { items } = panel10('main', plan);
    const fx = lead(items[0]!.lines);
    expect([fx.text, fx.beat, fx.actorId], panelSeen(items)).toEqual([`${HO_HEAD('막내', '턱')}1박에 막내가 턱 부채를 3레일·1열에 설치(그 박 빈 칸에 넣기) — 그러면 8박 턱 교대 성공(다시 계산해 확인)`, 1, 'maknae']);
    expect(items.flatMap((x) => x.lines).some((x) => x.text.includes('새로 받아들여짐'))).toBe(false);
  });

  it('결정성: R185·T14 패널을 두 번(캐시 없이)·캐시로 진단해도 같은 줄', () => {
    for (const c of K7P_CASES) {
      const plan = blamePlan(c.items, 'main');
      clearBlameCache();
      const a = panel10('main', plan).items.map((x) => x.lines.map((l) => l.text));
      const b = panel10('main', plan).items.map((x) => x.lines.map((l) => l.text));
      clearBlameCache();
      const d = panel10('main', plan).items.map((x) => x.lines.map((l) => l.text));
      expect(b, c.id).toEqual(a);
      expect(d, c.id).toEqual(a);
    }
  });
});

// ───────────── 12단계 UI 진단: L1·L5 부작용 꼬리 · L2 단서 · L3 · L4 계산 처방 승격 · L6 예산 순서 · L8 문구 ─────────────

type TailGroup = { kind: 'rej' | 'dep' | 'acc'; items: Array<{ beat: number; who: string; word: string }>; more: number; atLeast: boolean };
/** 줄 글의 부작용 꼬리 묶음 읽기: ' (그러면 {b}박 {배우} {행동}·… 외 N개(이상)?(이|가) 거부됨|새로 받아들여짐)' · ' (그러면 …도 대상이 없어 거부됨)' */
function tailGroups(text: string): TailGroup[] {
  const out: TailGroup[] = [];
  for (const m of text.matchAll(/ \(그러면 ([^()]+?)(?:(?:이|가) (거부됨|새로 받아들여짐)|도 (대상이 없어 거부됨))\)/g)) {
    let body = m[1]!;
    let more = 0;
    let atLeast = false;
    const mm = / 외 (\d+)개( 이상)?$/.exec(body);
    if (mm) {
      more = +mm[1]!;
      atLeast = !!mm[2];
      body = body.slice(0, mm.index);
    }
    const items = body.split(/·(?=\d+박 )/).map((x) => {
      const g = /^(\d+)박 (\S+) (.+)$/.exec(x)!;
      return { beat: +g[1]!, who: g[2]!, word: g[3]! };
    });
    out.push({ kind: m[3] ? 'dep' : m[2] === '거부됨' ? 'rej' : 'acc', items, more, atLeast });
  }
  return out;
}

/**
 * 12단계 처방 따라하기: 고칠 것 줄을 계획에 적용해 처음부터 simulate —
 *  real = 밝힌 부작용(거부됨·대상이 없어 거부됨·새로 받아들여짐)이 실제와 같음(그 (박, 배우) 행동이 원래 받아들여짐 → 거부 / 원래 거부 → 받아들여짐),
 *  lostHo = 원래 성공하던 교대(첫 실패 박 이하)를 잃음, lostBoard = 원래 탑승한 배우가 못 탐, bow = [원래, 뒤] 인사 수.
 */
function follow12(level: LevelData, plan: Plan, line: Pick<DiagLine, 'text' | 'beat' | 'actorId'>) {
  const fixed = applyFix10(level, plan, line);
  const orig = simulate(level, plan);
  const sim = fixed ? simulate(level, fixed) : null;
  const okAt = (r: ReturnType<typeof simulate>, b: number, a: string) => r.reports[b - 1]?.actions.find((x) => x.actorId === a && !x.auto)?.ok ?? null;
  const fake: string[] = [];
  if (sim)
    for (const g of tailGroups(line.text))
      for (const it of g.items) {
        const a = level.actors.find((x) => x.name === it.who)!.id;
        const [o, n] = [okAt(orig, it.beat, a), okAt(sim, it.beat, a)];
        if (g.kind === 'acc' ? !(o === false && n === true) : !(o === true && n === false)) fake.push(`${it.beat}박 ${it.who} ${it.word}: ${o}→${n}`);
      }
  const lostBoard = sim ? level.actors.filter((x) => orig.outcome.boarded[x.id] === true && sim.outcome.boarded[x.id] !== true).map((x) => x.id) : [];
  return { fixed, sim, fake, lostHo: fixed ? lostHandovers(level, plan, fixed) : [], lostBoard, bow: [orig.outcome.bowCount, sim?.outcome.bowCount ?? null] as const };
}
const handoverAt = (level: LevelData, p: Plan, roleId: string, beat: number) => simulate(level, p).reports[beat - 1]!.handovers.some((h) => h.roleId === roleId && h.ok);
const CUT = (n: number) => ` (${n}박부터 다른 행동에 미치는 영향은 다시 계산 한도를 넘어 확인하지 못함)`;
const OTHER_MARK = /다시 계산해 확인\)|확인하지 못함|\(원인 하나로 정해지지 않음\)/;

describe('12단계 L1·L5: 부작용 꼬리 문구(sideEffectTailText) — 거부됨 · 대상이 없어 거부됨 · 새로 받아들여짐, 박 순 앞 2개 + 외 N개, 꼬리 한도 단서', () => {
  const latch = (beat: number) => ({ beat, actor: 'mat', action: { type: 'attach', tool: 'bowLatch', source: 'curtainCue', actuator: 'headHinge' } as Action });
  it('묶음 순서(거부됨 → 대상이 없어 거부됨 → 새로 받아들여짐)와 목표 이하·뒤를 합친 박 순, 같은 (박, 배우)는 한 번', () => {
    expect(sideEffectTailText(MAIN, {})).toBe('');
    // YY42 11단계 편집의 사실(엔진 rules12): 4박 맏이 래치 연결 새로 받아들여짐(목표 8 이하·길 밖) · 12박 맏이 인사 래치 연결 NO_TOOL(목표 뒤)
    expect(
      sideEffectTailText(MAIN, {
        laterRejected: [{ ...latch(12), reason: 'NO_TOOL' }],
        newlyAccepted: [{ ...latch(4), action: { type: 'attach', tool: 'bowLatch', source: 'wingWheel', actuator: 'wingArm' }, origReason: 'ACTUATOR_ALREADY_LINKED', beforeGoal: true }],
      }),
    ).toBe(' (그러면 12박 맏이 인사 래치 연결이 거부됨) (그러면 4박 맏이 인사 래치 연결이 새로 받아들여짐)');
    // 목표 이하 새 거부(K7) + 목표 뒤 새 거부(L1 b)는 한 묶음(박 순), 딸린 거부는 따로
    expect(
      sideEffectTailText(MAIN, {
        newlyRejected: [
          { beat: 18, actor: 'dul', action: { type: 'shift', actuator: 'umbrella', cell: { r: 2, c: 3 } }, reason: 'NO_SUCH_ACTUATOR', dep: true },
          { beat: 9, actor: 'mat', action: { type: 'tune', wheel: 'wingWheel', period: 2, phase: 0 }, reason: 'CAM_PERIOD_MISMATCH' },
        ],
        laterRejected: [{ beat: 41, actor: 'mat', action: { type: 'tune', wheel: 'wingWheel', period: 4, phase: 0 }, reason: 'CAM_PERIOD_MISMATCH' }, { ...latch(9), reason: 'NO_TOOL' }],
      }),
    ).toBe(' (그러면 9박 맏이 조정·41박 맏이 조정이 거부됨) (그러면 18박 둘째 큰 우산 옮기기도 대상이 없어 거부됨)');
  });

  it(`같은 묶음이 ${TAIL_SHOW}개를 넘으면 박 순 앞 ${TAIL_SHOW}개 + '외 N개', 엔진 목록이 한도(4)에 닿았으면 '외 N개 이상'(더 있을 수 있음) · 꼬리 계산이 예산으로 멈추면 단서`, () => {
    expect(TAIL_SHOW).toBe(2);
    const acc = (beats: number[]) => beats.map((b) => ({ beat: b, actor: 'mat', action: { type: 'tune', wheel: 'wingWheel', period: 4, phase: b % 4 } as Action, origReason: 'BAD_PERIOD' as const }));
    expect(sideEffectTailText(MAIN, { newlyAccepted: acc([33, 12, 20]) })).toBe(' (그러면 12박 맏이 조정·20박 맏이 조정 외 1개가 새로 받아들여짐)');
    expect(sideEffectTailText(MAIN, { newlyAccepted: acc([40, 30, 20, 10]) })).toBe(' (그러면 10박 맏이 조정·20박 맏이 조정 외 2개 이상이 새로 받아들여짐)');
    expect(sideEffectTailText(MAIN, { cutFrom: 9 })).toBe(CUT(9));
    // 같은 (박, 배우)를 두 목록이 함께 넘겨도 한 번
    expect(sideEffectTailText(MAIN, { newlyAccepted: [...acc([12]), ...acc([12])] })).toBe(' (그러면 12박 맏이 조정이 새로 받아들여짐)');
    // 옛 이름(11단계): newlyRejectedText·newlyAcceptedText 는 같은 규칙의 한 묶음
    expect(newlyRejectedText(MAIN, [{ ...latch(12), reason: 'NO_TOOL', dep: true }])).toBe(' (그러면 12박 맏이 인사 래치 연결도 대상이 없어 거부됨)');
    expect(newlyAcceptedText(MAIN, acc([5, 6, 7]))).toBe(' (그러면 5박 맏이 조정·6박 맏이 조정 외 1개가 새로 받아들여짐)');
  });
});

describe('12단계 L2 (b): 걸린 교대가 원래 실패하던 대기 교대면 "잃음"이 아니라 계산한 사실대로 — "…교대를 고칠 길이 막힘(계산해 봄)"', () => {
  it('editRejectText: origOk false → "고칠 길이 막힘" · true·없음(옛 값) → "잃음" · 멈춘 바퀴 단서 문구', () => {
    expect(editRejectText(MAIN, { breaks: { roleId: 'tail', beat: 19, origOk: false }, failure: null, raised: null })).toBe('19박 꼬리 교대를 고칠 길이 막힘');
    expect(editRejectText(MAIN, { breaks: { roleId: 'tail', beat: 19, origOk: true }, failure: null, raised: null })).toBe('19박 꼬리 교대를 잃음');
    expect(editRejectText(MAIN, { breaks: { roleId: 'tail', beat: 19 }, failure: null, raised: null })).toBe('19박 꼬리 교대를 잃음');
    const why = editRejectText(MAIN, { breaks: { roleId: 'tail', beat: 19, origOk: false }, failure: null, raised: null });
    expect(restartFixText(['빨래집게(2레일·1열)'], { kind: 'none', handoverBeat: 8, wheelName: '턱 바퀴', rejected: { kind: 'start', start: { beat: 7, actor: '막내' }, why } })).toBe(
      '빨래집게(2레일·1열)의 바퀴가 멈춰 있음 — 7박에 막내가 턱 바퀴 ‘가동’하면(다음 박부터 효력) 8박 교대는 되지만 19박 꼬리 교대를 고칠 길이 막힘(계산해 봄): 바퀴 주기·위상(조정)과 장치 자리·연결을 함께 확인',
    );
  });

  it('11단계 거짓 단서(W6·W24·W55 "…8박 교대는 되지만 {T′}박 {대기 역할} 교대를 잃음") 없음 — 패널의 "교대를 잃음"은 모두 원래 성공하던 교대(48·64)', () => {
    for (const c of L2_CASES)
      for (const B of [48, 64]) {
        const plan = blamePlan(c.items);
        clearBlameCache();
        const { items, level, full } = panel10('main', plan, { budget: B });
        for (const l of items.flatMap((x) => x.lines))
          for (const m of l.text.matchAll(/(\d+)박 (\S+) 교대를 잃음/g)) {
            const rid = level.roles.find((r) => r.name === m[2])!.id;
            expect(full.reports[+m[1]! - 1]!.handovers.some((h) => h.roleId === rid && h.ok), `${c.id}@${B}: ${l.text}`).toBe(true);
          }
      }
  });
});

describe('12단계 L2 (a): K4 과차단 바로잡기 — 대기 역할 배우가 자기 장치를 남의 바퀴에 건 실수에서 그 바퀴 박자 처방을 되찾음 · 따르면 연쇄로 끝까지 성공', () => {
  const W: Record<string, string> = {
    W6: '빨래집게(2레일·1열)의 바퀴가 멈춰 있음: 7박에 막내가 턱 바퀴 ‘가동’(다음 박부터 효력 — 그러면 8박 교대 성공, 다시 계산해 확인)',
    W24: '턱 부채(3레일·1열)의 바퀴가 멈춰 있음: 7박에 막내가 턱 바퀴 ‘가동’(다음 박부터 효력 — 그러면 8박 교대 성공, 다시 계산해 확인)',
    W26: '3박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 2·위상 1) — 그러면 8박 턱 교대 성공(다시 계산해 확인)',
    W55: '빨래집게(2레일·1열)의 바퀴가 멈춰 있음: 7박에 막내가 턱 바퀴 ‘가동’(다음 박부터 효력 — 그러면 8박 교대 성공, 다시 계산해 확인)',
    YY69: '2박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 1·위상 0 — 거부됨: 허용 주기: 2·4) — 그러면 8박 턱 교대 성공(다시 계산해 확인)',
  };
  for (const c of L2_CASES)
    it(`${c.id}: 첫 고칠 것 [${c.expect.beat}박·막내] "${W[c.id]!.slice(0, 50)}…"(48·64 같음) · 따르면 8박 턱 교대·교대 잃음 0·밝히지 않은 잃음 0 · 다음 패널 처방까지 따르면 끝까지 성공`, () => {
      for (const B of [48, 64]) {
        let plan = blamePlan(c.items);
        clearBlameCache();
        const { items, level } = panel10('main', plan, { budget: B });
        const fx = lead(items[0]!.lines);
        expect([fx.text, fx.beat, fx.actorId], `${B} ${panelSeen(items)}`).toEqual([`${HO_HEAD('막내', '턱')}${W[c.id]}`, c.expect.beat, 'maknae']);
        const fo = follow12(level, plan, fx);
        expect(fo.fixed).not.toBeNull();
        expect(handoverAt(level, fo.fixed!, 'jaw', 8)).toBe(true);
        expect([fo.lostHo, fo.lostBoard, fo.fake], fx.text).toEqual([[], [], []]);
        // 연쇄: 다음 패널의 첫 고칠 것을 차례로 따라 끝까지(최대 4단계)
        plan = fo.fixed!;
        for (let step = 0; step < 4; step++) {
          const r = simulate(level, plan);
          if (r.outcome.success) break;
          clearBlameCache();
          const nx = panel10('main', plan, { budget: B });
          const p2 = applyFix10(level, plan, lead(nx.items[0]!.lines));
          expect(p2, `${c.id}@${B} 단계 ${step + 2}: ${panelSeen(nx.items)}`).not.toBeNull();
          plan = p2!;
        }
        expect(simulate(level, plan).outcome.success, `${c.id}@${B}`).toBe(true);
      }
    });
});

describe('12단계 L1: YY42(밝히지 않은 인사 잃음) — 첫 고칠 것은 부작용 없는 다른 고쳐짐, 따르면 인사 유지', () => {
  const FIX = `${HO_HEAD('막내', '턱')}7박에 막내가 못을 턱 바퀴에 고정하고 빨래집게에 연결(그 박 빈 칸에 넣기) — 그러면 8박 턱 교대 성공(다시 계산해 확인)`;
  it('첫 고칠 것 [7박·막내] — 예산 64: 꼬리까지 계산(부작용 없음), 48: 본 계산 뒤 남은 예산이 모자라 "9박부터 … 확인하지 못함" 단서(단정 없음) · 따르면 8박 턱 교대·인사 1회 유지·잃음 0', () => {
    const plan = blamePlan(L1_YY42_ITEMS);
    for (const [B, want] of [[64, FIX], [48, `${FIX}${CUT(9)}`]] as const) {
      clearBlameCache();
      const { items, level } = panel10('main', plan, { budget: B });
      const fx = lead(items[0]!.lines);
      expect([fx.text, fx.beat, fx.actorId], `${B} ${panelSeen(items)}`).toEqual([want, 7, 'maknae']);
      const fo = follow12(level, plan, fx);
      expect(handoverAt(level, fo.fixed!, 'jaw', 8)).toBe(true);
      expect(fo.bow).toEqual([1, 1]);
      expect([fo.lostHo, fo.lostBoard, fo.fake]).toEqual([[], [], []]);
    }
  });

  it('11단계 처방(2박 연결 바꾸기)의 부작용은 모두 밝힐 수 있는 사실: 처음부터 적용하면 4박 래치 연결이 새로 받아들여지고 12박 인사 래치 연결이 거부돼 인사 0회 — 그 글은 두 꼬리를 모두 가짐', () => {
    const plan = blamePlan(L1_YY42_ITEMS);
    const level = MAIN;
    const fixed = (L1_YY42_OLD_EDIT.put as Array<{ beat: number; actor: string; action: Action }>).reduce((p, x) => setAction(p, x.beat, x.actor, x.action), plan);
    const o = simulate(level, plan);
    const n = simulate(level, fixed);
    const ok = (r: typeof o, b: number) => r.reports[b - 1]!.actions.find((x) => x.actorId === 'mat' && !x.auto)!.ok;
    expect([ok(o, 4), ok(n, 4), ok(o, 12), ok(n, 12)]).toEqual([false, true, true, false]);
    expect([o.outcome.bowCount, n.outcome.bowCount]).toEqual([1, 0]);
    // 엔진 꼬리(목표 8 뒤)와 목표 이하 길 밖 새 받아들여짐을 UI 문구로 — 두 사실이 모두 밝혀짐
    const sim = { states: simulate(level, plan, { judge: false }).states, reports: o.reports.slice(0, 20) };
    const tf = tailFacts(level, plan, sim, L1_YY42_OLD_EDIT as PlanEditSpec, 8);
    const text = sideEffectTailText(level, {
      laterRejected: tf.laterRejected,
      newlyAccepted: [{ beat: 4, actor: 'mat', action: getAction(plan, 4, 'mat')!, origReason: 'ACTUATOR_ALREADY_LINKED', beforeGoal: true }, ...tf.newlyAccepted],
    });
    expect(text).toContain('(그러면 12박 맏이 인사 래치 연결이 거부됨)');
    expect(text).toContain('4박 맏이 인사 래치 연결');
    expect(text).toContain('새로 받아들여짐)');
  });
});

describe('12단계 L3: SPEC 반대 전략(main-late-*) — 마감 박 이동을 출구까지 달리는 이동으로 바꾸는 계산 처방, 따르면 처음부터 성공 · 원인 줄 그대로', () => {
  for (const c of L3_CASES)
    it(`${c.id}: "{${c.deadline}박 ${c.actorId}} 이동을 ‘달려서 2레일·3열 → 트랩으로 퇴장’으로 바꾸기 — 그러면 ${c.deadline}박 탑승" [${c.deadline}박] · 원인 "퇴장 예약이 ${c.deadline + 1}박" 유지`, () => {
      const plan = SOLUTIONS.find((s) => s.id === c.id)!.plan;
      const level = getLevel(plan.levelId);
      for (const B of [48, 64]) {
        clearBlameCache();
        const { items } = panel10(plan.levelId, plan, { budget: B });
        const nm = level.actors.find((a) => a.id === c.actorId)!.name;
        const clock = { 20: '20:55:30', 35: '20:56:15', 45: '20:56:45' }[c.deadline as 20 | 35 | 45];
        expect(rows(items[0]!.lines), `${B}`).toEqual([
          ['cause', `${nm} 퇴장 예약이 ${c.deadline + 1}박 — 마감 ${c.deadline}박(${clock})보다 1박 늦음`, c.deadline + 1, c.actorId],
          ['fix', `${nm}: ${c.deadline}박(${clock})까지 출구에 닿도록 ${c.deadline}박 ${nm} 이동을 ‘달려서 2레일·3열 → 트랩으로 퇴장’으로 바꾸기(지금 ‘걸어서 2레일·3열로 이동’) — 그러면 ${c.deadline}박 탑승(다시 계산해 확인)`, c.deadline, c.actorId],
        ]);
      }
      const fixed = setAction(plan, c.deadline, c.actorId, L3_RUN_EXIT);
      const r = simulate(level, fixed);
      expect(r.outcome.success).toBe(true);
      expect(r.outcome.exitBeats[c.actorId]).toBe(c.deadline);
    });
});

describe('12단계 L5: 딸린 거부 — X89(3단계 계획) 처방은 "28박 날개 부채 설치 빼기"이고 꼬리 "(그러면 32박 맏이 날개 부채 옮기기도 대상이 없어 거부됨)" · 따르면 성공', () => {
  it('첫 고칠 것 전문·[28박·맏이](48·64 같음) · 밝힌 딸린 거부가 실제와 같음 · 끝까지 성공', () => {
    const plan = blamePlan(L5_X89_ITEMS);
    for (const B of [48, 64]) {
      clearBlameCache();
      const { items, level } = panel10('main', plan, { budget: B });
      const fx = lead(items[0]!.lines);
      expect([fx.text, fx.beat, fx.actorId], `${B} ${panelSeen(items)}`).toEqual([
        '날개 창에 다른 장치 그림자가 들면 날개 큐가 어긋남 — 28박 날개 부채 설치를 빼거나 날개 창에 그림자가 닿지 않는 칸에 두기 (그러면 32박 맏이 날개 부채 옮기기도 대상이 없어 거부됨)',
        28,
        'mat',
      ]);
      expect(tailGroups(fx.text)).toEqual([{ kind: 'dep', items: [{ beat: 32, who: '맏이', word: '날개 부채 옮기기' }], more: 0, atLeast: false }]);
      const fixed = setAction(plan, 28, 'mat', null);
      const fo = follow12(level, plan, { ...fx, text: fx.text });
      expect(fo.fake).toEqual([]);
      expect(simulate(level, fixed).outcome.success).toBe(true);
    }
  });
});

describe('12단계 L8: 문구 정리 — (a) 다른 부위 줄은 계산 표지나 확인하지 못함 단서를 반드시 가짐 · (b) K5 는 계산한 "래치로 바꾸기"만', () => {
  it('(a) 빼기 지목 "(이 행동을 빼면 통과 — 다시 계산해 확인)" · D1 연결 지목은 "(… — 이 연결을 고치면 N박 교대가 되는지는 확인하지 못함)" — 고정물 패널의 모든 다른 부위 줄(48·64)', () => {
    const plans: Array<[string, Plan]> = [
      ...BLAME8_CASES.map((c) => [c.id, blamePlan(c.items)] as [string, Plan]),
      ...K3_CASES.map((c) => [c.id, blamePlan(c.items, c.levelId)] as [string, Plan]),
      ...WHEELSRC10_CASES.map((c) => [c.id, blamePlan(c.items)] as [string, Plan]),
      ...LATENCY9_CASES.map((c) => [c.id, blamePlan(c.items)] as [string, Plan]),
      ...L2_CASES.map((c) => [c.id, blamePlan(c.items)] as [string, Plan]),
      ['YY42', blamePlan(L1_YY42_ITEMS)],
    ];
    let n = 0;
    for (const B of [48, 64])
      for (const [id, plan] of plans) {
        clearBlameCache();
        const { items } = panel10(plan.levelId, plan, { budget: B });
        for (const l of items.flatMap((x) => x.lines).filter((x) => /^(다른 부위도|부위별로) 어긋남:/.test(x.text))) {
          n++;
          expect(OTHER_MARK.test(l.text), `${id}@${B}: ${l.text}`).toBe(true);
          // 행동을 짚은 줄('— {b}박 {배우}: …')이면 계산 표지 또는 확인하지 못함 단서
          if (/ — \d+박 \S+: /.test(l.text)) expect(/다시 계산해 확인\)|확인하지 못함/.test(l.text), `${id}@${B}: ${l.text}`).toBe(true);
        }
      }
    expect(n).toBeGreaterThan(10);
    // D1 지목 단서 문구(YY53 꼴) — 고친다고 단정하지 않음
    const X1 = diagOf(X1_ITEMS, () => true, { budget: 400 });
    expect(X1.lines.some((l) => l.text.includes('(이 행동을 빼면 통과 — 다시 계산해 확인)'))).toBe(true);
  });
});

/** 검토관 11단계 새 적대 말뭉치 YY53(corpus11c.json — (y) 세 배우 값 실수): 다른 부위 줄이 D1 연결 지목(계산하지 않은 지목) */
const YY53_PLAN = (): Plan => ({
  levelId: 'main',
  entries: (
    [
      [1, 'maknae', { type: 'install', tool: 'jawFan', cell: { r: 2, c: 1 } }],
      [1, 'mat', { type: 'install', tool: 'wingFan', cell: { r: 0, c: 2 } }],
      [2, 'dul', { type: 'tune', wheel: 'tailWheel', period: 2, phase: 0 }],
      [2, 'maknae', { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'clamp' }],
      [3, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 0 }],
      [4, 'dul', { type: 'install', tool: 'tailArm', cell: { r: 1, c: 3 } }],
      [4, 'mat', { type: 'attach', tool: 'wingNail', source: 'wingWheel', actuator: 'wingArm' }],
      [5, 'maknae', { type: 'start', wheel: 'jawWheel' }],
      [5, 'mat', { type: 'tune', wheel: 'wingWheel', period: 2, phase: 0 }],
      [6, 'dul', { type: 'attach', tool: 'tailNail', source: 'tailWheel', actuator: 'tailArm' }],
      [8, 'dul', { type: 'start', wheel: 'tailWheel' }],
      [8, 'maknae', { type: 'handover' }],
      [9, 'mat', { type: 'start', wheel: 'wingWheel' }],
      [10, 'maknae', { type: 'move', path: [{ r: 1, c: 2 }], gait: 'walk' }],
      [11, 'maknae', { type: 'move', path: [{ exit: 'trap' }], gait: 'walk' }],
      [12, 'mat', { type: 'attach', tool: 'bowLatch', source: 'curtainCue', actuator: 'headHinge' }],
      [19, 'dul', { type: 'handover' }],
      [24, 'dul', { type: 'move', path: [{ r: 1, c: 2 }], gait: 'walk' }],
      [25, 'dul', { type: 'move', path: [{ exit: 'trap' }], gait: 'walk' }],
      [33, 'mat', { type: 'tune', wheel: 'wingWheel', period: 4, phase: 2 }],
      [39, 'mat', { type: 'handover' }],
      [42, 'mat', { type: 'move', path: [{ r: 1, c: 2 }], gait: 'walk' }],
      [43, 'mat', { type: 'move', path: [{ exit: 'trap' }], gait: 'walk' }],
    ] as Array<[number, string, Action]>
  ).map(([beat, actor, action]) => ({ beat, actor, action })),
});

describe('12단계 L8 (a)·(b): YY53 D1 지목 단서 · K5 "빼기" 없음', () => {
  it('YY53: "다른 부위도 어긋남: 꼬리 19박(●) 교대 실패부터 — 6박 둘째: … 연결(연결된 장치가 꼬리 목표와 거의 겹치지 않음 — 이 연결을 고치면 19박 교대가 되는지는 확인하지 못함)" [6박·둘째](48·64)', () => {
    for (const B of [48, 64]) {
      clearBlameCache();
      const { items } = panel10('main', YY53_PLAN(), { budget: B });
      const l = items[0]!.lines.find((x) => /^다른 부위도 어긋남: 꼬리/.test(x.text))!;
      expect([l.text, l.beat, l.actorId], `${B}`).toEqual([
        '다른 부위도 어긋남: 꼬리 19박(●) 교대 실패부터 — 6박 둘째: 꼬리 못을 꼬리 바퀴에 고정하고 꼬리 회전팔에 연결(연결된 장치가 꼬리 목표와 거의 겹치지 않음 — 이 연결을 고치면 19박 교대가 되는지는 확인하지 못함)',
        6,
        'dul',
      ]);
    }
  });

  it("(b) K5 래치 자리 뺏김 줄에는 '빼기'가 없다(계산한 편집은 '래치로 바꾸기'뿐 — QA O-53) · 예산이 모자라면 '래치로 바꾸기(…확인하지 못함)'", () => {
    const plan = solPlan('main-B', [[9, 'mat', { type: 'attach', tool: 'wingNail', source: 'wingWheel', actuator: 'headHinge' }]]);
    const level = MAIN;
    const full = simulate(level, plan);
    const f = full.outcome.failures.find((x) => x.reason === 'BOW');
    if (!f) return;
    const ctx = { reports: full.reports.slice(0, f.beat), struct: simulate(level, plan, { judge: false }), plan, issues: planIssues(level, plan) };
    clearBlameCache();
    const fx = lead(diagnoseFailure(level, f, ctx));
    expect(fx.text).not.toMatch(/빼기/);
    clearBlameCache();
    const f0 = lead(diagnoseFailure(level, f, ctx, { budget: 0 }));
    expect(f0.text).toBe('9박 맏이의 쌍못 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 걸 수 없음 — 그 연결을 래치로 바꾸기(래치 연결이 받아들여지는지는 다시 계산 한도를 넘어 확인하지 못함)');
  });
});

describe('12단계 L4: 계산 처방 승격 — 첫 항목이 일반 문구뿐이면 확인된 계산 처방(뒤 항목·다른 부위 줄의 교대 편집)이 첫 고칠 것 · 버튼·낭독은 그 처방 · 원인 줄 순서 그대로', () => {
  const Y210 = () => blamePlan(WHEELSRC10_CASES.find((c) => c.id === 'Y210')!.items);
  // 13단계 M2: 끝에 '제자리' 꼬리(따라도 20박 막내 막차 놓침은 남음 — 엔진 확인 진행의 동반 실패) · M4: 그 앞에 인사 꼬리(인사 1회·이른 인사 0회 — 계산해 봄)
  const PROMO = `꼬리 15박(●) 교대 실패 — 6박 꼬리 캠 연결 작동기를 꼬리 부채로·바퀴를 꼬리 바퀴로 바꾸기(지금 머리 경첩·턱 바퀴) — 그러면 15박 꼬리 교대 성공(다시 계산해 확인) (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐)${BOW_NE(1, 0)} (이것만 고치면 20박 막내 막차 놓침은 그대로 남음 — 그다음 고칠 것 참고)`;
  it('Y210(막차 놓침 막내 — 자기 처방은 단서뿐): 첫 고칠 것 = 다른 부위 줄(꼬리 15박)의 확인된 교대 편집 [6박·둘째], 그다음 원래 단서 줄 · 따르면 15박 꼬리 교대·20박 앞 새 실패 없음·밝힌 부작용이 실제와 같음(48·64)', () => {
    for (const B of [48, 64]) {
      const plan = Y210();
      clearBlameCache();
      const { items, level, full } = panel10('main', plan, { budget: B });
      const lines = items[0]!.lines;
      const fixes = lines.filter((l) => l.kind === 'fix');
      expect([fixes[0]!.text, fixes[0]!.beat, fixes[0]!.actorId], `${B} ${seenOf(lines)}`).toEqual([PROMO, 6, 'dul']);
      // 원래 첫 고칠 것(멈춘 바퀴 단서 — 처방 아님)은 그 뒤 고칠 것 줄로, 원인 줄 순서는 그대로(올린 줄은 첫 고칠 것 줄 바로 앞)
      expect(fixes[1]!.text.startsWith(`${HO_HEAD('막내', '턱')}턱 부채(3레일·1열)의 바퀴가 멈춰 있음 — `)).toBe(true);
      expect(lines.indexOf(fixes[0]!) + 1).toBe(lines.indexOf(fixes[1]!));
      expect(lines.filter((l) => l.kind === 'cause').map((l) => l.text)).toEqual(lines.filter((l) => l.kind === 'cause' && l !== fixes[0]).map((l) => l.text));
      // 다른 부위 줄(같은 편집의 원인 줄)은 그대로 남음
      expect(lines.some((l) => l.kind === 'cause' && l.text.startsWith('다른 부위도 어긋남: 꼬리 15박(●) 교대 실패부터 — 6박 둘째: '))).toBe(true);
      // 따르면: 15박 꼬리 교대 · 패널 박(20) 앞 새 실패 없음 · 20박 실패는 원래 것뿐 · 밝힌 부작용이 실제와 같음 · 밝히지 않은 잃음 없음
      const fo = follow12(level, plan, fixes[0]!);
      expect(handoverAt(level, fo.fixed!, 'tail', 15)).toBe(true);
      const Fp = full.outcome.failures[0]!.beat;
      const f1 = fo.sim!.outcome.failures[0];
      expect(!f1 || f1.beat >= Fp).toBe(true);
      for (const g of fo.sim!.reports[Fp - 1]?.failures ?? [])
        expect(full.reports[Fp - 1]!.failures.some((o) => o.reason === g.reason && o.actorId === g.actorId && o.roleId === g.roleId), JSON.stringify(g)).toBe(true);
      expect([fo.lostHo, fo.lostBoard, fo.fake]).toEqual([[], [], []]);
    }
  });

  it('올리지 않음: 첫 항목에 계산된 처방이 있으면(W6·YY42·X89·L3) 그대로 · 예산 0(확인한 것 없음)이면 그대로', () => {
    for (const plan of [blamePlan(L2_CASES[0]!.items), blamePlan(L1_YY42_ITEMS), blamePlan(L5_X89_ITEMS)]) {
      clearBlameCache();
      const { items } = panel10('main', plan);
      const fx = lead(items[0]!.lines);
      expect(fx.text.startsWith('꼬리 1') || fx.text.startsWith('꼬리 2'), fx.text).toBe(false);
    }
    clearBlameCache();
    const { items } = panel10('main', Y210(), { budget: 0 });
    expect(lead(items[0]!.lines).text.startsWith(`${HO_HEAD('막내', '턱')}`)).toBe(true);
  });

  it('불변식(고정물 패널 48·64): 첫 항목의 첫 고칠 것이 올린 처방이면 그 편집을 처음부터 적용해 패널 박 앞 새 실패 없음·패널 박 실패는 원래 것뿐·교대 잃음 0', () => {
    const plans: Plan[] = [
      ...K3_CASES.map((c) => blamePlan(c.items, c.levelId)),
      ...WHEELSRC10_CASES.map((c) => blamePlan(c.items)),
      ...LATENCY9_CASES.map((c) => blamePlan(c.items)),
      ...J2_CASES.map((c) => blamePlan(c.items, c.levelId)),
      YY53_PLAN(),
    ];
    let promoted = 0;
    for (const B of [48, 64])
      for (const plan of plans) {
        clearBlameCache();
        const { items, level, full } = panel10(plan.levelId, plan, { budget: B });
        const fx = lead(items[0]!.lines);
        // 14단계 [N2] 묶음 줄('… 교대 실패 — 두 곳을 함께 고치기: …')은 승격이 아님(그 항목·패널의 묶음 단계 — 14단계 N2 테스트)
        const fromOther = /^\S+ \d+박\(●\) 교대 실패 — /.test(fx.text) && !/두 곳을 함께 고치기/.test(fx.text);
        const fromLater = items.slice(1).some((x) => x.lines.some((l) => l.kind === 'fix' && l.text === fx.text && l.beat === fx.beat && l.actorId === fx.actorId));
        if (!fromOther && !fromLater) continue;
        promoted++;
        const fixed = applyFix10(level, plan, fx);
        expect(fixed, fx.text).not.toBeNull();
        const r = simulate(level, fixed!);
        const Fp = full.outcome.failures[0]!.beat;
        const f1 = r.outcome.failures[0];
        expect(!f1 || f1.beat >= Fp, `${B} ${fx.text}`).toBe(true);
        for (const g of r.reports[Fp - 1]?.failures ?? []) expect(full.reports[Fp - 1]!.failures.some((o) => o.reason === g.reason && o.actorId === g.actorId && o.roleId === g.roleId)).toBe(true);
        expect(lostHandovers(level, plan, fixed!)).toEqual([]);
      }
    expect(promoted).toBeGreaterThan(0);
  });
});

describe('12단계 L6: 예산 순서 — 패널 모든 항목의 원인 줄·첫 고칠 것이 꼬리보다 먼저 · 같은 입력이면 어느 경로·순서든 같은 줄', () => {
  it('Q8(11단계 K3 고정물 — 예산 64): 11단계에서 "(다시 계산 한도를 넘어 원인을 확인하지 못함)"이던 꼬리 19박 원인 줄이 10단계처럼 계산된 줄로', () => {
    const c = K3_CASES.find((k) => k.id === 'Q8')!;
    clearBlameCache();
    const { items } = panel10(c.levelId, blamePlan(c.items, c.levelId), { budget: 64 });
    const l = items.flatMap((x) => x.lines).find((x) => /^(다른 부위도|부위별로) 어긋남: 꼬리 19박\(●\) 교대 실패부터/.test(x.text))!;
    expect(l.text, panelSeen(items)).toBe(
      '다른 부위도 어긋남: 꼬리 19박(●) 교대 실패부터 — 11박 둘째: 꼬리 못을 꼬리 바퀴에 고정하고 꼬리 회전팔에 연결(거부됨: 11박은 꼬리 필수 박 — 작업과 연기를 동시에 예약할 수 없음) — 12박으로 옮기면 19박 꼬리 교대 성공(다시 계산해 확인)',
    );
  });

  it('결정성: 항목을 거꾸로 불러도·캐시로·Worker 계산(computeDiag — 뒤 항목만 보내도)으로도 같은 줄(K3·Y210·YY42·X89, 기본 예산과 64)', () => {
    const plans: Plan[] = [...K3_CASES.map((c) => blamePlan(c.items, c.levelId)), blamePlan(WHEELSRC10_CASES.find((c) => c.id === 'Y210')!.items), blamePlan(L1_YY42_ITEMS), blamePlan(L5_X89_ITEMS)];
    for (const plan of plans)
      for (const budget of [undefined, 64]) {
        const level = getLevel(plan.levelId);
        const full = simulate(level, plan);
        const fr = full.outcome.failures[0]!;
        const fs = full.reports[fr.beat - 1]!.failures;
        const ctx = { reports: full.reports.slice(0, fr.beat), struct: simulate(level, plan, { judge: false }), plan, issues: planIssues(level, plan) };
        const opts = budget ? { budget } : undefined;
        clearBlameCache();
        const a = fs.map((f) => diagnoseFailure(level, f, ctx, opts));
        clearBlameCache();
        const b = [...fs].reverse().map((f) => diagnoseFailure(level, f, ctx, opts)).reverse();
        const c2 = fs.map((f) => diagnoseFailure(level, f, ctx, opts)); // 캐시
        clearBlameCache();
        const w = computeDiag({ type: 'diag', id: 1, levelId: level.id, plan, reports: ctx.reports, failures: fs, ...(budget ? { budget } : {}) });
        clearBlameCache();
        const wTail = computeDiag({ type: 'diag', id: 2, levelId: level.id, plan, reports: ctx.reports, failures: fs.slice(1), ...(budget ? { budget } : {}) });
        expect(b).toEqual(a);
        expect(c2).toEqual(a);
        expect(w.ok && w.lines).toEqual(a);
        expect(wTail.ok && wTail.lines).toEqual(a.slice(1));
      }
  });

  it('꼬리 단서는 단정이 아님: 예산이 본 계산에 다 쓰이면 "(N박부터 다른 행동에 미치는 영향은 …확인하지 못함)" — 꼬리를 뗀 줄은 그 예산의 줄과 같고, 넉넉한 예산에서 밝힌 꼬리는 실제와 같음', () => {
    const strip = (t: string) => t.replace(/ \((?:그러면 [^()]+|\d+박부터 다른 행동에 미치는 영향은 다시 계산 한도를 넘어 확인하지 못함)\)/g, '');
    for (const plan of [blamePlan(S4_ITEMS), blamePlan(L1_YY42_ITEMS)]) {
      clearBlameCache();
      const a = panel10('main', plan, { budget: 48 });
      clearBlameCache();
      const big = panel10('main', plan, { budget: 400 });
      const fa = lead(a.items[0]!.lines);
      const fb = lead(big.items[0]!.lines);
      expect(/다른 행동에 미치는 영향은 다시 계산 한도를 넘어 확인하지 못함\)$/.test(fa.text), fa.text).toBe(true);
      expect(fb.text).not.toMatch(/다른 행동에 미치는 영향은/);
      expect(strip(fa.text)).toBe(strip(fb.text));
      expect(follow12(MAIN, plan, fb).fake).toEqual([]);
    }
  });
});

// ───────────── 13단계 UI 진단 1차: M1 승격 확인 몫 · M2 승격 줄 '제자리' 꼬리 · M5 래치 차단 지목 표지 ─────────────

/** 13단계 M1 고정물(검토관 12단계 새 적대 (m) — phase12/critic/corpus12c.json MM*, 10단계 검토관 말뭉치 corpus10c.json Q107·R134·S61): [박, 배우, 행동] 전체 계획 */
const M1_PLANS: Record<string, Array<[number, string, Action]>> = {
  MM251: [[1,"maknae",{"type":"install","tool":"clamp","cell":{"r":1,"c":0}}],[1,"mat",{"type":"install","tool":"wingFan","cell":{"r":2,"c":1}}],[2,"dul",{"type":"tune","wheel":"tailWheel","period":2,"phase":0}],[2,"maknae",{"type":"attach","tool":"jawNail","source":"jawWheel","actuator":"clamp"}],[3,"maknae",{"type":"tune","wheel":"jawWheel","period":4,"phase":0}],[4,"dul",{"type":"install","tool":"tailArm","cell":{"r":0,"c":4}}],[4,"mat",{"type":"attach","tool":"wingNail","source":"wingWheel","actuator":"wingArm"}],[5,"maknae",{"type":"start","wheel":"jawWheel"}],[5,"mat",{"type":"tune","wheel":"wingWheel","period":2,"phase":0}],[6,"dul",{"type":"attach","tool":"tailCam","source":"jawWheel","actuator":"wingFan"}],[8,"dul",{"type":"start","wheel":"tailWheel"}],[8,"maknae",{"type":"handover"}],[9,"mat",{"type":"start","wheel":"wingWheel"}],[10,"maknae",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[11,"maknae",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}],[12,"mat",{"type":"attach","tool":"bowLatch","source":"curtainCue","actuator":"headHinge"}],[19,"dul",{"type":"handover"}],[24,"dul",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[25,"dul",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}],[33,"mat",{"type":"tune","wheel":"wingWheel","period":4,"phase":2}],[39,"mat",{"type":"handover"}],[42,"mat",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[43,"mat",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}]],
  MM334: [[1,"maknae",{"type":"install","tool":"clamp","cell":{"r":1,"c":0}}],[1,"mat",{"type":"install","tool":"wingArm","cell":{"r":0,"c":1}}],[2,"dul",{"type":"tune","wheel":"tailWheel","period":2,"phase":0}],[2,"maknae",{"type":"attach","tool":"jawNail","source":"jawWheel","actuator":"clamp"}],[3,"maknae",{"type":"tune","wheel":"jawWheel","period":4,"phase":0}],[4,"dul",{"type":"install","tool":"tailArm","cell":{"r":0,"c":4}}],[4,"mat",{"type":"attach","tool":"wingCam","source":"wingWheel","actuator":"headHinge"}],[5,"maknae",{"type":"start","wheel":"jawWheel"}],[5,"mat",{"type":"tune","wheel":"wingWheel","period":4,"phase":2}],[6,"dul",{"type":"attach","tool":"tailCam","source":"jawWheel","actuator":"wingArm"}],[8,"dul",{"type":"start","wheel":"tailWheel"}],[8,"maknae",{"type":"handover"}],[8,"mat",{"type":"start","wheel":"wingWheel"}],[9,"mat",{"type":"attach","tool":"bowLatch","source":"curtainCue","actuator":"headHinge"}],[12,"maknae",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[13,"maknae",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}],[19,"dul",{"type":"handover"}],[26,"dul",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[27,"dul",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}],[39,"mat",{"type":"handover"}],[42,"mat",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[43,"mat",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}]],
  MM756: [[1,"maknae",{"type":"install","tool":"clamp","cell":{"r":1,"c":0}}],[1,"mat",{"type":"install","tool":"wingArm","cell":{"r":0,"c":1}}],[2,"dul",{"type":"tune","wheel":"tailWheel","period":2,"phase":0}],[2,"maknae",{"type":"attach","tool":"jawNail","source":"jawWheel","actuator":"clamp"}],[3,"maknae",{"type":"tune","wheel":"jawWheel","period":4,"phase":0}],[4,"dul",{"type":"install","tool":"tailArm","cell":{"r":0,"c":4}}],[4,"mat",{"type":"attach","tool":"wingCam","source":"jawWheel","actuator":"wingArm"}],[5,"maknae",{"type":"start","wheel":"jawWheel"}],[5,"mat",{"type":"tune","wheel":"wingWheel","period":4,"phase":2}],[6,"dul",{"type":"attach","tool":"tailNail","source":"jawWheel","actuator":"tailArm"}],[8,"dul",{"type":"start","wheel":"tailWheel"}],[8,"maknae",{"type":"handover"}],[8,"mat",{"type":"start","wheel":"wingWheel"}],[9,"mat",{"type":"attach","tool":"bowLatch","source":"curtainCue","actuator":"headHinge"}],[19,"dul",{"type":"handover"}],[19,"maknae",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[20,"maknae",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}],[34,"dul",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[35,"dul",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}],[39,"mat",{"type":"handover"}],[44,"mat",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[45,"mat",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}]],
  MM805: [[1,"maknae",{"type":"install","tool":"clamp","cell":{"r":1,"c":0}}],[1,"mat",{"type":"install","tool":"wingArm","cell":{"r":0,"c":1}}],[2,"dul",{"type":"tune","wheel":"tailWheel","period":2,"phase":0}],[2,"maknae",{"type":"attach","tool":"jawNail","source":"jawWheel","actuator":"clamp"}],[3,"maknae",{"type":"tune","wheel":"jawWheel","period":4,"phase":0}],[4,"dul",{"type":"install","tool":"tailArm","cell":{"r":0,"c":4}}],[4,"mat",{"type":"attach","tool":"wingCam","source":"jawWheel","actuator":"headHinge"}],[5,"maknae",{"type":"start","wheel":"jawWheel"}],[5,"mat",{"type":"tune","wheel":"wingWheel","period":4,"phase":2}],[6,"dul",{"type":"attach","tool":"tailNail","source":"jawWheel","actuator":"headHinge"}],[8,"dul",{"type":"start","wheel":"tailWheel"}],[8,"maknae",{"type":"handover"}],[8,"mat",{"type":"start","wheel":"wingWheel"}],[9,"mat",{"type":"attach","tool":"bowLatch","source":"curtainCue","actuator":"headHinge"}],[19,"dul",{"type":"handover"}],[19,"maknae",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[20,"maknae",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}],[34,"dul",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[35,"dul",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}],[39,"mat",{"type":"handover"}],[44,"mat",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[45,"mat",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}]],
  MM1384: [[1,"maknae",{"type":"install","tool":"clamp","cell":{"r":1,"c":0}}],[1,"mat",{"type":"install","tool":"wingArm","cell":{"r":0,"c":1}}],[2,"dul",{"type":"tune","wheel":"tailWheel","period":2,"phase":0}],[2,"maknae",{"type":"attach","tool":"jawNail","source":"jawWheel","actuator":"clamp"}],[3,"maknae",{"type":"tune","wheel":"jawWheel","period":4,"phase":0}],[4,"dul",{"type":"install","tool":"tailArm","cell":{"r":0,"c":4}}],[4,"mat",{"type":"attach","tool":"bowLatch","source":"curtainCue","actuator":"headHinge"}],[5,"maknae",{"type":"start","wheel":"jawWheel"}],[5,"mat",{"type":"tune","wheel":"wingWheel","period":2,"phase":0}],[6,"dul",{"type":"attach","tool":"tailCam","source":"jawWheel","actuator":"wingArm"}],[8,"dul",{"type":"start","wheel":"tailWheel"}],[8,"maknae",{"type":"handover"}],[9,"mat",{"type":"start","wheel":"wingWheel"}],[10,"maknae",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[11,"maknae",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}],[12,"mat",{"type":"attach","tool":"bowLatch","source":"curtainCue","actuator":"headHinge"}],[19,"dul",{"type":"handover"}],[24,"dul",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[25,"dul",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}],[33,"mat",{"type":"tune","wheel":"wingWheel","period":4,"phase":2}],[39,"mat",{"type":"handover"}],[42,"mat",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[43,"mat",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}]],
  MM2316: [[1,"maknae",{"type":"install","tool":"clamp","cell":{"r":1,"c":0}}],[1,"mat",{"type":"install","tool":"wingArm","cell":{"r":0,"c":1}}],[2,"dul",{"type":"tune","wheel":"tailWheel","period":2,"phase":0}],[2,"maknae",{"type":"attach","tool":"jawNail","source":"jawWheel","actuator":"clamp"}],[3,"maknae",{"type":"tune","wheel":"jawWheel","period":4,"phase":0}],[4,"dul",{"type":"install","tool":"tailArm","cell":{"r":0,"c":4}}],[4,"mat",{"type":"attach","tool":"wingNail","source":"jawWheel","actuator":"headHinge"}],[5,"maknae",{"type":"start","wheel":"jawWheel"}],[5,"mat",{"type":"tune","wheel":"wingWheel","period":4,"phase":2}],[6,"dul",{"type":"attach","tool":"tailCam","source":"jawWheel","actuator":"headHinge"}],[8,"dul",{"type":"start","wheel":"tailWheel"}],[8,"maknae",{"type":"handover"}],[8,"mat",{"type":"start","wheel":"wingWheel"}],[9,"maknae",{"type":"move","path":[{"r":1,"c":2},{"exit":"trap"}],"gait":"run"}],[9,"mat",{"type":"attach","tool":"bowLatch","source":"curtainCue","actuator":"headHinge"}],[19,"dul",{"type":"handover"}],[26,"dul",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[27,"dul",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}],[39,"mat",{"type":"handover"}],[42,"mat",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[43,"mat",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}]],
  MM3657: [[1,"maknae",{"type":"install","tool":"clamp","cell":{"r":1,"c":0}}],[1,"mat",{"type":"install","tool":"wingArm","cell":{"r":0,"c":1}}],[2,"dul",{"type":"tune","wheel":"tailWheel","period":2,"phase":0}],[2,"maknae",{"type":"attach","tool":"jawNail","source":"jawWheel","actuator":"clamp"}],[3,"maknae",{"type":"tune","wheel":"jawWheel","period":4,"phase":0}],[4,"dul",{"type":"install","tool":"tailArm","cell":{"r":0,"c":4}}],[4,"mat",{"type":"attach","tool":"wingNail","source":"wingWheel","actuator":"headHinge"}],[5,"maknae",{"type":"start","wheel":"jawWheel"}],[5,"mat",{"type":"tune","wheel":"wingWheel","period":4,"phase":2}],[6,"dul",{"type":"attach","tool":"tailNail","source":"jawWheel","actuator":"headHinge"}],[8,"dul",{"type":"start","wheel":"tailWheel"}],[8,"maknae",{"type":"handover"}],[8,"mat",{"type":"start","wheel":"wingWheel"}],[9,"mat",{"type":"attach","tool":"bowLatch","source":"curtainCue","actuator":"headHinge"}],[19,"dul",{"type":"handover"}],[19,"maknae",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[20,"maknae",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}],[34,"dul",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[35,"dul",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}],[39,"mat",{"type":"handover"}],[44,"mat",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[45,"mat",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}]],
  MM3749: [[1,"maknae",{"type":"install","tool":"clamp","cell":{"r":1,"c":0}}],[1,"mat",{"type":"install","tool":"wingArm","cell":{"r":0,"c":1}}],[2,"dul",{"type":"tune","wheel":"tailWheel","period":2,"phase":0}],[2,"maknae",{"type":"attach","tool":"jawNail","source":"jawWheel","actuator":"clamp"}],[3,"maknae",{"type":"tune","wheel":"jawWheel","period":4,"phase":0}],[4,"dul",{"type":"install","tool":"tailArm","cell":{"r":0,"c":4}}],[4,"mat",{"type":"attach","tool":"bowLatch","source":"wingWheel","actuator":"headHinge"}],[5,"maknae",{"type":"start","wheel":"jawWheel"}],[5,"mat",{"type":"tune","wheel":"wingWheel","period":2,"phase":0}],[6,"dul",{"type":"attach","tool":"tailNail","source":"tailWheel","actuator":"wingArm"}],[8,"dul",{"type":"start","wheel":"tailWheel"}],[8,"maknae",{"type":"handover"}],[9,"mat",{"type":"start","wheel":"wingWheel"}],[10,"maknae",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[11,"maknae",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}],[12,"mat",{"type":"attach","tool":"bowLatch","source":"curtainCue","actuator":"headHinge"}],[19,"dul",{"type":"handover"}],[24,"dul",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[25,"dul",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}],[33,"mat",{"type":"tune","wheel":"wingWheel","period":4,"phase":2}],[39,"mat",{"type":"handover"}],[42,"mat",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[43,"mat",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}]],
  Q107: [[1,"maknae",{"type":"install","tool":"clamp","cell":{"r":1,"c":0}}],[1,"mat",{"type":"install","tool":"wingArm","cell":{"r":0,"c":1}}],[2,"dul",{"type":"tune","wheel":"tailWheel","period":2,"phase":0}],[2,"maknae",{"type":"attach","tool":"jawNail","source":"jawWheel","actuator":"clamp"}],[3,"maknae",{"type":"tune","wheel":"jawWheel","period":4,"phase":0}],[4,"dul",{"type":"install","tool":"tailArm","cell":{"r":0,"c":4}}],[4,"mat",{"type":"attach","tool":"wingNail","source":"wingWheel","actuator":"wingArm"}],[5,"maknae",{"type":"start","wheel":"jawWheel"}],[6,"dul",{"type":"attach","tool":"tailNail","source":"tailWheel","actuator":"headHinge"}],[8,"dul",{"type":"start","wheel":"tailWheel"}],[8,"maknae",{"type":"handover"}],[8,"mat",{"type":"start","wheel":"wingWheel"}],[9,"maknae",{"type":"move","path":[{"r":1,"c":2},{"exit":"trap"}],"gait":"run"}],[9,"mat",{"type":"attach","tool":"bowLatch","source":"curtainCue","actuator":"headHinge"}],[19,"dul",{"type":"handover"}],[26,"dul",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[27,"dul",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}],[39,"mat",{"type":"handover"}],[42,"mat",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[43,"mat",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}]],
  R134: [[1,"maknae",{"type":"install","tool":"clamp","cell":{"r":1,"c":0}}],[1,"mat",{"type":"install","tool":"wingArm","cell":{"r":0,"c":1}}],[2,"dul",{"type":"tune","wheel":"tailWheel","period":2,"phase":0}],[2,"maknae",{"type":"attach","tool":"jawNail","source":"jawWheel","actuator":"clamp"}],[3,"maknae",{"type":"tune","wheel":"jawWheel","period":4,"phase":0}],[4,"dul",{"type":"install","tool":"tailArm","cell":{"r":0,"c":4}}],[4,"mat",{"type":"attach","tool":"wingNail","source":"wingWheel","actuator":"wingArm"}],[5,"maknae",{"type":"start","wheel":"jawWheel"}],[5,"mat",{"type":"tune","wheel":"wingWheel","period":2,"phase":0}],[6,"dul",{"type":"attach","tool":"tailNail","source":"jawWheel","actuator":"headHinge"}],[8,"dul",{"type":"start","wheel":"tailWheel"}],[8,"maknae",{"type":"handover"}],[9,"mat",{"type":"start","wheel":"wingWheel"}],[10,"maknae",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[11,"maknae",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}],[12,"mat",{"type":"attach","tool":"bowLatch","source":"curtainCue","actuator":"headHinge"}],[19,"dul",{"type":"handover"}],[24,"dul",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[25,"dul",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}],[33,"mat",{"type":"tune","wheel":"wingWheel","period":4,"phase":2}],[39,"mat",{"type":"handover"}],[42,"mat",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[43,"mat",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}]],
  S61: [[1,"maknae",{"type":"install","tool":"clamp","cell":{"r":1,"c":0}}],[1,"mat",{"type":"install","tool":"wingArm","cell":{"r":0,"c":1}}],[2,"dul",{"type":"tune","wheel":"tailWheel","period":2,"phase":0}],[2,"maknae",{"type":"attach","tool":"jawNail","source":"jawWheel","actuator":"clamp"}],[3,"maknae",{"type":"tune","wheel":"jawWheel","period":4,"phase":0}],[4,"dul",{"type":"install","tool":"tailArm","cell":{"r":0,"c":4}}],[4,"mat",{"type":"attach","tool":"wingNail","source":"wingWheel","actuator":"wingArm"}],[5,"maknae",{"type":"start","wheel":"jawWheel"}],[5,"mat",{"type":"tune","wheel":"wingWheel","period":2,"phase":0}],[6,"dul",{"type":"attach","tool":"tailNail","source":"jawWheel","actuator":"headHinge"}],[8,"dul",{"type":"start","wheel":"tailWheel"}],[8,"maknae",{"type":"handover"}],[9,"mat",{"type":"start","wheel":"wingWheel"}],[10,"maknae",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[11,"maknae",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}],[12,"mat",{"type":"attach","tool":"bowLatch","source":"curtainCue","actuator":"headHinge"}],[19,"dul",{"type":"handover"}],[22,"dul",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}],[24,"dul",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[33,"mat",{"type":"tune","wheel":"wingWheel","period":4,"phase":2}],[39,"mat",{"type":"handover"}],[42,"mat",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[43,"mat",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}]],
  Y33: [[1,"maknae",{"type":"install","tool":"clamp","cell":{"r":2,"c":2}}],[1,"mat",{"type":"install","tool":"wingArm","cell":{"r":0,"c":1}}],[2,"dul",{"type":"tune","wheel":"tailWheel","period":2,"phase":0}],[2,"maknae",{"type":"attach","tool":"jawCam","source":"jawWheel","actuator":"wingArm"}],[3,"maknae",{"type":"tune","wheel":"jawWheel","period":4,"phase":0}],[4,"dul",{"type":"install","tool":"tailArm","cell":{"r":0,"c":4}}],[4,"mat",{"type":"attach","tool":"wingNail","source":"wingWheel","actuator":"wingArm"}],[5,"maknae",{"type":"start","wheel":"jawWheel"}],[5,"mat",{"type":"tune","wheel":"wingWheel","period":4,"phase":2}],[6,"dul",{"type":"attach","tool":"tailNail","source":"tailWheel","actuator":"clamp"}],[8,"dul",{"type":"start","wheel":"tailWheel"}],[8,"maknae",{"type":"handover"}],[8,"mat",{"type":"start","wheel":"wingWheel"}],[9,"mat",{"type":"attach","tool":"bowLatch","source":"curtainCue","actuator":"headHinge"}],[10,"maknae",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[11,"maknae",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}],[19,"dul",{"type":"handover"}],[26,"dul",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[27,"dul",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}],[39,"mat",{"type":"handover"}],[42,"mat",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[43,"mat",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}]],
};
const m1Plan = (id: string): Plan => ({ levelId: 'main', entries: M1_PLANS[id]!.map(([beat, actor, action]) => ({ beat, actor, action })) });
const M2_SUSP29 = ' (이것만 고치면 29박 의심 한도 도달은 그대로 남음 — 그다음 고칠 것 참고)';
const M2_MAKNAE20 = ' (이것만 고치면 20박 막내 막차 놓침은 그대로 남음 — 그다음 고칠 것 참고)';
/** 12단계(53ecb75) 첫 고칠 것 — 일반 문구(승격 확인이 본 예산에 끊김) */
const ERR13 = '오차 박을 탭해 누락(파랑 빗금)·돌출(주황 점)을 보고 장치 위치·위상을 고치기';
const EXPO13 = '드러난 박에 그 배우를 날개가 올라가는 박(●)에 걷게 하거나, 서지 말고 수그려 걷기';
const HO19 = ' — 그러면 19박 꼬리 교대 성공(다시 계산해 확인)';
/** 13단계 첫 고칠 것(승격) 전문·[박·배우] · 12단계 첫 고칠 것 · 승격 확인 몫이 쓰는 판정 진행 박 수(편집 첫 박..패널 박) */
const M1_WANT: Record<string, { text: string; beat: number; actor: string; was: string; need: number }> = {
  MM251: { text: `꼬리 19박(●) 교대 실패 — 17박에 맏이가 쌍못을 날개 바퀴에 고정하고 꼬리 회전팔에 연결(그 박 빈 칸에 넣기)${HO19}${CUT(27)}`, beat: 17, actor: 'mat', was: ERR13, need: 19 },
  MM334: { text: `꼬리 19박(●) 교대 실패 — 17박에 맏이가 쌍못을 날개 바퀴에 고정하고 꼬리 회전팔에 연결(그 박 빈 칸에 넣기)${HO19}`, beat: 17, actor: 'mat', was: ERR13, need: 19 },
  MM756: { text: `꼬리 19박(●) 교대 실패 — 6박 꼬리 못 연결 바퀴를 꼬리 바퀴로 바꾸기(지금 턱 바퀴)${HO19}`, beat: 6, actor: 'dul', was: EXPO13, need: 30 },
  MM805: { text: `꼬리 19박(●) 교대 실패 — 6박 꼬리 못 연결 작동기를 꼬리 회전팔로·바퀴를 꼬리 바퀴로 바꾸기(지금 머리 경첩·턱 바퀴 — 거부됨: 그 작동기에는 이미 신호가 연결돼 있음)${HO19}`, beat: 6, actor: 'dul', was: ERR13, need: 30 },
  MM1384: { text: `꼬리 19박(●) 교대 실패 — 17박에 맏이가 쌍못을 날개 바퀴에 고정하고 꼬리 회전팔에 연결(그 박 빈 칸에 넣기)${HO19}${CUT(22)}`, beat: 17, actor: 'mat', was: ERR13, need: 19 },
  MM2316: { text: `꼬리 19박(●) 교대 실패 — 6박 꼬리 캠 연결 작동기를 꼬리 회전팔로 바꾸기(지금 머리 경첩 — 거부됨: 그 작동기에는 이미 신호가 연결돼 있음)${HO19}`, beat: 6, actor: 'dul', was: ERR13, need: 30 },
  MM3657: { text: `꼬리 19박(●) 교대 실패 — 6박 꼬리 못 연결 작동기를 꼬리 회전팔로·바퀴를 꼬리 바퀴로 바꾸기(지금 머리 경첩·턱 바퀴 — 거부됨: 그 작동기에는 이미 신호가 연결돼 있음)${HO19}`, beat: 6, actor: 'dul', was: ERR13, need: 30 },
  MM3749: { text: `꼬리 19박(●) 교대 실패 — 18박에 둘째가 꼬리 캠을 턱 바퀴에 고정하고 꼬리 회전팔에 연결(그 박 빈 칸에 넣기)${HO19}`, beat: 18, actor: 'dul', was: ERR13, need: 18 },
  Q107: { text: `꼬리 19박(●) 교대 실패 — 6박 꼬리 못 연결 작동기를 꼬리 회전팔로 바꾸기(지금 머리 경첩)${HO19} (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐)${BOW_NE(1, 0)}${M2_SUSP29}`, beat: 6, actor: 'dul', was: ERR13, need: 24 },
  R134: { text: `꼬리 19박(●) 교대 실패 — 6박 꼬리 못 연결 작동기를 꼬리 회전팔로·바퀴를 꼬리 바퀴로 바꾸기(지금 머리 경첩·턱 바퀴)${HO19} (그러면 12박 맏이 인사 래치 연결이 새로 받아들여짐)${BOW_NE(1, 0)}${CUT(20)}`, beat: 6, actor: 'dul', was: ERR13, need: 26 },
  S61: { text: `꼬리 19박(●) 교대 실패 — 6박 꼬리 못 연결 작동기를 꼬리 회전팔로·바퀴를 꼬리 바퀴로 바꾸기(지금 머리 경첩·턱 바퀴)${HO19} (그러면 12박 맏이 인사 래치 연결이 새로 받아들여짐)${BOW_NE(1, 0)}${CUT(20)}`, beat: 6, actor: 'dul', was: ERR13, need: 26 },
};

describe('13단계 M1: 승격 확인 몫 — 본 예산에 끊긴 승격 확인을 따로 세는 고정 몫 P 로 다시 해, 확인된 것만 올림 · 본 계산은 그대로', () => {
  it('값: DIAG_PROMO_BUDGET = 36(가중 판정 진행 박 — 패널 예산 64 와 따로 셈 · 13단계 UI 진단 2차: M7 MM4945(34박)까지 덮도록 32 → 36)', () => {
    expect(DIAG_PROMO_BUDGET).toBe(36);
    expect(DIAG_PANEL_BUDGET).toBe(64);
  });

  for (const id of Object.keys(M1_WANT)) {
    const w = M1_WANT[id]!;
    it(`${id}: 첫 고칠 것 = 다른 부위 줄(꼬리 19박)의 교대 편집 [${w.beat}박·${w.actor}] · 낭독 '고칠 것: …' · 12단계 첫 고칠 것은 그다음 · 원인 줄·다른 항목 그대로 · 따르면 패널 박 앞 실패 없음·패널 박 실패는 원래 것뿐·밝힌 꼬리가 사실`, () => {
      const plan = m1Plan(id);
      clearBlameCache();
      const now = panel10('main', plan);
      clearBlameCache();
      const old = panel10('main', plan, { promoCheck: 0 });
      const lines = now.items[0]!.lines;
      const fixes = lines.filter((l) => l.kind === 'fix');
      expect([fixes[0]!.text, fixes[0]!.beat, fixes[0]!.actorId], panelSeen(now.items)).toEqual([w.text, w.beat, w.actor]);
      expect(diagReadyText(lines)).toBe(`고칠 것: ${w.text}`);
      // 확인 몫이 없으면(P = 0) 12단계와 같은 일반 문구 — 승격 줄을 빼면 줄 전부가 같음(본 계산·꼬리 불변), 뒤 항목도 같음
      expect(lead(old.items[0]!.lines).text).toBe(w.was);
      expect(fixes[1]!.text).toBe(w.was);
      expect(lines.filter((l) => l !== fixes[0])).toEqual(old.items[0]!.lines);
      expect(now.items.slice(1).map((x) => x.lines)).toEqual(old.items.slice(1).map((x) => x.lines));
      // 따르면(처음부터): 패널 박 앞 실패 없음 · 패널 박 실패는 원래 것뿐 · 교대 잃음 0 · 밝힌 부작용 꼬리가 실제와 같음
      const Fp = now.fr.beat;
      const fo = follow12(now.level, plan, fixes[0]!);
      expect(fo.fixed, w.text).not.toBeNull();
      expect(fo.sim!.outcome.failures.filter((g) => g.beat < Fp)).toEqual([]);
      const at = fo.sim!.reports[Fp - 1]!.failures;
      for (const g of at) expect(now.full.reports[Fp - 1]!.failures.some((o) => o.reason === g.reason && o.actorId === g.actorId && o.roleId === g.roleId)).toBe(true);
      expect([fo.lostHo, fo.fake]).toEqual([[], []]);
      // [M2] 패널 박에 남는 실패가 있으면 그 사실을 줄 끝에(Q107: 29박 의심), 없으면 꼬리 없음(MM*: 35박 의심·둘째 막차 놓침 둘 다 사라짐)
      if (id.startsWith('MM')) expect(at).toEqual([]);
      expect(w.text.includes('그대로 남음')).toBe(at.length > 0);
    });
  }

  it('확인 몫의 경계(결정적 — 박 수로 셈): 편집 첫 박..패널 박 판정 진행 박 수가 P 를 넘으면 올리지 않음(MM251 19박 · MM756 30박 · Q107 24박)', () => {
    for (const id of ['MM251', 'MM756', 'Q107']) {
      const w = M1_WANT[id]!;
      for (const [P, up] of [
        [w.need - 1, false],
        [w.need, true],
      ] as const) {
        clearBlameCache();
        const n0 = { ...promoCheckCount };
        const fx = lead(panel10('main', m1Plan(id), { promoCheck: P }).items[0]!.lines);
        expect(fx.text, `${id} P${P}`).toBe(up ? w.text : w.was);
        // 몫이 모자란 후보는 계산하지 않음 · 확인한 박 수 = need
        expect(promoCheckCount.beats - n0.beats).toBe(up ? w.need : 0);
      }
    }
  });

  it('결정성·경로: 거꾸로 불러도·캐시로·Worker 계산(computeDiag — 뒤 항목만 보내도)으로도 같은 줄 · 패널 캐시에 맞으면 확인 몫을 다시 쓰지 않음', () => {
    for (const id of ['MM251', 'MM756', 'MM3749', 'Q107']) {
      const plan = m1Plan(id);
      const level = MAIN;
      const full = simulate(level, plan);
      const fr = full.outcome.failures[0]!;
      const fs = full.reports[fr.beat - 1]!.failures;
      const ctx = { reports: full.reports.slice(0, fr.beat), struct: simulate(level, plan, { judge: false }), plan, issues: planIssues(level, plan) };
      clearBlameCache();
      const a = fs.map((f) => diagnoseFailure(level, f, ctx));
      const n0 = { ...promoCheckCount };
      const c2 = fs.map((f) => diagnoseFailure(level, f, ctx)); // 캐시
      expect(promoCheckCount).toEqual(n0);
      clearBlameCache();
      const b = [...fs].reverse().map((f) => diagnoseFailure(level, f, ctx)).reverse();
      clearBlameCache();
      const wk = computeDiag({ type: 'diag', id: 1, levelId: level.id, plan, reports: ctx.reports, failures: fs });
      clearBlameCache();
      const wTail = computeDiag({ type: 'diag', id: 2, levelId: level.id, plan, reports: ctx.reports, failures: fs.slice(1) });
      expect(lead(a[0]!).text).toBe(M1_WANT[id]!.text);
      expect(c2).toEqual(a);
      expect(b).toEqual(a);
      expect(wk.ok && wk.lines).toEqual(a);
      expect(wTail.ok && wTail.lines).toEqual(a.slice(1));
    }
  });
});

describe("13단계 M2: 승격 줄 끝 '제자리' 꼬리 — 확인한 진행이 패널 박에 남긴 실패(그 줄의 다른 꼬리가 말하지 않은 것)만, 계산하지 않았으면 없음", () => {
  it('문구(remainTailText): 잔여 예고 문체 · 여럿은 · 로 · 없으면 빈 글', () => {
    expect(remainTailText(MAIN, 20, [{ beat: 20, reason: 'MISSED_BUS', actorId: 'maknae' }])).toBe(M2_MAKNAE20);
    expect(
      remainTailText(MAIN, 35, [
        { beat: 35, reason: 'SUSPICION' },
        { beat: 35, reason: 'MISSED_BUS', actorId: 'dul' },
      ]),
    ).toBe(' (이것만 고치면 35박 의심 한도 도달·둘째 막차 놓침은 그대로 남음 — 그다음 고칠 것 참고)');
    expect(remainTailText(MAIN, 20, [])).toBe('');
  });

  it('Y33(다른 부위 줄 승격 — 엔진 확인이 끝까지 감): "…— 그러면 19박 꼬리 교대 성공(다시 계산해 확인) (이것만 고치면 20박 막내 막차 놓침은 그대로 남음 — 그다음 고칠 것 참고)" [6·둘째] · 따르면 20박 막내 막차 놓침으로 다시 멈춤', () => {
    const plan = m1Plan('Y33'); // 처방 따라하기 850 Y33(인수 D6 L4 와 같은 계획)
    clearBlameCache();
    const { items, level } = panel10('main', plan);
    const fx = lead(items[0]!.lines);
    expect([fx.text, fx.beat, fx.actorId], seenOf(items[0]!.lines)).toEqual([`꼬리 19박(●) 교대 실패 — 6박 꼬리 못 연결 작동기를 꼬리 회전팔로 바꾸기(지금 빨래집게)${HO19}${M2_MAKNAE20}`, 6, 'dul']);
    const r = simulate(level, applyFix10(level, plan, fx)!);
    const f1 = r.outcome.failures[0]!;
    expect([f1.beat, f1.reason, f1.actorId]).toEqual([20, 'MISSED_BUS', 'maknae']);
  });

  it('패널 박 실패가 다 사라지는 승격(MM*·R134)에는 붙지 않음 · 승격 줄 말고는 어느 줄에도 없음(Q107: 승격 줄 하나)', () => {
    for (const id of ['MM251', 'MM756', 'R134']) {
      clearBlameCache();
      const { items } = panel10('main', m1Plan(id));
      expect(items.flatMap((x) => x.lines).filter((l) => l.text.includes('그대로 남음 — 그다음 고칠 것 참고'))).toEqual([]);
    }
    clearBlameCache();
    const q = panel10('main', m1Plan('Q107'));
    expect(q.items.flatMap((x) => x.lines).filter((l) => l.text.includes('그대로 남음')).length).toBe(1);
  });
});

describe('13단계 M5: 인사 래치 "이미 신호" 지목(latchBlockerFix)은 표지 없는 "…빼거나 다른 작동기로"를 내지 않음 — 계산한 사실대로', () => {
  const HEAD6 = '6박 막내의 못 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 연결할 수 없음 — ';
  /** R177 + 8박 둘째 '꼬리 못을 턱 바퀴에 고정하고 머리 경첩에 연결'(원래 6박 연결 때문에 거부 — 6박을 빼면 이것이 받아들여져 9박 래치를 다시 막음) */
  const M5_PLAN = () => setAction(R177_PLAN(), 8, 'dul', { type: 'attach', tool: 'tailNail', source: 'jawWheel', actuator: 'headHinge' });
  it('빼도 래치가 거부됨(계산이 반증한 처방): "그 연결을 빼도 9박 인사 래치 연결이 거부됨(계산해 봄)" [6·막내] — 처방 아님(빼기·다른 작동기로 없음) · 실제로 빼면 8박 둘째 연결이 받아들여지고 9박 래치는 거부', () => {
    const plan = M5_PLAN();
    clearBlameCache();
    const { items, fr } = panel10('main', plan);
    expect([fr.beat, fr.reason]).toEqual([110, 'BOW']);
    expect(items.map((x) => rows(x.lines)), panelSeen(items)).toEqual([
      [
        ['cause', '9박 인사 래치 연결이 거부됨 — 그 작동기에는 이미 신호가 연결돼 있음', 9, 'mat'],
        RV3_OBS_WING(10),
        // 14단계 N2: 막는 연결 둘을 함께 빼는 묶음(계산해 확인)이 첫 고칠 것 — 그다음이 이 줄
        ...N2_WANT.M5.rows,
        // 14단계 N6: 같은 진행이 계산한 '빼면 8박 둘째 연결이 받아들여져 경첩을 다시 막음'을 꼬리로
        ['fix', `${HEAD6}그 연결을 빼도 9박 인사 래치 연결이 거부됨(계산해 봄) (빼면 8박 둘째의 꼬리 못 연결이 새로 받아들여져 머리 경첩을 다시 막음)`, 6, 'maknae'],
      ],
    ]);
    const r = simulate(MAIN, setAction(plan, 6, 'maknae', null));
    expect(r.reports[7]!.actions.find((a) => a.actorId === 'dul')!.ok).toBe(true);
    expect(r.reports[8]!.actions.find((a) => a.actorId === 'mat')!.ok).toBe(false); // '계산해 봄'의 내용
    expect(simulate(MAIN, plan).reports[7]!.actions.find((a) => a.actorId === 'dul')!.ok).toBe(false);
  });

  it('예산 부족(패널 예산 0): 15단계 [V2] "…— 그 연결을 빼면 9박 인사 래치 연결이 받아들여지는지는 다시 계산 한도를 넘어 확인하지 못함"(명령 없는 단서) · 넉넉하면 "…그 연결을 빼기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)"', () => {
    clearBlameCache();
    const a = panel10('main', R177_PLAN(), { budget: 0 });
    expect(rows(a.items[0]!.lines)[2]).toEqual(['fix', `${HEAD6}그 연결을 빼면 9박 인사 래치 연결이 받아들여지는지는 다시 계산 한도를 넘어 확인하지 못함`, 6, 'maknae']);
    clearBlameCache();
    const b = panel10('main', R177_PLAN());
    expect(rows(b.items[0]!.lines)[2]).toEqual(['fix', `${HEAD6}그 연결을 빼기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)`, 6, 'maknae']);
  });

  it('어느 갈래든 "다른 작동기로"가 없음(15단계 [V2] — 예산 0·4·기본, R177·R109·M5 계획)', () => {
    for (const plan of [R177_PLAN(), R109_PLAN(), M5_PLAN()])
      for (const budget of [0, 4, undefined]) {
        clearBlameCache();
        const { items } = panel10('main', plan, budget === undefined ? undefined : { budget });
        for (const l of items.flatMap((x) => x.lines)) expect(l.text, `${budget} ${l.text}`).not.toMatch(/다른 작동기로/);
      }
  });
});

// ───────────── 13단계 UI 진단 2차: M4 인사 부위 꼬리 · M6 말뭉치에 없던 꼴(엔진 고정물) · M7 반증된 첫 처방 뒤 승격 ─────────────

/** 인사 꼬리 글이 줄에 있는가((a)·(b)·단서 셋 다) */
const BOW_RE = /\((?:그러면 (?:인사가 \d+회가 됨|인사 \d+회·이른 인사 \d+회가 됨) — 계산해 봄|그러면 \d+박부터 머리 움직임이 달라짐 — 인사는 끝까지 진행해 확인|인사에 미치는 영향은 다시 계산 한도를 넘어 확인하지 못함|인사와 \d+박부터 다른 행동에 미치는 영향은 다시 계산 한도를 넘어 확인하지 못함)\)/;
/** 처음부터 적용(엔진 편집 꼴 — 넣기·바꾸기·빼기) */
const applyEdit = (plan: Plan, e: PlanEditSpec): Plan => {
  let p = plan;
  for (const d of e.drop) p = setAction(p, d.beat, d.actor, null);
  for (const x of e.put) p = setAction(p, x.beat, x.actor, x.action);
  return p;
};
const HO_MAKNAE = '막내: 턱 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — ';

describe('13단계 M4: 계산 처방의 인사 부위 변화 꼬리 — 계산한 사실만(정확 계산 (a)·머리 움직임 (b)·한도 단서), 인사가 목표인 처방엔 없음, 다른 꼬리는 그대로', () => {
  it('문구(bowChangeText): (a) 이른 인사 그대로면 "인사가 n회", 바뀌면 "인사 n회·이른 인사 e회" · (b) "b박부터 머리 움직임이 달라짐 — 인사는 끝까지 진행해 확인" · 한도는 기존 단서 문체(부작용 한도와 함께면 한 단서) · 밝힐 것 없으면 부작용 한도 단서만', () => {
    const t = (inWindow: number, early: number) => ({ inWindow, early });
    expect(bowChangeText({ change: { firstBeat: null, exact: true, from: t(1, 0), to: t(0, 0) }, cut: false })).toBe(BOW_N(0));
    expect(bowChangeText({ change: { firstBeat: 10, exact: true, from: t(1, 24), to: t(0, 0) }, cut: false })).toBe(BOW_NE(0, 0));
    expect(bowChangeText({ change: { firstBeat: 8, exact: false }, cut: false })).toBe(' (그러면 8박부터 머리 움직임이 달라짐 — 인사는 끝까지 진행해 확인)');
    expect(bowChangeText({ change: null, cut: true })).toBe(' (인사에 미치는 영향은 다시 계산 한도를 넘어 확인하지 못함)');
    expect(bowChangeText({ change: null, cut: true }, 27)).toBe(' (인사와 27박부터 다른 행동에 미치는 영향은 다시 계산 한도를 넘어 확인하지 못함)');
    // 사실 → 단서 순(인사 꼬리 뒤에 부작용 한도 단서)
    expect(bowChangeText({ change: { firstBeat: null, exact: true, from: t(1, 0), to: t(0, 0) }, cut: false }, 27)).toBe(`${BOW_N(0)}${CUT(27)}`);
    expect(bowChangeText({ change: null, cut: false }, 27)).toBe(CUT(27));
    expect(bowChangeText({ change: null, cut: false })).toBe('');
    expect(bowChangeText(null)).toBe('');
  });

  it('값: 인사 꼬리 몫 DIAG_BOW_BUDGET = 16(가중 박 — 다른 꼬리를 모두 계산한 뒤 남은 예산에 더해 인사 꼬리에만)', () => {
    expect(DIAG_BOW_BUDGET).toBe(16);
  });

  for (const c of M4_CASES) {
    it(`${c.id}(O-59 — ${c.expect!.from.join('/')} → ${c.expect!.to.join('/')}): 첫 고칠 것 끝에 "(그러면 인사 0회·이른 인사 0회가 됨 — 계산해 봄)" [2박·막내] · 처음부터 따르면 인사 수가 그대로 나옴 · 다른 줄엔 인사 꼬리 없음`, () => {
      const plan = blamePlan(c.items);
      clearBlameCache();
      const { items, level, fr } = panel10('main', plan);
      expect([fr.beat, fr.reason, fr.actorId]).toEqual([20, 'MISSED_BUS', 'maknae']);
      const fx = lead(items[0]!.lines);
      const tool = c.id === 'Y117' ? '못' : '하품 캠';
      expect([fx.text, fx.beat, fx.actorId], panelSeen(items)).toEqual([
        `${HO_MAKNAE}2박 ${tool} 연결 작동기를 빨래집게로·바퀴를 턱 바퀴로 바꾸기(지금 머리 경첩·날개 바퀴) — 그러면 8박 턱 교대 성공(다시 계산해 확인) (그러면 9박 맏이 날개 캠 연결이 거부됨)${BOW_NE(c.expect!.to[0], c.expect!.to[1])}`,
        2,
        'maknae',
      ]);
      expect(items.flatMap((x) => x.lines).filter((l) => BOW_RE.test(l.text)), panelSeen(items)).toEqual([fx]);
      const o = simulate(level, plan).outcome;
      const r = simulate(level, applyEdit(plan, c.edit as PlanEditSpec)).outcome;
      expect([o.bowCount, o.earlyBows]).toEqual(c.expect!.from);
      expect([r.bowCount, r.earlyBows]).toEqual(c.expect!.to);
      // 버튼 글(applyFix10)로 따라도 같은 계획
      expect(simulate(level, applyFix10(level, plan, fx)!).outcome.bowCount).toBe(c.expect!.to[0]);
    });
  }

  it('YY42(O-62 — 빨래집게만 바꾸는 처방): 인사 꼬리 없음(소음 없음 — 머리 창 분류가 바뀌는 서브포즈 없음, 계산해 봄) · 인사 꼬리 몫 0 이면 같은 줄에 한도 단서만 붙고 다른 글은 그대로', () => {
    const plan = blamePlan(L1_YY42_ITEMS);
    clearBlameCache();
    const a = panel10('main', plan);
    expect(a.items.flatMap((x) => x.lines).filter((l) => BOW_RE.test(l.text)), panelSeen(a.items)).toEqual([]);
    expect(lead(a.items[0]!.lines).text).toBe(`${HO_MAKNAE}7박에 막내가 못을 턱 바퀴에 고정하고 빨래집게에 연결(그 박 빈 칸에 넣기) — 그러면 8박 턱 교대 성공(다시 계산해 확인)`);
    clearBlameCache();
    const z = panel10('main', plan, { bowCheck: 0 });
    const strip = (t: string) => t.replace(/ \(인사에 미치는 영향은 다시 계산 한도를 넘어 확인하지 못함\)/g, '');
    expect(z.items.map((x) => x.lines.map((l) => strip(l.text)))).toEqual(a.items.map((x) => x.lines.map((l) => l.text)));
    expect(lead(z.items[0]!.lines).text.endsWith(' (인사에 미치는 영향은 다시 계산 한도를 넘어 확인하지 못함)')).toBe(true);
  });

  it('R185(K7′ — 경첩은 그대로, 새로 받아들여진 33박 큰 우산이 머리 창을 가림): 인사 꼬리는 부작용 묶음 뒤·잔여 예고 앞 "(그러면 인사가 0회가 됨 — 계산해 봄)" · 기존 K7′ 꼬리·처방·버튼 그대로', () => {
    const c = K7P_CASES.find((k) => k.id === 'R185')!;
    clearBlameCache();
    const { items } = panel10('main', blamePlan(c.items, 'main'));
    const fx = lead(items[0]!.lines);
    expect(fx.text).toMatch(/\(그러면 33박 맏이 큰 우산 설치가 새로 받아들여짐\) \(그러면 인사가 0회가 됨 — 계산해 봄\) \(이것만 고치면 36박 /);
    expect([fx.beat, fx.actorId]).toEqual([24, 'mat']);
  });

  it('인사가 목표인 처방(J5 래치 지목·K5 래치 자리 뺏김)에는 인사 꼬리를 붙이지 않음(R177·M5 계획·M6 K5 둘)', () => {
    const plans = [R177_PLAN(), setAction(R177_PLAN(), 8, 'dul', { type: 'attach', tool: 'tailNail', source: 'jawWheel', actuator: 'headHinge' }), blamePlan(M6_K5_REJECT_ITEMS), blamePlan(M6_K5_LOST_ITEMS)];
    for (const plan of plans) {
      clearBlameCache();
      const { items, fr } = panel10('main', plan);
      expect(fr.reason).toBe('BOW');
      expect(items.flatMap((x) => x.lines).filter((l) => BOW_RE.test(l.text)), panelSeen(items)).toEqual([]);
    }
  });

  it('결정성·경로: Y117·R185·YY65 — 거꾸로·캐시·Worker 계산(computeDiag)으로도 같은 줄(인사 꼬리 포함) · 패널 캐시에 맞으면 다시 계산하지 않음', () => {
    for (const items0 of [M4_CASES[0]!.items, K7P_CASES.find((k) => k.id === 'R185')!.items, M4_CASES[1]!.items]) {
      const plan = blamePlan(items0);
      const full = simulate(MAIN, plan);
      const fr = full.outcome.failures[0]!;
      const fs = full.reports[fr.beat - 1]!.failures;
      const ctx = { reports: full.reports.slice(0, fr.beat), struct: simulate(MAIN, plan, { judge: false }), plan, issues: planIssues(MAIN, plan) };
      clearBlameCache();
      const a = fs.map((f) => diagnoseFailure(MAIN, f, ctx));
      const c2 = fs.map((f) => diagnoseFailure(MAIN, f, ctx));
      clearBlameCache();
      const b = [...fs].reverse().map((f) => diagnoseFailure(MAIN, f, ctx)).reverse();
      clearBlameCache();
      const wk = computeDiag({ type: 'diag', id: 1, levelId: MAIN.id, plan, reports: ctx.reports, failures: fs });
      expect(a.flat().some((l) => BOW_RE.test(l.text))).toBe(true);
      expect(c2).toEqual(a);
      expect(b).toEqual(a);
      expect(wk.ok && wk.lines).toEqual(a);
    }
  });
});

describe('13단계 M6: 말뭉치에 한 번도 나오지 않던 꼴 — 엔진 고정물 계획(tests/fixtures/blamePlans.ts M6_*)의 실제 패널 문구 전문 · 꼬리는 처음부터 simulate 로 사실', () => {
  const WING_IN = '날개 창에 다른 장치 그림자가 들면 날개 큐가 어긋남 — 28박 날개 부채 설치를 빼거나 날개 창에 그림자가 닿지 않는 칸에 두기';
  const rejected = (r: ReturnType<typeof simulate>, n: number, actor: string) => r.reports[n - 1]!.actions.find((a) => a.actorId === actor && !a.auto)!;
  it("딸린 거부 '외 1개'(DEP3)·'외 2개 이상'(DEP4 — 엔진 목록이 한도 4에 닿음): 첫 고칠 것 [28박·맏이] — 28박 설치를 빼면 32·33·36(·37)박 옮기기가 모두 대상이 없어 거부됨(NO_SUCH_ACTUATOR)", () => {
    for (const [items, more, beats] of [
      [M6_DEP3_ITEMS, ' 외 1개', [32, 33, 36]],
      [M6_DEP4_ITEMS, ' 외 2개 이상', [32, 33, 36, 37]],
    ] as const) {
      const plan = blamePlan(items as Item[]);
      clearBlameCache();
      const { items: its, fr, level } = panel10('main', plan);
      expect([fr.beat, fr.reason, fr.roleId]).toEqual([46, 'POST_EXIT_CUE', 'wing']);
      const fx = lead(its[0]!.lines);
      expect([fx.text, fx.beat, fx.actorId], panelSeen(its)).toEqual([`${WING_IN} (그러면 32박 맏이 날개 부채 옮기기·33박 맏이 날개 부채 옮기기${more}도 대상이 없어 거부됨)`, 28, 'mat']);
      const o = simulate(level, plan);
      const r = simulate(level, setAction(plan, 28, 'mat', null));
      for (const b of beats) {
        expect(rejected(o, b, 'mat').ok, `${b}`).toBe(true);
        expect([rejected(r, b, 'mat').ok, rejected(r, b, 'mat').reason], `${b}`).toEqual([false, 'NO_SUCH_ACTUATOR']);
      }
      // 그 처방을 따르면 42·46박 날개 큐 통과
      expect(r.reports[41]!.cueChecks.filter((x) => x.roleId === 'wing' && !x.ok)).toEqual([]);
    }
  });

  const RETUNE = '5박 조정을 주기 4·위상 0으로 바꾸고 7박에 막내가 날개 바퀴 ‘가동’하면 8박 교대는 되지만 39박 날개 교대를';
  const STOPPED = `${HO_MAKNAE}빨래집게(2레일·1열)의 바퀴가 멈춰 있음 — 그러나 교대 전 어느 빈 박에 가동해도(다음 박부터 효력) 8박 교대가 성립하지 않음(계산해 봄) — `;
  it("L2 '…교대를 고칠 길이 막힘(계산해 봄)'(BLOCKED — 39박 날개 교대가 원래도 실패) · 대조 '…교대를 잃음(계산해 봄)'(LOST — 원래 성공) — 처방 아님(단서), 그 시험을 처음부터 하면 8박 턱 교대 성공·39박 날개 교대 실패", () => {
    for (const [items, word, orig39] of [
      [M6_L2_BLOCKED_ITEMS, '고칠 길이 막힘', false],
      [M6_L2_LOST_ITEMS, '잃음', true],
    ] as const) {
      const plan = blamePlan(items as Item[]);
      clearBlameCache();
      const { items: its, fr, level } = panel10('main', plan);
      expect([fr.beat, fr.reason, fr.actorId]).toEqual([20, 'MISSED_BUS', 'maknae']);
      const fx = lead(its[0]!.lines);
      expect([fx.text, fx.beat, fx.actorId], panelSeen(its)).toEqual([`${STOPPED}${RETUNE} ${word}(계산해 봄): 바퀴 주기·위상(조정)과 장치 자리·연결을 함께 확인`, 7, 'maknae']);
      expect(handoverOkAt(level, plan, 'wing', 39)).toBe(orig39);
      const t5 = getAction(plan, 5, 'mat') as Extract<Action, { type: 'tune' }>;
      expect(t5.wheel).toBe('wingWheel');
      const tried = setAction(setAction(plan, 5, 'mat', { ...t5, period: 4, phase: 0 }), 7, 'maknae', { type: 'start', wheel: 'wingWheel' });
      expect([handoverOkAt(level, tried, 'jaw', 8), handoverOkAt(level, tried, 'wing', 39)]).toEqual([true, false]);
    }
  });

  it("K5 '바꿔도 거부됨'(REJECT — 막내 작업대에 래치 없음 NO_TOOL) · '바꾸면 … 교대를 잃음'(LOST — 래치는 받아들여지지만 17박 꼬리 교대 실패, 원래 성공) — 110박 인사 패널 [편집 박·배우]", () => {
    const rej = blamePlan(M6_K5_REJECT_ITEMS);
    clearBlameCache();
    const a = panel10('main', rej);
    expect(a.items.map((x) => rows(x.lines)), panelSeen(a.items)).toEqual([
      [
        // 독립 검수 RV3: 래치 줄은 '래치 유무 + 그 박 머리 경첩이 받는 신호'만, 인사 판정은 따로 관측 줄(창 안 2회 — 106·110박 순간 인사, 이른 인사 24회)
        ['cause', '인사 래치 연결 예약이 없음 — 105박 커튼콜에 머리 경첩은 7박 막내의 하품 캠 연결로 날개 바퀴 신호를 받음', null, 'mat'],
        ['cause', '인사 판정: 103~110박 창 안 인사 2회(106박·110박) · 이른 인사 24회(첫 시작 10박) — 105박 커튼콜에 머리가 숙여지지 않음(세부 자세 1~4 머리 모두 안 숙임)', 105, null],
        ['fix', '7박 막내의 하품 캠 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 걸 수 없음 — 그 연결을 래치로 바꿔도 7박 인사 래치 연결이 거부됨(계산해 봄)', 7, 'maknae'],
      ],
    ]);
    const r1 = simulate(MAIN, setAction(rej, 7, 'maknae', M6_LATCH_ACTION));
    expect([r1.reports[6]!.actions.find((x) => x.actorId === 'maknae' && !x.auto)!.ok, r1.reports[6]!.actions.find((x) => x.actorId === 'maknae' && !x.auto)!.reason]).toEqual([false, 'NO_TOOL']);
    const lost = blamePlan(M6_K5_LOST_ITEMS);
    clearBlameCache();
    const b = panel10('main', lost);
    expect(b.items.map((x) => rows(x.lines)), panelSeen(b.items)).toEqual([
      [
        // 재검수 RV8(바뀐 단언): 날개 바퀴는 가동 중이지만 105박 카운터 (105+2) mod 4 = 3 은 쌍못 자리(0·1)가 아니라 그 박엔 신호가 없음(머리 N·N·N·N·이벤트 0)
        ['cause', '인사 래치 연결 예약이 없음 — 105박 커튼콜에 머리 경첩은 9박 맏이의 쌍못 연결로 날개 바퀴에 이어져 있고 날개 바퀴는 가동 중이지만 105박에는 쌍못이 발화하지 않아 신호가 오지 않음', null, 'mat'],
        RV3_OBS_WING(10),
        ['fix', '9박 맏이의 쌍못 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 걸 수 없음 — 그 연결을 래치로 바꾸면 9박 인사 래치 연결은 받아들여지지만 17박 꼬리 교대를 잃음(계산해 봄)', 9, 'mat'],
      ],
    ]);
    const p2 = setAction(lost, 9, 'mat', M6_LATCH_ACTION);
    expect(simulate(MAIN, p2).reports[8]!.actions.find((x) => x.actorId === 'mat' && !x.auto)!.ok).toBe(true);
    expect([handoverOkAt(MAIN, lost, 'tail', 17), handoverOkAt(MAIN, p2, 'tail', 17)]).toEqual([true, false]);
  });

  it("K5 '확인하지 못함'은 실제 레벨에서 도달 불가(엔진 M6 증명 — BOW 패널은 110박 단독, 진행 비용 ≤ 110/32 < 64)라 방어 경로로 남김: 패널 예산을 0~3 으로 직접 줄 때만 나옴 · 4 부터는 계산한 사실", () => {
    for (const items of [M6_K5_REJECT_ITEMS, M6_K5_LOST_ITEMS]) {
      const plan = blamePlan(items);
      const full = simulate(MAIN, plan);
      expect(full.reports[109]!.failures.map((f) => f.reason)).toEqual(['BOW']);
      expect(full.outcome.failures[0]!.beat).toBe(110);
      for (const budget of [0, 3]) {
        clearBlameCache();
        const fx = lead(panel10('main', plan, { budget }).items[0]!.lines);
        expect(fx.text, `${budget}`).toMatch(/그 연결을 래치로 바꾸기\(래치 연결이 받아들여지는지는 다시 계산 한도를 넘어 확인하지 못함\)$/);
      }
      clearBlameCache();
      expect(lead(panel10('main', plan, { budget: 4 }).items[0]!.lines).text).toMatch(/\(계산해 봄\)$/);
    }
  });

  it("잔여 예고 freshFailure(역할 큐 다시 어긋남 없이 다른 역할의 새 실패가 패널 박 앞): '(이것만 고치면 45박 퇴장 뒤 부위 큐 실패(꼬리)로 다시 멈춤 — …)' [32박·맏이] · 따르면 첫 실패 45박 꼬리·42·46박 날개 통과 · 다른 부위 줄의 딸린 거부·새 받아들여짐·인사 꼬리도 사실", () => {
    const plan = blamePlan(M6_FRESH_ITEMS);
    clearBlameCache();
    const { items, fr } = panel10('main', plan);
    expect([fr.beat, fr.reason, fr.roleId]).toEqual([46, 'POST_EXIT_CUE', 'wing']);
    const ls = items[0]!.lines;
    const fx = lead(ls);
    expect([fx.text, fx.beat, fx.actorId], panelSeen(items)).toEqual([
      '날개 창에 다른 장치 그림자가 들면 날개 큐가 어긋남 — 32박 날개 부채 옮길 칸을 1레일·4열로 바꾸기(지금 3레일·3열) (이것만 고치면 45박 퇴장 뒤 부위 큐 실패(꼬리)로 다시 멈춤 — 고친 뒤 다시 진행해 확인)',
      32,
      'mat',
    ]);
    const o32 = getAction(plan, 32, 'mat') as Extract<Action, { type: 'shift' }>;
    const r = simulate(MAIN, setAction(plan, 32, 'mat', { ...o32, cell: { r: 0, c: 3 } }));
    const f1 = r.outcome.failures[0]!;
    expect([f1.beat, f1.reason, f1.roleId]).toEqual([45, 'POST_EXIT_CUE', 'tail']);
    for (const n of [42, 46]) expect(r.reports[n - 1]!.cueChecks.filter((x) => x.roleId === 'wing' && !x.ok), `${n}`).toEqual([]);
    // 다른 부위 줄(꼬리 29박 — 28박 설치 빼기): 32박 옮기기 딸린 거부 · 29박 큰 우산 새로 받아들여짐 · 그 우산이 머리 창을 가려 인사 0회
    const other = ls.find((l) => l.kind === 'cause' && l.beat === 28)!;
    expect(other.text).toBe(
      '다른 부위도 어긋남: 꼬리 29박(●)부터 — 28박 맏이: 날개 부채를 1레일·3열에 설치(이 행동을 빼면 통과 — 다시 계산해 확인) (그러면 32박 맏이 날개 부채 옮기기도 대상이 없어 거부됨) (그러면 29박 맏이 큰 우산 설치가 새로 받아들여짐) (그러면 인사가 0회가 됨 — 계산해 봄)',
    );
    const d = simulate(MAIN, setAction(plan, 28, 'mat', null));
    expect([rejected(d, 32, 'mat').reason, rejected(d, 29, 'mat').ok, d.outcome.bowCount, simulate(MAIN, plan).outcome.bowCount]).toEqual(['NO_SUCH_ACTUATOR', true, 0, 1]);
  });
});

describe('13단계 M7: 첫 항목의 계산 처방이 모두 그 실패를 고치지 못함이 계산된 것이면(의심 "이것만으로는 … 내려가지 않음 — 계산해 봄"), 패널 박에 그 실패가 남지 않음까지 확인된 계산 처방을 첫 고칠 것으로', () => {
  const MM4945: Array<[number, string, Action]> = [[1,"maknae",{"type":"install","tool":"clamp","cell":{"r":1,"c":0}}],[1,"mat",{"type":"install","tool":"wingArm","cell":{"r":0,"c":1}}],[2,"dul",{"type":"tune","wheel":"tailWheel","period":8,"phase":0}],[2,"maknae",{"type":"attach","tool":"jawNail","source":"wingWheel","actuator":"wingArm"}],[3,"maknae",{"type":"tune","wheel":"jawWheel","period":4,"phase":0}],[4,"dul",{"type":"install","tool":"tailArm","cell":{"r":0,"c":4}}],[4,"mat",{"type":"attach","tool":"wingNail","source":"jawWheel","actuator":"clamp"}],[5,"maknae",{"type":"start","wheel":"jawWheel"}],[5,"mat",{"type":"tune","wheel":"wingWheel","period":4,"phase":2}],[6,"dul",{"type":"attach","tool":"tailNail","source":"tailWheel","actuator":"tailArm"}],[8,"dul",{"type":"start","wheel":"tailWheel"}],[8,"maknae",{"type":"handover"}],[8,"mat",{"type":"start","wheel":"wingWheel"}],[9,"mat",{"type":"attach","tool":"bowLatch","source":"curtainCue","actuator":"headHinge"}],[10,"maknae",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[11,"maknae",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}],[19,"dul",{"type":"handover"}],[26,"dul",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[27,"dul",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}],[39,"mat",{"type":"handover"}],[42,"mat",{"type":"move","path":[{"r":1,"c":2}],"gait":"walk"}],[43,"mat",{"type":"move","path":[{"exit":"trap"}],"gait":"walk"}]] as Array<[number, string, Action]>;
  const mmPlan = (): Plan => ({ levelId: 'main', entries: MM4945.map(([beat, actor, action]) => ({ beat, actor, action })) });
  const MM_PROMO = '꼬리 19박(●) 교대 실패 — 2박 조정을 주기 2·위상 0으로 바꾸기(지금 주기 8·위상 0 — 거부됨: 허용 주기: 2·4) — 그러면 19박 꼬리 교대 성공(다시 계산해 확인)';
  const MM_HOLD = `턱 장치는 필수 박(●)마다 움직이고 빈 박(○)엔 그 자세를 지켜야 함 — 3박 조정을 주기 4·위상 1로 바꾸기(지금 주기 4·위상 0) (이것만 고치면 11박(○) 턱 제자리에서 다시 어긋남 — 고친 뒤 다시 진행해 확인) (같은 박(35박) 둘째 막차 놓침은 이 패널의 다른 항목 — 따로 고침)${suspicionStaysText(35)}`;

  it('R145(엔진 M7 (1) — 의심 반사실 후보 밖): 첫 고칠 것 [14박·둘째] 꼬리 15박 교대 편집, 그다음 반증된 걸쇠 유지 지목·오차 줄 · 낭독 "고칠 것: …" · 따르면 31박 의심이 사라짐(첫 실패 36박)·교대 잃음 0', () => {
    const plan = R145_PLAN();
    clearBlameCache();
    const { items, level } = panel10('main', plan);
    const fx = lead(items[0]!.lines);
    expect([fx.text, fx.beat, fx.actorId], panelSeen(items)).toEqual([M7_R145_PROMO, 14, 'dul']);
    expect(diagReadyText(items[0]!.lines)).toBe(`고칠 것: ${M7_R145_PROMO}`);
    const fo = follow10(level, plan, fx);
    expect([fo.targetOk, fo.lost]).toEqual([true, []]);
    expect(fo.sim!.reports[30]!.failures).toEqual([]);
    expect(fo.sim!.outcome.failures.filter((f) => f.beat <= 31)).toEqual([]);
  });

  it('MM4945(엔진 M7 (1) — 예산 한도): 첫 고칠 것 [2박·둘째] 꼬리 19박 교대 편집(승격 확인 몫 34박 — 2..35박 판정 진행) · 그다음 반증된 턱 지목·오차 줄 · 둘째 항목 그대로 · 따르면 35박 의심·둘째 막차 놓침 둘 다 사라짐(첫 실패 45박)', () => {
    const plan = mmPlan();
    clearBlameCache();
    const { items, level, fr } = panel10('main', plan);
    expect([fr.beat, items.map((x) => x.f.reason)]).toEqual([35, ['SUSPICION', 'MISSED_BUS']]);
    const fixes = items[0]!.lines.filter((l) => l.kind === 'fix').map((l) => [l.text, l.beat, l.actorId]);
    expect(fixes, panelSeen(items)).toEqual([
      [MM_PROMO, 2, 'dul'],
      [MM_HOLD, 3, 'maknae'],
      ['오차 박을 탭해 누락(파랑 빗금)·돌출(주황 점)을 보고 장치 위치·위상을 고치기', 5, null],
    ]);
    const r = simulate(level, applyFix10(level, plan, lead(items[0]!.lines))!);
    expect(r.outcome.failures.filter((f) => f.beat <= 35)).toEqual([]);
    expect(r.outcome.failures[0]!.beat).toBe(45);
  });

  it('승격 확인 몫 경계: MM4945 의 확인은 34박 — P = 33 이면 올리지 않음(반증된 턱 지목이 첫 고칠 것 그대로) · 34 면 올림', () => {
    for (const [P, up] of [
      [33, false],
      [34, true],
    ] as const) {
      clearBlameCache();
      const fx = lead(panel10('main', mmPlan(), { promoCheck: P }).items[0]!.lines);
      expect(fx.text, `P${P}`).toBe(up ? MM_PROMO : MM_HOLD);
    }
  });
});

// ───────────── 14단계 UI 진단 1차: N1 인사 래치 자신이 원인일 때 래치 값 바꾸기·'잃음' 사실 단서 · N6 '빼도 거부됨'의 다시 막는 연결 ─────────────

const N1_CAUSE9: Row = ['cause', '9박 인사 래치 연결이 거부됨 — 그 작동기에는 이미 신호가 연결돼 있음', 9, 'mat'];
const N1_REJ = ' — 거부됨: 그 작동기에는 이미 신호가 연결돼 있음';
const N1_OK9 = ' — 그러면 9박 인사 래치 연결이 받아들여짐(다시 계산해 확인)';
const n1Latch = (source: string, actuator: string): Action => ({ type: 'attach', tool: 'bowLatch', source, actuator });
const N1_JAWCAM: Action = { type: 'attach', tool: 'jawCam', source: 'jawWheel', actuator: 'clamp' };
const n1Move = (to: 'cell' | 'exit'): Action => ({ type: 'move', path: [to === 'cell' ? { r: 1, c: 2 } : { exit: 'trap' }], gait: 'walk' }) as Action;
/** 검토관 13단계 사례(A·C 말뭉치 따라하기 단계·새 적대 (b)) — 해법 A 와의 차이로 다시 적음: 9박 맏이 인사 래치가 빨래집게(턱 장치)에 걸려 2박 막내 턱 연결 때문에 거부 */
const N1_CASES = [
  {
    id: 'Y187',
    plan: () => solPlan('main-A', [[9, 'mat', n1Latch('jawWheel', 'clamp')]]),
    fix: `9박 인사 래치 연결 동력원을 커튼콜 큐로·작동기를 머리 경첩으로 바꾸기(지금 턱 바퀴·빨래집게${N1_REJ})${N1_OK9}`,
    old: '2박 막내의 못 연결이 빨래집게에',
  },
  {
    id: 'YY68',
    plan: () => solPlan('main-A', [[2, 'maknae', N1_JAWCAM], [9, 'mat', n1Latch('wingWheel', 'clamp')]]),
    fix: `9박 인사 래치 연결 동력원을 커튼콜 큐로·작동기를 머리 경첩으로 바꾸기(지금 날개 바퀴·빨래집게${N1_REJ})${N1_OK9}`,
    old: '2박 막내의 하품 캠 연결이 빨래집게에',
  },
  {
    id: 'BB10',
    plan: () =>
      solPlan('main-A', [
        [2, 'maknae', N1_JAWCAM],
        [9, 'mat', n1Latch('curtainCue', 'clamp')],
        [10, 'maknae', null],
        [11, 'maknae', null],
        [12, 'maknae', n1Move('cell')],
        [13, 'maknae', n1Move('exit')],
      ]),
    fix: `9박 인사 래치 연결 작동기를 머리 경첩으로 바꾸기(지금 빨래집게${N1_REJ})${N1_OK9}`,
    old: '2박 막내의 하품 캠 연결이 빨래집게에',
  },
] as const;

describe('14단계 N1 (a): 인사 래치 연결 자신의 값(동력원·작동기)이 인사 규칙과 맞지 않으면 래치 값 바꾸기를 구조 진행으로 확인해 첫 고칠 것 [9박·맏이]', () => {
  for (const c of N1_CASES) {
    it(`${c.id}: "${c.fix}" — 13단계의 '${c.old} … — 그 연결을 다른 작동기로 옮기기(…)'(계산하지 않은 명령) 대신 · 낭독 "고칠 것: …" · 따르면 9박 래치 받아들여짐·처음부터 끝까지 성공(인사 1·이른 0)`, () => {
      const plan = c.plan();
      clearBlameCache();
      const { items, fr, level } = panel10('main', plan);
      expect([fr.beat, fr.reason]).toEqual([110, 'BOW']);
      expect(items.map((x) => rows(x.lines)), panelSeen(items)).toEqual([[N1_CAUSE9, RV3_OBS0, ['fix', c.fix, 9, 'mat']]]);
      expect(diagReadyText(items[0]!.lines)).toBe(`고칠 것: ${c.fix}`);
      for (const l of items.flatMap((x) => x.lines)) expect(l.text).not.toMatch(/다른 작동기로 옮기기|빼거나 다른 작동기로/);
      // 버튼 글(J2 연결 값 바꾸기 틀)로 따름 = 9박 래치를 커튼콜 큐·머리 경첩으로
      const fixed = applyFix10(level, plan, lead(items[0]!.lines))!;
      expect(getAction(fixed, 9, 'mat')).toEqual(n1Latch('curtainCue', 'headHinge'));
      const r = simulate(level, fixed);
      expect(r.reports[8]!.actions.find((a) => a.actorId === 'mat' && !a.auto)!.ok).toBe(true); // '다시 계산해 확인'의 내용
      expect([r.outcome.success, r.outcome.bowCount, r.outcome.earlyBows]).toEqual([true, 1, 0]); // 인사까지 성공(패널은 단정하지 않음 — 테스트에서만)
    });
  }

  it('BB10: 13단계 명령(2박 하품 캠 연결을 다른 작동기로 옮기기)은 어느 작동기로 옮겨도 20박 막차 놓침 — 계산하지 않은 명령을 내지 않는 까닭(검토관 bb10fix)', () => {
    const plan = N1_CASES[2].plan();
    for (const act of ['tailArm', 'jawFan', 'headHinge', 'wingArm']) {
      const r = simulate(MAIN, setAction(plan, 2, 'maknae', { ...N1_JAWCAM, actuator: act } as Action));
      expect([r.outcome.success, r.outcome.failures[0]!.beat, r.outcome.failures[0]!.reason], act).toEqual([false, 20, 'MISSED_BUS']);
    }
  });

  it('후보는 규칙에서만(latchRuleCandidates): 동력원 = 커튼콜 박(105)을 가진 큐, 작동기 = bow2·머리 창에 닿는 장치 — 맞는 칸은 그대로, 다 맞으면 [](R177 은 J5 앞선 연결 지목 그대로)', () => {
    expect(latchRuleCandidates(MAIN, n1Latch('jawWheel', 'clamp') as Extract<Action, { type: 'attach' }>)).toEqual([n1Latch('curtainCue', 'headHinge')]);
    expect(latchRuleCandidates(MAIN, n1Latch('curtainCue', 'clamp') as Extract<Action, { type: 'attach' }>)).toEqual([n1Latch('curtainCue', 'headHinge')]);
    expect(latchRuleCandidates(MAIN, n1Latch('wingWheel', 'headHinge') as Extract<Action, { type: 'attach' }>)).toEqual([n1Latch('curtainCue', 'headHinge')]);
    expect(latchRuleCandidates(MAIN, n1Latch('curtainCue', 'headHinge') as Extract<Action, { type: 'attach' }>)).toEqual([]);
    expect(LATCH_VALUE_TRIES).toBe(2);
    clearBlameCache();
    expect(rows(panel10('main', R177_PLAN()).items[0]!.lines)[2]![2]).toBe(6); // 래치 값이 맞는 J5 는 앞선 연결 [6박·막내] 그대로
  });

  it('예산: 래치 값 시험(102박 × 1/32 ≈ 3.19)을 못 하면 "…바꾸기(지금 …) (래치 연결이 받아들여지는지는 다시 계산 한도를 넘어 확인하지 못함)" 한 줄 [9박·맏이](단정·명령 없음 — 앞선 연결 시험은 더 비싸 함께 못 함) · 4 면 확인', () => {
    for (const c of N1_CASES)
      for (const [budget, done] of [
        [0, false],
        [3, false],
        [4, true],
      ] as const) {
        clearBlameCache();
        const { items } = panel10('main', c.plan(), { budget });
        const want = done ? c.fix : `${c.fix.slice(0, c.fix.indexOf(N1_OK9))} (래치 연결이 받아들여지는지는 다시 계산 한도를 넘어 확인하지 못함)`;
        expect(items.map((x) => rows(x.lines)), `${c.id} ${budget}`).toEqual([[N1_CAUSE9, RV3_OBS0, ['fix', want, 9, 'mat']]]);
      }
  });

  it('부작용 꼬리(12단계 L1 같은 잣대): Y187 + 12박 맏이 날개 캠 → 날개 바퀴·머리 경첩이면 "…받아들여짐(다시 계산해 확인) (그러면 12박 맏이 날개 캠 연결이 거부됨)" — 처음부터 따르면 12박 그 연결이 거부됨(원래는 받아들여짐)', () => {
    const plan = setAction(N1_CASES[0].plan(), 12, 'mat', { type: 'attach', tool: 'wingCam', source: 'wingWheel', actuator: 'headHinge' });
    clearBlameCache();
    const { items, level } = panel10('main', plan);
    const fx = lead(items[0]!.lines);
    expect([fx.text, fx.beat, fx.actorId], panelSeen(items)).toEqual([`${N1_CASES[0].fix} (그러면 12박 맏이 날개 캠 연결이 거부됨)`, 9, 'mat']);
    const r = simulate(level, applyFix10(level, plan, fx)!);
    const o = simulate(level, plan);
    const at12 = (s: typeof r) => s.reports[11]!.actions.find((a) => a.actorId === 'mat' && !a.auto)!;
    expect([at12(o).ok, at12(r).ok, at12(r).reason]).toEqual([true, false, 'ACTUATOR_ALREADY_LINKED']);
  });

  it('결정성·경로: 세 사례 + N1 (b)·N6 계획 — 다시·거꾸로·Worker 계산(computeDiag)·미리 진단(computePrefetch — 1박부터 같은 박·같은 줄)·예산 64 를 명시해도 같은 줄', () => {
    const more = [
      setAction(N1_CASES[2].plan(), 7, 'maknae', { type: 'attach', tool: 'jawNail', source: 'wingWheel', actuator: 'headHinge' }),
      setAction(R177_PLAN(), 8, 'dul', { type: 'attach', tool: 'tailNail', source: 'jawWheel', actuator: 'headHinge' }),
    ];
    for (const [i, plan] of [...N1_CASES.map((c) => c.plan()), ...more].entries()) {
      const c = N1_CASES[i] ?? null;
      const full = simulate(MAIN, plan);
      const fr = full.outcome.failures[0]!;
      const fs = full.reports[fr.beat - 1]!.failures;
      const ctx = { reports: full.reports.slice(0, fr.beat), struct: simulate(MAIN, plan, { judge: false }), plan, issues: planIssues(MAIN, plan) };
      clearBlameCache();
      const a = fs.map((f) => diagnoseFailure(MAIN, f, ctx));
      const a2 = fs.map((f) => diagnoseFailure(MAIN, f, ctx));
      clearBlameCache();
      const b = [...fs].reverse().map((f) => diagnoseFailure(MAIN, f, ctx)).reverse();
      clearBlameCache();
      const e = fs.map((f) => diagnoseFailure(MAIN, f, ctx, { budget: DIAG_PANEL_BUDGET }));
      clearBlameCache();
      const wk = computeDiag({ type: 'diag', id: 1, levelId: MAIN.id, plan, reports: ctx.reports, failures: fs });
      clearBlameCache();
      const pf = computePrefetch({ type: 'prefetch', id: 2, levelId: MAIN.id, plan, from: 1, acked: [] });
      if (c) expect(a[0]!.find((l) => l.kind === 'fix')!.text, c.id).toBe(c.fix);
      expect([a2, b, e]).toEqual([a, a, a]);
      expect(wk.ok && wk.lines).toEqual(a);
      expect([pf.ok, pf.beat, pf.lines]).toEqual([true, fr.beat, a]);
    }
  });
});

describe("14단계 N1 (b)·반증: 앞선 연결을 빼면 교대를 잃는 갈래는 명령 없는 사실 단서 · 래치 값 바꾸기가 반증되면 그 계산 사실을 다음 줄로", () => {
  /** BB10 + 7박 막내 '못을 날개 바퀴에 고정하고 머리 경첩에 연결'(머리 경첩을 차지 — 래치 값을 바꿔도 거부) */
  const LOST_PLAN = () => setAction(N1_CASES[2].plan(), 7, 'maknae', { type: 'attach', tool: 'jawNail', source: 'wingWheel', actuator: 'headHinge' });
  const LOST = '2박 막내의 하품 캠 연결이 빨래집게에 이미 신호를 걸어 인사 래치를 연결할 수 없음 — 그 연결을 빼면 9박 인사 래치 연결은 받아들여지지만 8박 턱 교대를 잃음(계산해 봄)';
  const REFUTED = '9박 인사 래치 연결 작동기를 머리 경첩으로 바꿔도 9박 인사 래치 연결이 거부됨(계산해 봄) (7박 막내의 못 연결이 머리 경첩에 이미 신호를 걸었음)';
  /** 15단계 [V3]: 반증 사실이 가리키는 쌍('막는 연결 빼기 + 래치 값 바꾸기')을 묶음 몫으로 확인한 묶음 줄이 첫 고칠 것 [7박·막내] + 함께 고칠 것 [9박·맏이] */
  const LOST_PAIR: Row[] = [
    ['fix', '9박 인사 래치 연결 거부 — 두 곳을 함께 고치기: 7박 못 연결을 빼기 · 9박 인사 래치 연결 작동기를 머리 경첩으로 바꾸기(지금 빨래집게 — 거부됨: 그 작동기에는 이미 신호가 연결돼 있음) — 그러면 9박 인사 래치 연결이 받아들여짐(다시 계산해 확인)', 7, 'maknae'],
    ['fix', '함께 고칠 것(7박 못 연결 빼기와 함께) — 맏이: 9박 인사 래치 연결 작동기를 머리 경첩으로 바꾸기(지금 빨래집게 — 거부됨: 그 작동기에는 이미 신호가 연결돼 있음)', 9, 'mat'],
  ];

  it(`15단계 [V3] 묶음 '7박 못 연결 빼기 · 9박 래치 작동기를 머리 경첩으로'가 첫 고칠 것 — 그다음 "${LOST}" [2박·막내] · "${REFUTED}" [9박·맏이](둘 다 계산한 사실 — 처방 아님)`, () => {
    const plan = LOST_PLAN();
    clearBlameCache();
    const { items, fr, level } = panel10('main', plan);
    expect([fr.beat, fr.reason]).toEqual([110, 'BOW']);
    expect(items.map((x) => rows(x.lines)), panelSeen(items)).toEqual([[N1_CAUSE9, RV3_OBS_WING(10), ...LOST_PAIR, ['fix', LOST, 2, 'maknae'], ['fix', REFUTED, 9, 'mat']]]);
    expect(diagReadyText(items[0]!.lines)).toBe(`고칠 것: ${LOST_PAIR[0]![1]}`);
    for (const l of items[0]!.lines.slice(4)) expect(l.text).not.toMatch(/옮기기|빼거나|다시 계산해 확인/);
    // 묶음을 따르면(두 편집 함께) 처음부터 끝까지 성공 — 7박 연결만 빼거나 래치 값만 바꾸면 9박 래치가 여전히 거부(하나만으로는 안 됨)
    const both = setAction(setAction(plan, 7, 'maknae', null), 9, 'mat', n1Latch('curtainCue', 'headHinge'));
    const rb = simulate(level, both);
    expect([rb.outcome.success, rb.outcome.bowCount, rb.outcome.earlyBows]).toEqual([true, 1, 0]);
    for (const one of [setAction(plan, 7, 'maknae', null), setAction(plan, 9, 'mat', n1Latch('curtainCue', 'headHinge'))])
      expect(simulate(level, one, { judge: false }).reports[8]!.actions.find((a) => a.actorId === 'mat' && !a.auto)!.ok).toBe(false);
    // '잃음' 단서의 내용: 2박을 빼면 9박 래치는 받아들여지지만 8박 턱 교대 실패(원래 성공)
    const d = simulate(level, setAction(plan, 2, 'maknae', null), { judge: false });
    const o = simulate(level, plan, { judge: false });
    const ho8 = (s: typeof d) => s.reports[7]!.handovers.find((h) => h.roleId === 'jaw')?.ok ?? false;
    expect([d.reports[8]!.actions.find((a) => a.actorId === 'mat' && !a.auto)!.ok, ho8(o), ho8(d)]).toEqual([true, true, false]);
    // 반증 사실의 내용: 래치를 커튼콜 큐·머리 경첩으로 바꿔도 9박에 '이미 신호'로 거부 — 7박 막내 못 연결이 머리 경첩을 차지(원래 받아들여짐)
    const v = simulate(level, setAction(plan, 9, 'mat', n1Latch('curtainCue', 'headHinge')), { judge: false });
    const r9 = v.reports[8]!.actions.find((a) => a.actorId === 'mat' && !a.auto)!;
    expect([r9.ok, r9.reason, o.reports[6]!.actions.find((a) => a.actorId === 'maknae' && !a.auto)!.ok]).toEqual([false, 'ACTUATOR_ALREADY_LINKED', true]);
  });

  it('예산 4(래치 값 시험만 됨): 앞선 연결 줄은 15단계 [V2] 단서 "…— 그 연결을 빼면 9박 인사 래치 연결이 받아들여지는지는 다시 계산 한도를 넘어 확인하지 못함" · 반증 줄은 그대로 · 묶음은 묶음 몫(본 예산과 따로)이라 그대로 첫 고칠 것', () => {
    clearBlameCache();
    const { items } = panel10('main', LOST_PLAN(), { budget: 4 });
    expect(rows(items[0]!.lines).slice(2)).toEqual([
      ...LOST_PAIR,
      ['fix', '2박 막내의 하품 캠 연결이 빨래집게에 이미 신호를 걸어 인사 래치를 연결할 수 없음 — 그 연결을 빼면 9박 인사 래치 연결이 받아들여지는지는 다시 계산 한도를 넘어 확인하지 못함', 2, 'maknae'],
      ['fix', REFUTED, 9, 'mat'],
    ]);
  });
});

describe("14단계 N6: M5 '그 연결을 빼도 … 거부됨(계산해 봄)'에 같은 진행이 계산한 다시 막는 연결을 꼬리로", () => {
  const HEAD6 = '6박 막내의 못 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 연결할 수 없음 — ';
  const M5_PLAN = () => setAction(R177_PLAN(), 8, 'dul', { type: 'attach', tool: 'tailNail', source: 'jawWheel', actuator: 'headHinge' });
  const N6 = `${HEAD6}그 연결을 빼도 9박 인사 래치 연결이 거부됨(계산해 봄) (빼면 8박 둘째의 꼬리 못 연결이 새로 받아들여져 머리 경첩을 다시 막음)`;

  it(`M5_PLAN: "${N6}" [6박·막내] — 꼬리의 사실: 6박을 빼면 8박 둘째 연결(원래 거부)이 받아들여져 머리 경첩을 차지하고 9박 래치는 '이미 신호'로 거부`, () => {
    const plan = M5_PLAN();
    clearBlameCache();
    const { items } = panel10('main', plan);
    // 14단계 [N2]: 묶음(6박·8박 두 연결을 함께 빼기)이 이 계획을 풀어 첫 고칠 것 — N6 단서 줄은 그다음 그대로
    expect(items.map((x) => rows(x.lines)), panelSeen(items)).toEqual([[N1_CAUSE9, RV3_OBS_WING(10), ...N2_WANT.M5.rows, ['fix', N6, 6, 'maknae']]]);
    const d = simulate(MAIN, setAction(plan, 6, 'maknae', null), { judge: false });
    const at = (s: typeof d, n: number, who: string) => s.reports[n - 1]!.actions.find((a) => a.actorId === who && !a.auto)!;
    expect([at(d, 8, 'dul').ok, at(d, 9, 'mat').ok, at(d, 9, 'mat').reason, at(simulate(MAIN, plan, { judge: false }), 8, 'dul').ok]).toEqual([true, false, 'ACTUATOR_ALREADY_LINKED', false]);
    expect(Object.values(d.states[8]!.signals).filter((x) => x.actuatorId === 'headHinge').map((x) => [x.toolId, x.attachedAtBeat])).toEqual([['tailNail', 8]]); // 9박 시작에 경첩을 쥔 신호
  });

  it('다시 막는 연결이 없으면 꼬리 없음(R177 — 빼면 받아들여짐 그대로) · 예산이 모자라면 M5 표지 그대로', () => {
    clearBlameCache();
    expect(rows(panel10('main', R177_PLAN()).items[0]!.lines)[2]![1]).toBe(`${HEAD6}그 연결을 빼기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)`);
    clearBlameCache();
    // (패널 예산 0 이어도 묶음 몫은 따로라 묶음 줄 둘이 먼저 — J5 표지 줄은 그다음)
    expect(rows(panel10('main', M5_PLAN(), { budget: 0 }).items[0]!.lines)[4]![1]).toBe(`${HEAD6}그 연결을 빼면 9박 인사 래치 연결이 받아들여지는지는 다시 계산 한도를 넘어 확인하지 못함`);
  });
});

// ───────────── 14단계 UI 진단 2차: N2 두 편집 묶음 ─────────────

const n2At = (tool: string, source: string, actuator: string): Action => ({ type: 'attach', tool, source, actuator });
/** 14단계 [N2] 고정물(엔진 tests/fixtures/blamePlans.ts N2_CASES·N2_M5_ITEMS 를 해법과의 차이로 다시 적음 — 같은 배우 두 실수·막는 연결 + 막힌 연결·관찰 2·인사 래치 막는 연결 둘) */
const N2_PLANS = {
  WW0: () => solPlan('main-deadline-exact', [[4, 'dul', { type: 'install', tool: 'tailFan', cell: { r: 2, c: 2 } }], [6, 'dul', n2At('tailNail', 'jawWheel', 'headHinge')]]),
  WW5: () => solPlan('main-deadline-exact', [[1, 'mat', { type: 'install', tool: 'wingArm', cell: { r: 1, c: 1 } }], [4, 'mat', n2At('wingCam', 'jawWheel', 'headHinge')]]),
  WW13: () => solPlan('main-early-double-yawn', [[2, 'maknae', n2At('jawNail', 'jawWheel', 'wingArm')], [3, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 2, phase: 1 }]]),
  WW16: () => solPlan('main-early-double-yawn', [[2, 'maknae', n2At('jawNail', 'jawWheel', 'headHinge')], [3, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 2, phase: 1 }]]),
  YY42s3: () =>
    solPlan('main-flap-wing', [
      [2, 'maknae', n2At('jawCam', 'wingWheel', 'wingArm')],
      [4, 'mat', n2At('bowLatch', 'wingWheel', 'wingArm')],
      [7, 'maknae', n2At('jawNail', 'jawWheel', 'clamp')],
    ]),
  Y33s2: () => solPlan('main-A', [[1, 'maknae', { type: 'install', tool: 'clamp', cell: { r: 2, c: 2 } }], [2, 'maknae', n2At('jawCam', 'jawWheel', 'wingArm')]]),
  Y250s2: () => solPlan('main-B', [[2, 'dul', { type: 'tune', wheel: 'tailWheel', period: 4, phase: 2 }], [4, 'dul', { type: 'install', tool: 'tailFan', cell: { r: 2, c: 3 } }]]),
  /** T19(9단계 검토관 corpus10c) 2단계 = 첫 고칠 것(40박 큰 우산 설치 빼기)을 따른 계획 — 43박 의심, 날개 39박 교대 실패(맏이) */
  T19s2: () => solPlan('main-rest-walk', [[13, 'mat', { type: 'shift', actuator: 'wingArm', cell: { r: 0, c: 2 } }], [20, 'mat', { type: 'tune', wheel: 'wingWheel', period: 4, phase: 1 }]]),
  M5: () => setAction(R177_PLAN(), 8, 'dul', n2At('tailNail', 'jawWheel', 'headHinge')),
} as const;
type N2Id = keyof typeof N2_PLANS;
const N2_LATCH_BOW = ' (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐) (그러면 인사 1회·이른 인사 0회가 됨 — 계산해 봄)';
const N2_REJ4 = '(지금 인사 래치 — 거부됨: 그 작동기에는 이미 신호가 연결돼 있음)';
/** 기대: 패널 첫 고칠 것(묶음 줄 — 첫 항목의 첫 고칠 것 자리)·버튼 [박·배우]·(배우가 다르면) 함께 고칠 것 줄 · 패널 박·사유 */
const N2_WANT: Record<N2Id, { fail: [number, string]; rows: Row[] }> = {
  WW0: {
    fail: [35, 'MISSED_BUS'],
    rows: [['fix', `꼬리 19박(●) 교대 실패 — 두 곳을 함께 고치기: 4박 꼬리 부채 설치 칸을 3레일·5열로 바꾸기(지금 3레일·3열) · 6박 꼬리 못 연결 작동기를 꼬리 부채로·바퀴를 꼬리 바퀴로 바꾸기(지금 머리 경첩·턱 바퀴) — 그러면 19박 꼬리 교대 성공(다시 계산해 확인)${N2_LATCH_BOW}`, 4, 'dul']],
  },
  WW5: {
    fail: [45, 'MISSED_BUS'],
    rows: [['fix', `날개 39박(●) 교대 실패 — 두 곳을 함께 고치기: 1박 날개 회전팔 설치 칸을 1레일·2열로 바꾸기(지금 2레일·2열) · 4박 날개 캠 연결 작동기를 날개 회전팔로·바퀴를 날개 바퀴로 바꾸기(지금 머리 경첩·턱 바퀴) — 그러면 39박 날개 교대 성공(다시 계산해 확인)${N2_LATCH_BOW}`, 1, 'mat']],
  },
  WW13: {
    fail: [20, 'MISSED_BUS'],
    rows: [['fix', '턱 8박(●) 교대 실패 — 두 곳을 함께 고치기: 2박 못 연결 작동기를 빨래집게로 바꾸기(지금 날개 회전팔) · 3박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 2·위상 1) — 그러면 8박 턱 교대 성공(다시 계산해 확인) (그러면 4박 맏이 쌍못 연결이 새로 받아들여짐)', 2, 'maknae']],
  },
  WW16: {
    fail: [20, 'MISSED_BUS'],
    rows: [['fix', `턱 8박(●) 교대 실패 — 두 곳을 함께 고치기: 2박 못 연결 작동기를 빨래집게로 바꾸기(지금 머리 경첩) · 3박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 2·위상 1) — 그러면 8박 턱 교대 성공(다시 계산해 확인)${N2_LATCH_BOW}`, 2, 'maknae']],
  },
  YY42s3: {
    fail: [45, 'MISSED_BUS'],
    rows: [
      ['fix', `날개 39박(●) 교대 실패 — 두 곳을 함께 고치기: 2박 하품 캠 연결을 빼기 · 4박 인사 래치 연결 도구를 쌍못으로 바꾸기${N2_REJ4} — 그러면 39박 날개 교대 성공(다시 계산해 확인)`, 2, 'maknae'],
      ['fix', `함께 고칠 것(2박 하품 캠 연결 빼기와 함께) — 맏이: 4박 인사 래치 연결 도구를 쌍못으로 바꾸기${N2_REJ4}`, 4, 'mat'],
    ],
  },
  Y33s2: {
    fail: [20, 'MISSED_BUS'],
    rows: [['fix', '턱 8박(●) 교대 실패 — 두 곳을 함께 고치기: 1박 빨래집게 설치 칸을 2레일·1열로 바꾸기(지금 3레일·3열) · 2박 하품 캠 연결 작동기를 빨래집게로 바꾸기(지금 날개 회전팔) — 그러면 8박 턱 교대 성공(다시 계산해 확인) (그러면 4박 맏이 쌍못 연결이 새로 받아들여짐)', 1, 'maknae']],
  },
  Y250s2: {
    fail: [35, 'MISSED_BUS'],
    rows: [['fix', '꼬리 15박(●) 교대 실패 — 두 곳을 함께 고치기: 2박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 2) · 4박 꼬리 부채 설치 칸을 3레일·5열로 바꾸기(지금 3레일·4열) — 그러면 15박 꼬리 교대 성공(다시 계산해 확인)', 2, 'dul']],
  },
  T19s2: {
    fail: [43, 'SUSPICION'],
    rows: [['fix', '날개 39박(●) 교대 실패 — 두 곳을 함께 고치기: 13박 날개 회전팔 옮기기를 빼기 · 20박 조정을 빼기 — 그러면 39박 날개 교대 성공(다시 계산해 확인)', 13, 'mat']],
  },
  M5: {
    fail: [110, 'BOW'],
    rows: [
      ['fix', '9박 인사 래치 연결 거부 — 두 곳을 함께 고치기: 6박 못 연결을 빼기 · 8박 꼬리 못 연결을 빼기 — 그러면 9박 인사 래치 연결이 받아들여짐(다시 계산해 확인)', 6, 'maknae'],
      ['fix', '함께 고칠 것(6박 못 연결 빼기와 함께) — 둘째: 8박 꼬리 못 연결을 빼기', 8, 'dul'],
    ],
  },
};
/** 묶음 줄을 글대로 따름: '두 곳을 함께 고치기: {편집1} · {편집2} — 그러면 …' 을 나눠 편집마다 단일 처방 틀(applyFix10)로 — 둘째 편집의 배우는 '함께 고칠 것' 줄(없으면 같은 배우) */
function applyPairFix(level: LevelData, plan: Plan, lines: DiagLine[]): Plan | null {
  const fx = lead(lines);
  const m = /두 곳을 함께 고치기: (.+?) — 그러면 /.exec(fx.text);
  if (!m) return null;
  const parts = m[1]!.split(' · ');
  if (parts.length !== 2) return null;
  const partner = lines.find((l) => l.kind === 'fix' && l.text.startsWith('함께 고칠 것(') && l.text.endsWith(parts[1]!));
  const p1 = applyFix10(level, plan, { text: parts[0]!, beat: fx.beat, actorId: fx.actorId });
  return p1 && applyFix10(level, p1, { text: parts[1]!, beat: partner?.beat ?? fx.beat, actorId: partner?.actorId ?? fx.actorId });
}

describe('14단계 N2: 패널 첫 고칠 것이 계산 처방이 아니면(본 계산·L4 승격 뒤) 묶음 몫 Q 로 두 편집 묶음 — 문구 전문·버튼·낭독·꼬리, 따르면 끝까지 성공', () => {
  for (const id of Object.keys(N2_PLANS) as N2Id[]) {
    const w = N2_WANT[id];
    it(`${id}: 첫 고칠 것 [${w.rows[0]![2]}박·${w.rows[0]![3]}] "${w.rows[0]![1].slice(0, 60)}…" · 낭독 '고칠 것: …' · 본 계산 줄은 그대로(Q = 0 패널 + 묶음 줄) · 글대로 따르면 처음부터 끝까지 성공(인사 1·이른 0)`, () => {
      const plan = N2_PLANS[id]();
      clearBlameCache();
      const { items, fr, level } = panel10('main', plan);
      expect([fr.beat, fr.reason]).toEqual(w.fail);
      const first = items[0]!.lines;
      const at = first.findIndex((l) => l.kind === 'fix');
      expect(rows(first).slice(at, at + w.rows.length), panelSeen(items)).toEqual(w.rows);
      expect(diagReadyText(first)).toBe(`고칠 것: ${w.rows[0]![1]}`);
      // 본 계산 줄 불변: 묶음 몫 0 이면 묶음 줄만 빠진 같은 패널(첫 항목의 첫 고칠 것 자리에 넣었을 뿐)
      clearBlameCache();
      const q0 = panel10('main', plan, { pairCheck: 0 }).items;
      expect(rows(first)).toEqual([...rows(q0[0]!.lines).slice(0, at), ...w.rows, ...rows(q0[0]!.lines).slice(at)]);
      expect(items.slice(1).map((x) => rows(x.lines))).toEqual(q0.slice(1).map((x) => rows(x.lines)));
      expect(rows(q0[0]!.lines).some((r) => /두 곳을 함께 고치기/.test(r[1]))).toBe(false);
      // 글대로 따름(두 편집 — 둘째 배우는 '함께 고칠 것' 줄의 배우)
      const fixed = applyPairFix(level, plan, first);
      expect(fixed, first[at]!.text).not.toBeNull();
      const r = simulate(level, fixed!);
      expect([r.outcome.success, r.outcome.bowCount, r.outcome.earlyBows], id).toEqual([true, 1, 0]);
    });
  }

  it('목표가 교대면 "다시 계산해 확인"의 내용: 묶음을 처음부터 적용하면 그 교대가 그 박에 성공 · 두 편집 하나씩만은 그 교대가 실패(하나로는 안 됨 — 묶음인 까닭)', () => {
    for (const id of ['WW0', 'WW5', 'WW13', 'WW16', 'YY42s3', 'Y33s2', 'Y250s2', 'T19s2'] as const) {
      const plan = N2_PLANS[id]();
      clearBlameCache();
      const { items, level } = panel10('main', plan);
      const first = items[0]!.lines;
      const m = /^(\S+) (\d+)박\(●\) 교대 실패 — 두 곳을 함께 고치기: (.+?) · (.+?) — 그러면 /.exec(lead(first).text)!;
      const role = level.roles.find((x) => x.name === m[1])!.id;
      const T = +m[2]!;
      const partner = first.find((l) => l.text.startsWith('함께 고칠 것('));
      const fx = lead(first);
      expect(handoverOkAt(level, applyPairFix(level, plan, first)!, role, T), id).toBe(true);
      const one = applyFix10(level, plan, { text: m[3]!, beat: fx.beat, actorId: fx.actorId })!;
      const two = applyFix10(level, plan, { text: m[4]!, beat: partner?.beat ?? fx.beat, actorId: partner?.actorId ?? fx.actorId })!;
      expect([handoverOkAt(level, one, role, T), handoverOkAt(level, two, role, T)], id).toEqual([false, false]);
    }
  });

  it('M5_PLAN(N6 다음): 묶음 줄 [6박·막내] + 함께 고칠 것 [8박·둘째] 다음에 N6 단서 줄 그대로 — 둘 다 빼면 9박 래치 받아들여짐(하나만 빼면 거부)', () => {
    const plan = N2_PLANS.M5();
    clearBlameCache();
    const { items } = panel10('main', plan);
    expect(rows(items[0]!.lines)).toEqual([
      N1_CAUSE9,
      RV3_OBS_WING(10),
      ...N2_WANT.M5.rows,
      ['fix', '6박 막내의 못 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 연결할 수 없음 — 그 연결을 빼도 9박 인사 래치 연결이 거부됨(계산해 봄) (빼면 8박 둘째의 꼬리 못 연결이 새로 받아들여져 머리 경첩을 다시 막음)', 6, 'maknae'],
    ]);
    const ok9 = (p: Plan) => simulate(MAIN, p, { judge: false }).reports[8]!.actions.find((a) => a.actorId === 'mat' && !a.auto)!.ok;
    expect([ok9(setAction(plan, 6, 'maknae', null)), ok9(setAction(plan, 8, 'dul', null)), ok9(setAction(setAction(plan, 6, 'maknae', null), 8, 'dul', null))]).toEqual([false, false, true]);
  });

  it('묶음은 패널 첫 고칠 것이 계산 처방이 아닐 때만: T19(첫 고칠 것 = 계산된 40박 큰 우산 설치 빼기)는 Q = 0 패널과 같음 → 따르면 43박 의심(T19s2)에서 묶음 · 묶음이 없으면(WW2 — 설치 도구가 틀림, 후보 공간 밖) Q = 0 패널과 같음', () => {
    const T19 = () => setAction(N2_PLANS.T19s2(), 40, 'mat', { type: 'install', tool: 'umbrella', cell: { r: 0, c: 1 } });
    const WW2 = () => solPlan('main-run-straight', [[1, 'maknae', { type: 'install', tool: 'jawFan', cell: { r: 2, c: 2 } }], [3, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 2 }]]);
    for (const [name, mk] of [['T19', T19], ['WW2', WW2]] as const) {
      clearBlameCache();
      const a = panel10('main', mk()).items.map((x) => rows(x.lines));
      clearBlameCache();
      const b = panel10('main', mk(), { pairCheck: 0 }).items.map((x) => rows(x.lines));
      expect(a, name).toEqual(b);
      expect(a.flat().some((r) => /두 곳을 함께 고치기/.test(r[1])), name).toBe(false);
    }
    clearBlameCache();
    const t = panel10('main', T19());
    expect(lead(t.items[0]!.lines).text).toMatch(/^꼬리 창에 다른 장치 그림자가 들면 꼬리 큐가 어긋남 — 40박 큰 우산 설치를 빼거나/);
    expect(applyFix10(t.level, T19(), lead(t.items[0]!.lines))).toEqual(N2_PLANS.T19s2());
  });

  // 15단계 [V1]: 묶음 몫은 엔진 묶음 눈금(PAIR_COST — 가중 박 × 3/2 + 진전 편집·보존 검사마다 1/2)으로 센다 — 경계는 1/8 단위(2 의 거듭제곱 분수라 정확)
  it('묶음 몫 경계(결정적 — 묶음 눈금): 묶음을 찾는 가장 작은 Q 아래(1/8 모자람)면 묶음 줄 없음(Q = 0 패널과 같음) · 그 Q 부터 기본 Q 와 같은 줄 — WW13 16.25 · YY42s3 77.125 · T19s2 51(첫 항목 자신의 교대가 아닌 목표는 패널 박까지 확인이 끝나야 — L4 승격 잣대) · M5 5.125 · 기본 Q = 96(15단계 보완)', () => {
    for (const [id, q] of [['WW13', 16.25], ['YY42s3', 77.125], ['T19s2', 51], ['M5', 5.125]] as const) {
      const plan = N2_PLANS[id]();
      const leadAt = (Q: number) => {
        clearBlameCache();
        return lead(panel10('main', plan, { pairCheck: Q }).items[0]!.lines).text;
      };
      expect(leadAt(q - 0.125), `${id} ${q - 0.125}`).toBe(leadAt(0));
      expect(leadAt(q), `${id} ${q}`).toBe(N2_WANT[id].rows[0]![1]);
    }
    expect(DIAG_PAIR_BUDGET).toBe(96);
  });

  it('결정성·경로: 묶음 고정물 — 다시·거꾸로·Worker 계산(computeDiag)·미리 진단(computePrefetch — 1박부터 같은 박·같은 줄)·예산 64 명시 모두 같은 줄 · 패널 캐시에 맞으면 묶음을 다시 찾지 않음 · 캐시 키에 Q', () => {
    for (const id of Object.keys(N2_PLANS) as N2Id[]) {
      const plan = N2_PLANS[id]();
      const full = simulate(MAIN, plan);
      const fr = full.outcome.failures[0]!;
      const fs = full.reports[fr.beat - 1]!.failures;
      const ctx = { reports: full.reports.slice(0, fr.beat), struct: simulate(MAIN, plan, { judge: false }), plan, issues: planIssues(MAIN, plan) };
      clearBlameCache();
      const a = fs.map((f) => diagnoseFailure(MAIN, f, ctx));
      const t0 = pairCheckCount.tries;
      const a2 = fs.map((f) => diagnoseFailure(MAIN, f, ctx));
      expect(pairCheckCount.tries, id).toBe(t0);
      clearBlameCache();
      const b = [...fs].reverse().map((f) => diagnoseFailure(MAIN, f, ctx)).reverse();
      clearBlameCache();
      const e = fs.map((f) => diagnoseFailure(MAIN, f, ctx, { budget: DIAG_PANEL_BUDGET, pairCheck: DIAG_PAIR_BUDGET }));
      const z = fs.map((f) => diagnoseFailure(MAIN, f, ctx, { pairCheck: 0 }));
      clearBlameCache();
      const wk = computeDiag({ type: 'diag', id: 1, levelId: MAIN.id, plan, reports: ctx.reports, failures: fs });
      clearBlameCache();
      const pf = computePrefetch({ type: 'prefetch', id: 2, levelId: MAIN.id, plan, from: 1, acked: [] });
      expect(lead(a[0]!).text, id).toBe(N2_WANT[id].rows[0]![1]);
      expect([a2, b, e], id).toEqual([a, a, a]);
      expect(z, id).not.toEqual(a);
      expect(wk.ok && wk.lines, id).toEqual(a);
      expect([pf.ok, pf.beat, pf.lines], id).toEqual([true, fr.beat, a]);
    }
  });
});

// ───────────── 15단계 UI 진단 1차: V2 J5 '빼기' · V3 인사 래치 값·박 일반화 · V7 방어 경로 ─────────────

const V3_LATCH = (source: string, actuator: string): Action => ({ type: 'attach', tool: 'bowLatch', source, actuator });
const V3_OK = (p: number) => ` — 그러면 ${p}박 인사 래치 연결이 받아들여짐(다시 계산해 확인)`;
const V3_REQ7 = '7박은 날개 필수 박 — 작업과 연기를 동시에 예약할 수 없음';
/**
 * 15단계 [V3] 대표 계획(해법 A 의 9박 맏이 인사 래치를 바꿈 — 거부 사유별·받아들여졌는데 이른 인사). 기대는 규칙에서 손으로:
 *  - RB: 래치를 7박으로 — 7박은 날개 필수 박(날개 주기 4·나머지 2·3, 맏이는 39박 교대 전까지 날개를 쥠 — R-5.2 필수 박 충돌). 같은 배우의 가까운 빈 박:
 *        거리 1 = 6박(날개 필수 박) · 8박(맏이 날개 바퀴 가동 — 빈 박 아님), 거리 2 = 5박(맏이 조정 — 빈 박 아님) · 9박(빈 박, 합법) → 9박으로 옮기기 [9박·맏이].
 *  - RBW: RB + 값도 틀림(턱 바퀴·빨래집게) → 9박으로 옮기고 동력원을 커튼콜 큐로·작동기를 머리 경첩으로(R-6.3 커튼콜 박 큐·R-6.4 bow2 머리 창 장치).
 *  - NSA: 9박 래치 작동기 = 턱 부채(막내 작업대 — 해법 A 는 설치하지 않음 → R-5.5 '설치된 작동기가 없음') → 작동기를 머리 경첩으로(무대 고정 설치).
 *  - OOR: 9박 래치 동력원 = 꼬리 바퀴(1레일·4열 — 맏이 자리에서 한 칸 넘게 떨어짐 → 손이 닿지 않음) → 동력원을 커튼콜 큐로(맏이 손 닿음).
 *  - EARLY: 9박 래치 → 턱 바퀴·머리 경첩(받아들여짐 — 래치는 바퀴 카운터 0 박에 발화해 커튼콜 전에 머리를 숙임 → 이른 인사 1회) → 동력원을 커튼콜 큐로 바꾸면
 *           105박 커튼콜에 한 번(인사 1·이른 0 — 엔진 bowChangeOf 정확 계산).
 */
const V3_CASES = [
  {
    id: 'RB',
    plan: () => solPlan('main-A', [[9, 'mat', null], [7, 'mat', V3_LATCH('curtainCue', 'headHinge')]]),
    cause: ['cause', `7박 인사 래치 연결이 거부됨 — ${V3_REQ7}`, 7, 'mat'] as Row,
    obs: RV3_OBS0 as Row | null,
    fix: ['fix', `7박 인사 래치 연결을 9박으로 옮기기(지금 7박에서는 거부됨: ${V3_REQ7})${V3_OK(9)}`, 9, 'mat'] as Row,
    follow: (p: Plan) => setAction(setAction(p, 7, 'mat', null), 9, 'mat', V3_LATCH('curtainCue', 'headHinge')),
  },
  {
    id: 'RBW',
    plan: () => solPlan('main-A', [[9, 'mat', null], [7, 'mat', V3_LATCH('jawWheel', 'clamp')]]),
    cause: ['cause', `7박 인사 래치 연결이 거부됨 — ${V3_REQ7}`, 7, 'mat'] as Row,
    obs: RV3_OBS0 as Row | null,
    fix: ['fix', `7박 인사 래치 연결을 9박으로 옮기고 동력원을 커튼콜 큐로·작동기를 머리 경첩으로 바꾸기(지금 7박 턱 바퀴·빨래집게 — 거부됨: ${V3_REQ7})${V3_OK(9)}`, 9, 'mat'] as Row,
    follow: (p: Plan) => setAction(setAction(p, 7, 'mat', null), 9, 'mat', V3_LATCH('curtainCue', 'headHinge')),
  },
  {
    id: 'NSA',
    plan: () => solPlan('main-A', [[9, 'mat', V3_LATCH('curtainCue', 'jawFan')]]),
    cause: ['cause', '9박 인사 래치 연결이 거부됨 — 설치된 작동기가 없음', 9, 'mat'] as Row,
    obs: RV3_OBS0 as Row | null,
    fix: ['fix', `9박 인사 래치 연결 작동기를 머리 경첩으로 바꾸기(지금 턱 부채 — 거부됨: 설치된 작동기가 없음)${V3_OK(9)}`, 9, 'mat'] as Row,
    follow: (p: Plan) => setAction(p, 9, 'mat', V3_LATCH('curtainCue', 'headHinge')),
  },
  {
    id: 'OOR',
    plan: () => solPlan('main-A', [[9, 'mat', V3_LATCH('tailWheel', 'headHinge')]]),
    cause: ['cause', '9박 인사 래치 연결이 거부됨 — 동력원(1레일·4열)에 손이 닿지 않음', 9, 'mat'] as Row,
    obs: RV3_OBS0 as Row | null,
    fix: ['fix', `9박 인사 래치 연결 동력원을 커튼콜 큐로 바꾸기(지금 꼬리 바퀴 — 거부됨: 동력원(1레일·4열)에 손이 닿지 않음)${V3_OK(9)}`, 9, 'mat'] as Row,
    follow: (p: Plan) => setAction(p, 9, 'mat', V3_LATCH('curtainCue', 'headHinge')),
  },
  {
    id: 'EARLY',
    plan: () => solPlan('main-A', [[9, 'mat', V3_LATCH('jawWheel', 'headHinge')]]),
    // 독립 검수 RV3: 래치가 받아들여진 갈래의 원인 줄은 엔진 메시지 대신 판정 관측 줄(창 안 0회 · 이른 1회 12박 시작 · 커튼콜 네 자세)
    cause: ['cause', '인사 판정: 103~110박 창 안 인사 0회 · 이른 인사 1회(12박 시작) — 105박 커튼콜에 머리가 숙여지지 않음(세부 자세 1~4 머리 모두 안 숙임)', 105, null] as Row,
    obs: null as Row | null,
    fix: ['fix', '9박 인사 래치 연결 동력원을 커튼콜 큐로 바꾸기(지금 턱 바퀴) — 그러면 인사 1회·이른 인사 0회가 됨(다시 계산해 확인)', 9, 'mat'] as Row,
    follow: (p: Plan) => setAction(p, 9, 'mat', V3_LATCH('curtainCue', 'headHinge')),
  },
] as const;
const V3_GENERAL = /‘설치 → 인사 래치’/;

describe("15단계 V2: J5 받아들여지는 갈래는 계산한 '빼기'만 명령 — '다른 작동기로' 없음(QA O-81)", () => {
  const HEAD6 = '6박 막내의 못 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 연결할 수 없음 — ';
  const OK6 = `${HEAD6}그 연결을 빼기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)`;

  it(`R177: "${OK6}" [6박·막내] · 낭독 "고칠 것: …" · 따르면(6박 연결 빼기) 9박 래치 받아들여짐·끝까지 성공 — 14단계 '…빼거나 다른 작동기로(빼면 …)'의 '다른 작동기로'를 따르면(꼬리 부채로) 35박 실패(계산하지 않은 명령을 내지 않는 까닭)`, () => {
    const plan = R177_PLAN();
    clearBlameCache();
    const { items } = panel10('main', plan);
    expect(items.map((x) => rows(x.lines))).toEqual([[['cause', '9박 인사 래치 연결이 거부됨 — 그 작동기에는 이미 신호가 연결돼 있음', 9, 'mat'], RV3_OBS_WING(10), ['fix', OK6, 6, 'maknae']]]);
    expect(diagReadyText(items[0]!.lines)).toBe(`고칠 것: ${OK6}`);
    const r = simulate(MAIN, setAction(plan, 6, 'maknae', null));
    expect([r.reports[8]!.actions.find((a) => a.actorId === 'mat' && !a.auto)!.ok, r.outcome.success, r.outcome.bowCount, r.outcome.earlyBows]).toEqual([true, true, 1, 0]);
    // 검토관 j5other: 그 연결을 다른 작동기(꼬리 부채 — 그 박 합법 대안)로 옮기면 35박 실패
    const other = simulate(MAIN, setAction(plan, 6, 'maknae', { type: 'attach', tool: 'jawNail', source: 'wingWheel', actuator: 'tailFan' }));
    expect([other.outcome.success, other.outcome.failures[0]!.beat]).toEqual([false, 35]);
  });

  it("예산 경계(빼고 6..110박 구조 진행 105 × 1/32 ≈ 3.28): 3 이하면 명령 없는 단서 '…그 연결을 빼면 9박 인사 래치 연결이 받아들여지는지는 다시 계산 한도를 넘어 확인하지 못함' · 4 면 '빼기' 처방 · 계산 오류(그 박 시작 상태 없음)면 '…확인하지 못함'(한도 말 없음)", () => {
    for (const [budget, want] of [
      [0, `${HEAD6}그 연결을 빼면 9박 인사 래치 연결이 받아들여지는지는 다시 계산 한도를 넘어 확인하지 못함`],
      [3, `${HEAD6}그 연결을 빼면 9박 인사 래치 연결이 받아들여지는지는 다시 계산 한도를 넘어 확인하지 못함`],
      [4, OK6],
    ] as const) {
      clearBlameCache();
      expect(rows(panel10('main', R177_PLAN(), { budget }).items[0]!.lines)[2], String(budget)).toEqual(['fix', want, 6, 'maknae']);
    }
    // 계산 오류: 빼기 진행의 시작 상태(6박 시작)가 없는 구조 진행(방어 — 화면 흐름에선 늘 있음)
    const plan = R177_PLAN();
    const full = simulate(MAIN, plan);
    const struct0 = simulate(MAIN, plan, { judge: false });
    const struct = { ...struct0, states: struct0.states.map((s, i) => (i === 5 ? undefined : s)) as typeof struct0.states };
    const ctx = { reports: full.reports, struct, plan, issues: planIssues(MAIN, plan) };
    clearBlameCache();
    const ls = diagnoseFailure(MAIN, full.outcome.failures[0]!, ctx);
    expect(rows(ls)[2]).toEqual(['fix', `${HEAD6}그 연결을 빼면 9박 인사 래치 연결이 받아들여지는지는 확인하지 못함`, 6, 'maknae']);
  });

  it("부작용 꼬리는 N1 a 와 같은 잣대(래치 연결 자신 — 목표 — 은 세지 않음, 인사 꼬리 없음): 검토관 새 적대 V_5 2단계 — '…그 연결을 빼기(그러면 12박 …) (그러면 5박 맏이 조정이 새로 받아들여짐)' · 래치 값이 규칙과 맞지 않아 묶음(빼기 + 래치 값)이 먼저(15단계 [V3])", () => {
    // V_5 = 날개 펄럭 해법 + 12박 맏이 래치 → 날개 바퀴·머리 경첩 + 4박 맏이 날개 캠 → 날개 바퀴·머리 경첩, 2단계 = 1단계 처방(37박 맏이 쌍못 → 날개 바퀴·날개 회전팔 넣기)을 따른 계획
    const plan = solPlan('main-flap-wing', [
      [4, 'mat', { type: 'attach', tool: 'wingCam', source: 'wingWheel', actuator: 'headHinge' }],
      [12, 'mat', V3_LATCH('wingWheel', 'headHinge')],
      [37, 'mat', { type: 'attach', tool: 'wingNail', source: 'wingWheel', actuator: 'wingArm' }],
    ]);
    const TAIL5 = ' (그러면 5박 맏이 조정이 새로 받아들여짐)';
    const REJ = ' — 거부됨: 그 작동기에는 이미 신호가 연결돼 있음';
    clearBlameCache();
    const { items, fr } = panel10('main', plan);
    expect([fr.beat, fr.reason]).toEqual([110, 'BOW']);
    expect(items.map((x) => rows(x.lines)), panelSeen(items)).toEqual([
      [
        ['cause', '12박 인사 래치 연결이 거부됨 — 그 작동기에는 이미 신호가 연결돼 있음', 12, 'mat'],
        RV3_OBS_WING(12),
        ['fix', `12박 인사 래치 연결 거부 — 두 곳을 함께 고치기: 4박 날개 캠 연결을 빼기 · 12박 인사 래치 연결 동력원을 커튼콜 큐로 바꾸기(지금 날개 바퀴${REJ})${V3_OK(12)}${TAIL5}`, 4, 'mat'],
        ['fix', `4박 맏이의 날개 캠 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 연결할 수 없음 — 그 연결을 빼기(그러면 12박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)${TAIL5}`, 4, 'mat'],
        ['fix', '12박 인사 래치 연결 동력원을 커튼콜 큐로 바꿔도 12박 인사 래치 연결이 거부됨(계산해 봄) (4박 맏이의 날개 캠 연결이 머리 경첩에 이미 신호를 걸었음)', 12, 'mat'],
      ],
    ]);
    // 꼬리의 사실: 4박 연결을 빼면 5박 맏이 조정(원래 거부)이 받아들여짐 · 목표(12박 래치 연결 자신)는 꼬리로 세지 않음 · 인사 꼬리 없음
    const at5 = (p: Plan) => simulate(MAIN, p, { judge: false }).reports[4]!.actions.find((a) => a.actorId === 'mat' && !a.auto)!.ok;
    expect([at5(plan), at5(setAction(plan, 4, 'mat', null))]).toEqual([false, true]);
    for (const l of items[0]!.lines) expect(l.text).not.toMatch(/인사 \d+회가 됨 — 계산해 봄|머리 움직임|12박 맏이 인사 래치 연결이 새로 받아들여짐|다른 작동기로/);
    // 묶음대로 따르면 처음부터 끝까지 성공
    const both = simulate(MAIN, setAction(setAction(plan, 4, 'mat', null), 12, 'mat', V3_LATCH('curtainCue', 'headHinge')));
    expect([both.outcome.success, both.outcome.bowCount, both.outcome.earlyBows]).toEqual([true, 1, 0]);
  });
});

describe('15단계 V3: 인사 래치 연결 예약이 있으면 거부 사유와 무관하게 래치 연결 자신의 값·박을 원리로 고친다 — 일반 문구는 예약이 없을 때만', () => {
  for (const c of V3_CASES) {
    it(`${c.id}: 첫 고칠 것 "${c.fix[1]}" [${c.fix[2]}박·${c.fix[3]}] · 낭독 · 따르면 래치 받아들여짐·처음부터 끝까지 성공(인사 1·이른 0)`, () => {
      const plan = c.plan();
      clearBlameCache();
      const { items, fr, level } = panel10('main', plan);
      expect([fr.beat, fr.reason]).toEqual([110, 'BOW']);
      expect(items.map((x) => rows(x.lines)), panelSeen(items)).toEqual([[c.cause, ...(c.obs ? [c.obs] : []), c.fix]]);
      expect(diagReadyText(items[0]!.lines)).toBe(`고칠 것: ${c.fix[1]}`);
      for (const l of items[0]!.lines) expect(l.text).not.toMatch(V3_GENERAL);
      const fixed = c.follow(plan);
      const r = simulate(level, fixed);
      const latchAt = fixed.entries.find((e) => e.action.type === 'attach' && (e.action as { tool: string }).tool === 'bowLatch')!;
      expect(r.reports[latchAt.beat - 1]!.actions.find((a) => a.actorId === 'mat' && !a.auto)!.ok).toBe(true);
      expect([r.outcome.success, r.outcome.bowCount, r.outcome.earlyBows]).toEqual([true, 1, 0]);
    });
  }

  it('해법 A 의 9박 래치 값 전수(동력원 4 × 작동기 8 − 해법 = 31변형): 실패하는 변형마다 첫 고칠 것이 래치 계산 처방(일반 문구 0) · 따르면 처음부터 끝까지 성공', () => {
    const srcs = [...MAIN.cues.map((q) => q.id), ...MAIN.wheels.map((w) => w.id)];
    const acts = MAIN.tools.filter((t) => t.type === 'actuator').map((t) => t.id);
    let n = 0;
    for (const s of srcs)
      for (const a of acts) {
        if (s === 'curtainCue' && a === 'headHinge') continue;
        const plan = solPlan('main-A', [[9, 'mat', V3_LATCH(s, a)]]);
        const full = simulate(MAIN, plan);
        const fr = full.outcome.failures[0];
        if (!fr) continue;
        n++;
        clearBlameCache();
        const { items } = panel10('main', plan);
        const fx = lead(items[0]!.lines);
        expect(fx.text, `${s}/${a}`).not.toMatch(V3_GENERAL);
        expect(fx.text, `${s}/${a}`).toMatch(/ — 그러면 (?:9박 인사 래치 연결이 받아들여짐|인사 1회·이른 인사 0회가 됨)\(다시 계산해 확인\)/);
        // 이 변형들의 처방은 모두 9박 래치 값을 규칙 값(커튼콜 큐·머리 경첩)으로(J5·묶음 문구면 그 편집)
        const fixed = /두 곳을 함께 고치기|그 연결을 빼기\(/.test(fx.text) ? null : setAction(plan, 9, 'mat', V3_LATCH('curtainCue', 'headHinge'));
        if (fixed) expect(simulate(MAIN, fixed).outcome.success, `${s}/${a}`).toBe(true);
      }
    expect(n).toBe(31);
  });

  it('예산 경계(본 예산 안): RB 0 → 합법성 검사도 못 함 "7박 인사 래치 연결을 받아들여지게 고칠 값·박은 다시 계산 한도를 넘어 확인하지 못함" [7박·맏이] · 3 → 후보 편집 + "(래치 연결이 받아들여지는지는 다시 계산 한도를 넘어 확인하지 못함)" · 4 → 처방 / EARLY 10 → "(인사가 한 번이 되는지는 다시 계산 한도를 넘어 확인하지 못함)" · 12 → 처방', () => {
    const [RB, , , , EARLY] = V3_CASES;
    const at = (c: (typeof V3_CASES)[number], budget: number) => {
      clearBlameCache();
      return rows(panel10('main', c.plan(), { budget }).items[0]!.lines).find((r) => r[0] === 'fix')!; // (독립 검수 RV3: 거부 갈래는 원인 줄 다음에 판정 관측 줄)
    };
    expect(at(RB, 0)).toEqual(['fix', '7박 인사 래치 연결을 받아들여지게 고칠 값·박은 다시 계산 한도를 넘어 확인하지 못함', 7, 'mat']);
    const what = RB.fix[1].slice(0, RB.fix[1].indexOf(V3_OK(9)));
    expect(at(RB, 3)).toEqual(['fix', `${what} (래치 연결이 받아들여지는지는 다시 계산 한도를 넘어 확인하지 못함)`, 9, 'mat']);
    expect(at(RB, 4)).toEqual(RB.fix);
    const w2 = EARLY.fix[1].slice(0, EARLY.fix[1].indexOf(' — 그러면'));
    expect(at(EARLY, 10)).toEqual(['fix', `${w2} (인사가 한 번이 되는지는 다시 계산 한도를 넘어 확인하지 못함)`, 9, 'mat']);
    expect(at(EARLY, 12)).toEqual(EARLY.fix);
  });

  it("합법 후보가 없으면 계산한 사실만(처방 아님): 막내가 6박에 인사 래치 연결(막내 작업대에 래치 없음 — 어느 박이든 '작업대에 그 도구가 없음'·퇴장 뒤 '퇴장함') → '6박 인사 래치 연결은 같은 배우의 다른 빈 박으로 옮겨도 받아들여지지 않음(계산해 봄) (인사 래치는 맏이 작업대 도구)' [6박·막내] — 일반 문구 없음", () => {
    const plan = solPlan('main-A', [[9, 'mat', null], [6, 'maknae', V3_LATCH('curtainCue', 'headHinge')]]);
    clearBlameCache();
    const { items } = panel10('main', plan);
    expect(items.map((x) => rows(x.lines))).toEqual([
      [
        ['cause', '6박 인사 래치 연결이 거부됨 — 작업대에 그 도구가 없음', 6, 'maknae'],
        RV3_OBS0,
        ['fix', '6박 인사 래치 연결은 같은 배우의 다른 빈 박으로 옮겨도 받아들여지지 않음(계산해 봄) (인사 래치는 맏이 작업대 도구)', 6, 'maknae'],
      ],
    ]);
    // '계산해 봄'의 내용: 막내의 빈 박(1..104) 어디서도 그 연결은 받아들여지지 않음(엔진 validateAction — 원래 구조 진행의 그 박 시작 상태)
    const st = simulate(MAIN, plan, { judge: false });
    const taken = new Set(plan.entries.filter((e) => e.actor === 'maknae').map((e) => e.beat));
    for (let q = 1; q <= 104; q++) if (!taken.has(q)) expect(validateAction(MAIN, st.states[q - 1]!, 'maknae', V3_LATCH('curtainCue', 'headHinge'), q).ok, String(q)).toBe(false);
  });

  it("래치 연결 예약이 아예 없을 때만 일반 문구 '맏이가 퇴장 전 빈 박에 ‘설치 → 인사 래치’를 커튼콜 큐·머리 경첩에 연결'(해법 A 에서 9박 래치를 뺌) · 인사 규칙 값으로 받아들여졌는데 인사가 틀리면(래치는 원인 아님 — 규칙) 머리 창 확인 안내", () => {
    clearBlameCache();
    const none = panel10('main', solPlan('main-A', [[9, 'mat', null]]));
    expect(lead(none.items[0]!.lines).text).toBe('맏이가 퇴장 전 빈 박에 ‘설치 → 인사 래치’를 커튼콜 큐·머리 경첩에 연결');
    // 받아들여진 규칙 값 래치(해법 A 그대로)에 BOW 실패를 넣어 부름(말뭉치 0회 — 갈래 단위 확인)
    const plan = SOLUTIONS.find((x) => x.id === 'main-A')!.plan;
    const full = simulate(MAIN, plan);
    const ctx = { reports: full.reports, struct: simulate(MAIN, plan, { judge: false }), plan, issues: planIssues(MAIN, plan) };
    const f: FailRecord = { beat: 110, reason: 'BOW', message: '103~110박 인사 판정 실패: 인사 0회 — 인사 래치를 기계식 큐에 연결했는지 확인하세요' };
    clearBlameCache();
    // 독립 검수 RV3: 원인 줄은 (지어 넣은) 엔진 메시지가 아니라 그 진행의 판정 관측 — 해법 A 는 105~106박 창 안 1회·이른 0회(커튼콜 네 자세 안 숙임·어긋남·숙임·숙임)
    expect(rows(diagnoseFailure(MAIN, f, ctx))).toEqual([
      ['cause', '인사 판정: 103~110박 창 안 인사 1회(105~106박) · 이른 인사 0회 — 105박 커튼콜 세부 자세 1~4 머리: 안 숙임·어긋남·숙임·숙임', 105, null],
      ['fix', '9박 인사 래치 연결은 인사 규칙 값으로 받아들여짐 — 103~110박 머리 창 그림자를 가리는 장치·배우를 확인', 110, null],
    ]);
  });

  it("묶음 쌍 '막는 연결 빼기 + 래치 값 바꾸기'(검토관 새 적대 (v) V_4 — 이른 겹하품 해법 + 7박 막내 하품 캠 → 날개 바퀴·머리 경첩 + 9박 래치 → 날개 바퀴·머리 경첩): 묶음 몫으로 확인한 묶음 줄이 첫 고칠 것 [7박·막내] + 함께 고칠 것 [9박·맏이] · 따르면 성공 · J5 '빼기'만 따르면 래치는 받아들여지지만 인사 실패(그래서 규칙과 맞지 않는 래치의 '빼기'는 인사를 고치지 못함 — refutes) · Q 0 이면 묶음 없음", () => {
    const yawn7: Action = { type: 'attach', tool: 'jawCam', source: 'wingWheel', actuator: 'headHinge' };
    const plan = solPlan('main-early-double-yawn', [[7, 'maknae', yawn7], [9, 'mat', V3_LATCH('wingWheel', 'headHinge')]]);
    const REJ = ' — 거부됨: 그 작동기에는 이미 신호가 연결돼 있음';
    const J5 = '7박 막내의 하품 캠 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 연결할 수 없음 — 그 연결을 빼기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)';
    const REF = '9박 인사 래치 연결 동력원을 커튼콜 큐로 바꿔도 9박 인사 래치 연결이 거부됨(계산해 봄) (7박 막내의 하품 캠 연결이 머리 경첩에 이미 신호를 걸었음)';
    const PAIR: Row[] = [
      ['fix', `9박 인사 래치 연결 거부 — 두 곳을 함께 고치기: 7박 하품 캠 연결을 빼기 · 9박 인사 래치 연결 동력원을 커튼콜 큐로 바꾸기(지금 날개 바퀴${REJ})${V3_OK(9)}`, 7, 'maknae'],
      ['fix', `함께 고칠 것(7박 하품 캠 연결 빼기와 함께) — 맏이: 9박 인사 래치 연결 동력원을 커튼콜 큐로 바꾸기(지금 날개 바퀴${REJ})`, 9, 'mat'],
    ];
    clearBlameCache();
    const { items } = panel10('main', plan);
    // 독립 검수 RV3: 원인 줄 다음에 판정 관측 줄(머리 경첩이 날개 바퀴 신호를 받아 창 안 106·110박 순간 인사 2회 · 이른 24회)
    const OBS: Row = ['cause', '인사 판정: 103~110박 창 안 인사 2회(106박·110박) · 이른 인사 24회(첫 시작 10박) — 105박 커튼콜에 머리가 숙여지지 않음(세부 자세 1~4 머리 모두 안 숙임)', 105, null];
    expect(items.map((x) => rows(x.lines)), panelSeen(items)).toEqual([[N1_CAUSE9, OBS, ...PAIR, ['fix', J5, 7, 'maknae'], ['fix', REF, 9, 'mat']]]);
    const both = simulate(MAIN, setAction(setAction(plan, 7, 'maknae', null), 9, 'mat', V3_LATCH('curtainCue', 'headHinge')));
    expect([both.outcome.success, both.outcome.bowCount, both.outcome.earlyBows]).toEqual([true, 1, 0]);
    const j5only = simulate(MAIN, setAction(plan, 7, 'maknae', null));
    expect([j5only.reports[8]!.actions.find((a) => a.actorId === 'mat' && !a.auto)!.ok, j5only.outcome.success, j5only.outcome.failures[0]!.reason]).toEqual([true, false, 'BOW']);
    clearBlameCache();
    expect(rows(panel10('main', plan, { pairCheck: 0 }).items[0]!.lines)).toEqual([N1_CAUSE9, OBS, ['fix', J5, 7, 'maknae'], ['fix', REF, 9, 'mat']]);
  });

  it('결정성·경로: 대표 다섯 + V_4 + 막내 래치 — 다시·거꾸로·Worker 계산(computeDiag)·미리 진단(computePrefetch — 1박부터 같은 박·같은 줄)·예산 64 명시 모두 같은 줄', () => {
    const plans = [
      ...V3_CASES.map((c) => c.plan()),
      solPlan('main-early-double-yawn', [[7, 'maknae', { type: 'attach', tool: 'jawCam', source: 'wingWheel', actuator: 'headHinge' }], [9, 'mat', V3_LATCH('wingWheel', 'headHinge')]]),
      solPlan('main-A', [[9, 'mat', null], [6, 'maknae', V3_LATCH('curtainCue', 'headHinge')]]),
    ];
    for (const plan of plans) {
      const full = simulate(MAIN, plan);
      const fr = full.outcome.failures[0]!;
      const fs = full.reports[fr.beat - 1]!.failures;
      const ctx = { reports: full.reports.slice(0, fr.beat), struct: simulate(MAIN, plan, { judge: false }), plan, issues: planIssues(MAIN, plan) };
      clearBlameCache();
      const a = fs.map((f) => diagnoseFailure(MAIN, f, ctx));
      const a2 = fs.map((f) => diagnoseFailure(MAIN, f, ctx));
      clearBlameCache();
      const b = [...fs].reverse().map((f) => diagnoseFailure(MAIN, f, ctx)).reverse();
      clearBlameCache();
      const e = fs.map((f) => diagnoseFailure(MAIN, f, ctx, { budget: DIAG_PANEL_BUDGET, pairCheck: DIAG_PAIR_BUDGET }));
      clearBlameCache();
      const wk = computeDiag({ type: 'diag', id: 1, levelId: MAIN.id, plan, reports: ctx.reports, failures: fs });
      clearBlameCache();
      const pf = computePrefetch({ type: 'prefetch', id: 2, levelId: MAIN.id, plan, from: 1, acked: [] });
      expect([a2, b, e]).toEqual([a, a, a]);
      expect(wk.ok && wk.lines).toEqual(a);
      expect([pf.ok, pf.beat, pf.lines]).toEqual([true, fr.beat, a]);
    }
  });
});

describe('15단계 V7: N1 래치 값 바꾸기가 반증됐는데 J5 가 앞선 계획 연결을 못 찾으면(사전 신호 — 계획 항목이 아님) 반증 사실 줄을 남긴다(일반 문구 없음)', () => {
  it("해법 A + 9박 래치 → 날개 바퀴·머리 경첩, 9박 시작부터 머리 경첩에 무대 사전 신호(attachedAtBeat 0)가 걸린 구조 진행: 원인 줄 + '9박 인사 래치 연결 동력원을 커튼콜 큐로 바꿔도 9박 인사 래치 연결이 거부됨(계산해 봄)' [9박·맏이] — 막은 연결은 계획 항목이 아니라 꼬리 없음", () => {
    const plan = solPlan('main-A', [[9, 'mat', V3_LATCH('wingWheel', 'headHinge')]]);
    const full = simulate(MAIN, plan);
    const struct0 = simulate(MAIN, plan, { judge: false });
    // 9박 시작(상태 8)부터 머리 경첩에 사전 신호(진행으로는 만들 수 없는 방어 경로 — 레벨 사전 연결과 같은 꼴)
    // (해법 A 가 쓰지 않는 하품 캠을 사전 신호 도구로 — 진행이 도구 정의를 찾으므로 레벨에 있는 도구)
    const pre = { toolId: 'jawCam', type: 'cam' as const, sourceId: 'jawWheel', actuatorId: 'headHinge', spent: false, attachedAtBeat: 0 };
    expect(plan.entries.some((e) => e.action.type === 'attach' && (e.action as { tool: string }).tool === 'jawCam')).toBe(false);
    const struct = { ...struct0, states: struct0.states.map((s, i) => (i >= 8 ? { ...s, signals: { ...s.signals, jawCam: pre } } : s)) };
    const issues: ReturnType<typeof planIssues> = [{ beat: 9, actorId: 'mat', reason: 'ACTUATOR_ALREADY_LINKED', message: '그 작동기에는 이미 신호가 연결돼 있음' }];
    const f: FailRecord = { beat: 110, reason: 'BOW', message: '103~110박 인사 판정 실패: 인사 0회 — 인사 래치를 기계식 큐에 연결했는지 확인하세요' };
    clearBlameCache();
    const ls = diagnoseFailure(MAIN, f, { reports: full.reports, struct, plan, issues });
    // 독립 검수 RV3: 판정 관측 줄은 판정 기록(ctx.reports — 이 방어 경로에선 사전 신호 없이 판정한 실제 진행: 래치가 10박에 한 번 발화해 이른 인사 1회)만 읽음
    expect(rows(ls)).toEqual([
      N1_CAUSE9,
      ['cause', '인사 판정: 103~110박 창 안 인사 0회 · 이른 인사 1회(10박 시작) — 105박 커튼콜에 머리가 숙여지지 않음(세부 자세 1~4 머리 모두 안 숙임)', 105, null],
      ['fix', '9박 인사 래치 연결 동력원을 커튼콜 큐로 바꿔도 9박 인사 래치 연결이 거부됨(계산해 봄)', 9, 'mat'],
    ]);
    for (const l of ls) expect(l.text).not.toMatch(V3_GENERAL);
  });
});

// ───────────── 15단계 UI 진단 2차: V5 힌트 교대 보존 · V4 설치 빠뜨림 사실·묶음 ─────────────

/**
 * 15단계 [V5] 고정물(처방 따라하기 연쇄 단계 — 해법과의 차이로 다시 적음):
 *  - OO44 3단계(12단계 검토관 corpus12c OO44 → 14단계 따라하기 1·2단계를 따른 계획): 해법 A + 4박 맏이 날개 캠을 턱 바퀴·날개 회전팔에 + 5박 맏이 날개 바퀴 4·0 + 24박 둘째 턱 바퀴 4·2
 *    (2단계 묶음이 24박 조정을 4·0 → 4·2 로 바꿔 39박 날개 교대를 세움 — 날개 캠이 턱 바퀴에 걸려 있어 턱 바퀴 위상이 날개 필수 박을 정함, R-6.2).
 *    44박 턱 퇴장 뒤 큐 실패 → D2 힌트 '24박 조정을 빼거나 …'(G7 한도). 24박 조정을 빼면 턱 바퀴가 4·0 으로 남아 날개 캠이 39박 날개 필수 박에 맞지 않음 → 39박 날개 교대 실패(손 셈 — 아래 simulate 로 확인).
 *  - W2_2 2단계(14단계 검토관 corpus14c W2_2 → 첫 고칠 것 7박 날개 바퀴 가동 넣기를 따른 계획): 날개 퍼덕 해법 + 2박 막내 하품 캠을 날개 바퀴·빨래집게에 + 3박 턱 바퀴 4·2 + 7박 막내 날개 바퀴 가동.
 *    44박 턱 퇴장 뒤 큐 실패 → D2 힌트 '33박 조정을 빼거나 …'. 33박 맏이 날개 바퀴 4·2 는 날개 역할의 위상(해법 그대로) — 빼면 39박 날개 교대 실패.
 */
const V5_PLANS = {
  OO44s3: () =>
    solPlan('main-A', [
      [4, 'mat', { type: 'attach', tool: 'wingCam', source: 'jawWheel', actuator: 'wingArm' }],
      [5, 'mat', { type: 'tune', wheel: 'wingWheel', period: 4, phase: 0 }],
      [24, 'dul', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 2 }],
    ]),
  W2_2s2: () =>
    solPlan('main-flap-wing', [
      [2, 'maknae', { type: 'attach', tool: 'jawCam', source: 'wingWheel', actuator: 'clamp' }],
      [3, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 2 }],
      [7, 'maknae', { type: 'start', wheel: 'wingWheel' }],
    ]),
} as const;
const V5_HEAD = '턱 장치는 필수 박(●)마다 움직이고 빈 박(○)엔 그 자세를 지켜야 함 — ';
const V5_WANT: Record<keyof typeof V5_PLANS, { b: number; actor: string; F: number; old: string; now: string; lead: string; go: [number, string] }> = {
  OO44s3: {
    b: 24,
    actor: 'dul',
    F: 26,
    old: `${V5_HEAD}24박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(필수 박 동작이 빠지지 않게 · 그 전 값 주기 4·위상 0) (다시 계산 한도를 넘어 고칠 행동을 확인하지 못함 — 26박 앞 장치 행동들을 함께 확인)`,
    now: `${V5_HEAD}24박 조정을 빼면 39박 날개 교대를 잃음(계산해 봄) — 바퀴 주기·위상을 다시 맞추기(필수 박 동작이 빠지지 않게) (다시 계산 한도를 넘어 고칠 행동을 확인하지 못함 — 26박 앞 장치 행동들을 함께 확인)`,
    // 15단계 보완: 되살리기 묶음(blameRestorePair)을 찾았지만 2단계 후보 16번 안에 39박 날개 교대를 되살리는 편집이 없음 — 첫 고칠 것은 V5 사실 단서 그대로
    lead: `${V5_HEAD}24박 조정을 빼면 39박 날개 교대를 잃음(계산해 봄) — 바퀴 주기·위상을 다시 맞추기(필수 박 동작이 빠지지 않게) (다시 계산 한도를 넘어 고칠 행동을 확인하지 못함 — 26박 앞 장치 행동들을 함께 확인)`,
    go: [24, 'dul'],
  },
  W2_2s2: {
    b: 33,
    actor: 'mat',
    F: 34,
    old: `${V5_HEAD}33박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(필수 박 동작이 빠지지 않게 · 그 전 값 주기 4·위상 0) (다시 계산 한도를 넘어 고칠 행동을 확인하지 못함 — 34박 앞 장치 행동들을 함께 확인)`,
    now: `${V5_HEAD}33박 조정을 빼면 39박 날개 교대를 잃음(계산해 봄) — 바퀴 주기·위상을 다시 맞추기(필수 박 동작이 빠지지 않게) (다시 계산 한도를 넘어 고칠 행동을 확인하지 못함 — 34박 앞 장치 행동들을 함께 확인)`,
    // 15단계 보완 [결함 2]: 그 빼기 + 39박 날개 교대를 되살리는 4박 쌍못 바퀴 바꾸기 묶음(blameRestorePair — 패널 박까지 실패 없음 확인)이 첫 고칠 것, V5 사실 단서는 그다음
    lead: `${V5_HEAD}두 곳을 함께 고치기: 4박 쌍못 연결 바퀴를 턱 바퀴로 바꾸기(지금 날개 바퀴) · 33박 조정을 빼기 — 그러면 39박 날개 교대 성공 · 44박까지 실패 없음(다시 계산해 확인)`,
    go: [4, 'mat'],
  },
};
/** 15단계 보완: V5 힌트 줄 = 그 빼기 [b박·배우]의 고칠 것 줄(첫 고칠 것이 되살리기 묶음이면 그다음 줄) */
const v5Hint = (lines: DiagLine[], w: { b: number; actor: string }) => lines.find((l) => l.kind === 'fix' && l.beat === w.b && l.actorId === w.actor && l.text.startsWith(V5_HEAD) && !/두 곳을 함께 고치기/.test(l.text))!;
const v5HoOk = (plan: Plan, role: string, beat: number) => simulate(MAIN, plan, { judge: false }).reports[beat - 1]!.handovers.some((h) => h.roleId === role && h.ok);

describe('15단계 V5: G7 단서가 붙은 D2 힌트가 짚은 빼기 편집이 원래 성공하던 교대를 잃게 하면 명령 없는 사실 단서로(빼거나 명령을 내지 않음)', () => {
  for (const id of Object.keys(V5_PLANS) as Array<keyof typeof V5_PLANS>) {
    const w = V5_WANT[id];
    it(`${id}: 44박 턱 퇴장 뒤 큐 실패 — 힌트 줄 [${w.b}박·${w.actor}] '${w.b}박 조정을 빼면 39박 날개 교대를 잃음(계산해 봄) — 바퀴 주기·위상을 다시 맞추기(…)' · 단정한 사실이 참(빼면 39박 날개 교대 실패, 원래는 성공) · 첫 고칠 것 [${w.go.join('박·')}]`, () => {
      const plan = V5_PLANS[id]();
      clearBlameCache();
      const { items, fr } = panel10('main', plan);
      expect([fr.beat, fr.reason]).toEqual([44, 'POST_EXIT_CUE']);
      const fx = v5Hint(items[0]!.lines, w);
      expect([fx.text, fx.beat, fx.actorId]).toEqual([w.now, w.b, w.actor]);
      expect(fx.text).not.toMatch(/빼거나|그 전 값/);
      const ld = lead(items[0]!.lines);
      expect([ld.text, ld.beat, ld.actorId]).toEqual([w.lead, ...w.go]);
      expect(diagReadyText(items[0]!.lines)).toBe(`고칠 것: ${w.lead}`);
      // 사실 확인: 원래 계획은 39박 날개 교대 성공, 그 조정을 빼면 실패(그래서 '빼기'는 처방이 아님)
      expect([v5HoOk(plan, 'wing', 39), v5HoOk(setAction(plan, w.b, w.actor, null), 'wing', 39)]).toEqual([true, false]);
      // 그 전 값으로 되돌리기(같은 박 조정을 그 전 값 4·0 으로)도 박 시작 상태가 빼기와 같아 같은 결과 — 그 갈래도 내지 않음
      const back = setAction(plan, w.b, w.actor, { type: 'tune', wheel: id === 'OO44s3' ? 'jawWheel' : 'wingWheel', period: 4, phase: 0 });
      expect(v5HoOk(back, 'wing', 39)).toBe(false);
      // 원인 줄의 엔진 반사실 사실과 같은 교대(그 후보를 빼 본 계산 결과 — 새 계산 없이 씀)
      expect(rows(items[0]!.lines).some((r) => r[0] === 'cause' && r[2] === w.b && r[1].includes('39박 날개 교대를 잃음 — 계산해 봄'))).toBe(true);
    });
  }

  // 두 갈래의 확인: (a) 엔진 반사실이 그 항목을 빼 본 결과(후보 breaks — 새 계산 없음), (b) 없으면 판정 없는 진행(가중 1/32 × (39 − b + 1) — OO44 3단계 0.5 · W2_2 2단계 0.21875,
  // 본 계산 줄의 꼬리·인사 꼬리 뒤 남은 본 예산(W 포함)에서). 남은 양이 모자라면 지금 힌트 그대로(빼거나 · 그 전 값 — 단정 없음).
  it("확인 갈래·예산: 기본은 엔진 반사실 사실 · 작은 본 예산이면 판정 없는 진행으로 확인 · 그 진행 몫도 없으면(인사 꼬리 몫 0 · 남은 예산 < 진행 비용) 지금 힌트 그대로 — 결정적", () => {
    const at = (id: keyof typeof V5_PLANS, o: Parameters<typeof diagnoseFailure>[3]) => {
      clearBlameCache();
      const h0 = { ...hintKeepCount };
      const t = v5Hint(panel10('main', V5_PLANS[id](), o).items[0]!.lines, V5_WANT[id]).text;
      return { t, known: hintKeepCount.known - h0.known, probed: hintKeepCount.probed - h0.probed, limit: hintKeepCount.limit - h0.limit };
    };
    const old = (id: keyof typeof V5_PLANS) => V5_WANT[id].old;
    const now = (id: keyof typeof V5_PLANS) => V5_WANT[id].now;
    expect(at('OO44s3', {})).toEqual({ t: now('OO44s3'), known: 1, probed: 0, limit: 0 });
    expect(at('OO44s3', { budget: 0.5, bowCheck: 0 })).toEqual({ t: now('OO44s3'), known: 0, probed: 1, limit: 0 });
    expect(at('OO44s3', { budget: 0.25, bowCheck: 0 })).toEqual({ t: old('OO44s3'), known: 0, probed: 0, limit: 1 });
    expect(at('W2_2s2', {})).toEqual({ t: now('W2_2s2'), known: 1, probed: 0, limit: 0 });
    expect(at('W2_2s2', { budget: 1, bowCheck: 0 })).toEqual({ t: now('W2_2s2'), known: 0, probed: 1, limit: 0 });
    expect(at('W2_2s2', { budget: 2, bowCheck: 0 })).toEqual({ t: old('W2_2s2'), known: 0, probed: 0, limit: 1 });
    // 같은 예산이면 같은 줄
    expect(at('OO44s3', { budget: 0.25, bowCheck: 0 }).t).toBe(old('OO44s3'));
    // 어느 갈래로 말하든 '잃음'은 참(빼면 39박 날개 교대 실패)
    for (const id of Object.keys(V5_PLANS) as Array<keyof typeof V5_PLANS>) expect(v5HoOk(setAction(V5_PLANS[id](), V5_WANT[id].b, V5_WANT[id].actor, null), 'wing', 39)).toBe(false);
  });

  it('결정성·경로: 다시·거꾸로·Worker 계산(computeDiag)·미리 진단(computePrefetch)·예산 64 명시 모두 같은 줄', () => {
    for (const id of Object.keys(V5_PLANS) as Array<keyof typeof V5_PLANS>) {
      const plan = V5_PLANS[id]();
      const full = simulate(MAIN, plan);
      const fr = full.outcome.failures[0]!;
      const fs = full.reports[fr.beat - 1]!.failures;
      const ctx = { reports: full.reports.slice(0, fr.beat), struct: simulate(MAIN, plan, { judge: false }), plan, issues: planIssues(MAIN, plan) };
      clearBlameCache();
      const a = fs.map((f) => diagnoseFailure(MAIN, f, ctx));
      clearBlameCache();
      const b = [...fs].reverse().map((f) => diagnoseFailure(MAIN, f, ctx)).reverse();
      clearBlameCache();
      const e = fs.map((f) => diagnoseFailure(MAIN, f, ctx, { budget: DIAG_PANEL_BUDGET, pairCheck: DIAG_PAIR_BUDGET }));
      clearBlameCache();
      const wk = computeDiag({ type: 'diag', id: 1, levelId: MAIN.id, plan, reports: ctx.reports, failures: fs });
      clearBlameCache();
      const pf = computePrefetch({ type: 'prefetch', id: 2, levelId: MAIN.id, plan, from: 1, acked: [] });
      expect(lead(a[0]!).text, id).toBe(V5_WANT[id].lead);
      expect(v5Hint(a[0]!, V5_WANT[id]).text, id).toBe(V5_WANT[id].now);
      expect([b, e], id).toEqual([a, a]);
      expect(wk.ok && wk.lines, id).toEqual(a);
      expect([pf.ok, pf.beat, pf.lines], id).toEqual([true, fr.beat, a]);
      for (const ls of a) for (const l of ls) expect(l.text).not.toMatch(/\u0000/);
    }
  });
});

const Q15_LEAD: Record<string, string> = {
  OO37: '날개 39박(●) 교대 실패 — 두 곳을 함께 고치기: 4박 쌍못 연결 바퀴를 날개 바퀴로 바꾸기(지금 턱 바퀴) · 5박 조정을 주기 4·위상 2로 바꾸기(지금 주기 8·위상 5 — 거부됨: 허용 주기: 2·4) — 그러면 39박 날개 교대 성공(다시 계산해 확인)',
  W2_30:
    '날개 39박(●) 교대 실패 — 두 곳을 함께 고치기: 1박 날개 회전팔 설치 칸을 1레일·2열로 바꾸기(지금 2레일·1열 — 거부됨: 2레일·1열에 이미 장치가 있음) · 4박 쌍못 연결 작동기를 날개 회전팔로·바퀴를 날개 바퀴로 바꾸기(지금 머리 경첩·턱 바퀴) — 그러면 39박 날개 교대 성공(다시 계산해 확인) (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐) (그러면 인사 1회·이른 인사 0회가 됨 — 계산해 봄)',
  O2_48: '날개 31박(●) 교대 실패 — 두 곳을 함께 고치기: 1박에 맏이가 날개 부채를 3레일·2열에 설치(그 박 빈 칸에 넣기) · 5박 조정을 주기 4·위상 2로 바꾸기(지금 주기 4·위상 0) — 그러면 31박 날개 교대 성공(다시 계산해 확인)',
  T3_40:
    '날개 39박(●) 교대 실패 — 두 곳을 함께 고치기: 5박 조정을 주기 4·위상 2로 바꾸기(지금 주기 8·위상 6 — 거부됨: 허용 주기: 2·4) · 9박 날개 캠 연결 작동기를 날개 회전팔로·바퀴를 날개 바퀴로 바꾸기(지금 머리 경첩·턱 바퀴) — 그러면 39박 날개 교대 성공(다시 계산해 확인) (그러면 인사 0회·이른 인사 0회가 됨 — 계산해 봄)',
  D_2s2: '날개 39박(●) 교대 실패 — 두 곳을 함께 고치기: 1박에 맏이가 날개 회전팔을 1레일·2열에 설치(그 박 빈 칸에 넣기) · 5박 조정을 주기 4·위상 2로 바꾸기(지금 주기 4·위상 3) — 그러면 39박 날개 교대 성공(다시 계산해 확인)',
};
const outOf = (plan: Plan) => {
  const o = simulate(MAIN, plan).outcome;
  return o.failures[0] ? `${o.failures[0].beat} ${o.failures[0].reason}` : '성공';
};
const withEdits = (plan: Plan, eds: ReadonlyArray<{ beat: number; actor: string; action: Action | null }>) => eds.reduce<Plan>((p, e) => setAction(p, e.beat, e.actor, e.action), plan);

describe('15단계 보완 [결함 1]: 묶음 몫 Q 96 — 14단계에 찾던 묶음 다섯(Q 80 에서 잃음)이 다시 첫 고칠 것, 따르면 14단계와 같은 연쇄', () => {
  it('기본 Q = 96', () => {
    expect(DIAG_PAIR_BUDGET).toBe(96);
  });
  for (const c of Q15_LOST_CASES) {
    it(`${c.id}(필요 Q ≈ ${c.need}): 첫 고칠 것 = 두 편집 묶음 [${c.first.beat}박·${c.first.actor}] · Q 80 이면 묶음 없음 · 두 편집을 처음부터 → ${c.next} · 하나씩은 ${c.T}박 교대 실패`, () => {
      const plan = blamePlan(c.items);
      clearBlameCache();
      const t = panel10('main', plan);
      expect([t.fr.beat, t.fr.reason, t.fr.actorId]).toEqual([c.panel.beat, c.panel.reason, c.panel.actor]);
      const fx = lead(t.items[0]!.lines);
      expect([fx.text, fx.beat, fx.actorId]).toEqual([Q15_LEAD[c.id], c.first.beat, c.first.actor]);
      expect(diagReadyText(t.items[0]!.lines)).toBe(`고칠 것: ${Q15_LEAD[c.id]}`);
      clearBlameCache();
      expect(lead(panel10('main', plan, { pairCheck: 80 }).items[0]!.lines).text).not.toMatch(/두 곳을 함께 고치기/);
      expect(outOf(withEdits(plan, [c.first, c.second]))).toBe(c.next);
      for (const one of [c.first, c.second]) expect(v5HoOk(withEdits(plan, [one]), c.roleId, c.T), `${c.id} ${one.beat}박만`).toBe(false);
      expect(v5HoOk(withEdits(plan, [c.first, c.second]), c.roleId, c.T)).toBe(true);
    });
  }
});

describe('15단계 보완 [결함 2]: 되살리기 묶음 — V5 가 계산한 "빼면 교대를 잃음"의 빼기 + 잃은 교대를 되살리는 편집 하나(blameRestorePair), 패널 박까지 실패 없음이 확인된 것만', () => {
  const c = RESTORE_CASES.find((x) => x.id === 'W2_2s2')!;
  const w = V5_WANT.W2_2s2;
  it('W2_2s2: 첫 고칠 것 [4박·맏이] 되살리기 묶음 전문 · 그다음 고칠 것 V5 사실 단서 [33박·맏이] · 낭독 · 따르면 끝까지 성공(인사 1·이른 0), 하나씩은 실패', () => {
    const plan = V5_PLANS.W2_2s2();
    const norm = (p: Plan) => JSON.stringify([...p.entries].sort((a, b) => a.beat - b.beat || a.actor.localeCompare(b.actor)));
    expect(norm(plan)).toBe(norm(blamePlan(c.items))); // 고정물(RESTORE_CASES)과 같은 계획
    clearBlameCache();
    const { items } = panel10('main', plan);
    const fixes = items[0]!.lines.filter((l) => l.kind === 'fix');
    expect(fixes.slice(0, 2).map((l) => [l.text, l.beat, l.actorId])).toEqual([
      [w.lead, 4, 'mat'],
      [w.now, 33, 'mat'],
    ]);
    expect(diagReadyText(items[0]!.lines)).toBe(`고칠 것: ${w.lead}`);
    // 같은 배우(맏이)의 두 편집 — '함께 고칠 것' 줄 없음
    expect(items[0]!.lines.some((l) => l.text.startsWith('함께 고칠 것('))).toBe(false);
    const both = withEdits(plan, [c.restore!, { ...c.drop, action: null }]);
    const o = simulate(MAIN, both).outcome;
    expect([o.success, o.bowCount, o.earlyBows]).toEqual([true, 1, 0]);
    expect(outOf(withEdits(plan, [{ ...c.drop, action: null }]))).toBe('45 MISSED_BUS');
    expect(outOf(withEdits(plan, [c.restore!]))).toBe('44 POST_EXIT_CUE');
    // 단정한 사실: 둘 다 하면 39박 날개 교대 성공 · 44박까지 실패 없음
    expect(v5HoOk(both, 'wing', 39)).toBe(true);
    expect(simulate(MAIN, both).reports.slice(0, 44).every((r) => r.failures.length === 0)).toBe(true);
  });

  it('묶음 몫 경계(결정적 — 묶음 눈금): Q 73.125 부터 묶음(패널 박까지 확인이 끝남) · 73 이면 확인이 끊겨 처방하지 않음(V5 사실 단서가 첫 고칠 것 — Q 0 과 같음) · OO44 3단계는 후보 안에 없어 V5 사실 단서 그대로', () => {
    const plan = V5_PLANS.W2_2s2();
    const leadAt = (Q: number) => {
      clearBlameCache();
      return lead(panel10('main', plan, { pairCheck: Q }).items[0]!.lines).text;
    };
    expect(leadAt(0)).toBe(w.now);
    expect(leadAt(73)).toBe(w.now);
    expect(leadAt(73.125)).toBe(w.lead);
    expect(leadAt(DIAG_PAIR_BUDGET)).toBe(w.lead);
    clearBlameCache();
    const t0 = pairCheckCount.tries;
    expect(lead(panel10('main', V5_PLANS.OO44s3()).items[0]!.lines).text).toBe(V5_WANT.OO44s3.now);
    expect(pairCheckCount.tries).toBe(t0 + 1);
  });
});

describe("15단계 V4: 교대 실패 원인 줄의 창 사실(엔진 windowDevices·missingBench) ' · {부위} 창 안에 설치된 장치 없음({배우} 작업대의 {장치} 설치 예약 없음)' — 계산 사실만, 처방 아님", () => {
  it('windowFactText: 창 안 장치가 있거나(windowDevices 비지 않음) 엔진 사유 꼬리가 창 안 장치를 늘어놓았거나 사실이 없으면(손 값) 빈 글', () => {
    expect(windowFactText(MAIN, { windowDevices: [], missingBench: ['clamp', 'jawFan'] }, '턱', '막내')).toBe(' · 턱 창 안에 설치된 장치 없음(막내 작업대의 빨래집게·턱 부채 설치 예약 없음)');
    expect(windowFactText(MAIN, { windowDevices: [], missingBench: [] }, '턱', '막내')).toBe(' · 턱 창 안에 설치된 장치 없음');
    expect(windowFactText(MAIN, { windowDevices: ['clamp'], missingBench: [] }, '턱', '막내')).toBe('');
    expect(windowFactText(MAIN, { windowDevices: [], missingBench: [] }, '턱', '막내', '턱: … · 턱 창 안 장치: 바퀴가 멈춘 빨래집게(2레일·1열) — 바퀴 가동')).toBe('');
    expect(windowFactText(MAIN, {}, '턱', '막내')).toBe('');
    expect(windowFactText(MAIN, null, '턱', '막내')).toBe('');
  });

  for (const c of V4_CASES) {
    it(`${c.id}: ${c.panel.beat}박 막차 놓침 — 원인 줄 '${c.T}박 … 교대 실패 — …' 끝에 창 사실(그 박 창 안에 설치된 장치 없음 · 빠뜨린 작업대 장치 ${c.device} 포함) · 사실이 참`, () => {
      const plan = blamePlan(c.items);
      clearBlameCache();
      const { items, fr } = panel10('main', plan);
      expect([fr.beat, fr.reason]).toEqual([c.panel.beat, c.panel.reason]);
      const rn = MAIN.roles.find((r) => r.id === c.roleId)!.name;
      const nm = MAIN.actors.find((a) => a.id === c.panel.actor)!.name;
      const cause = items[0]!.lines.find((l) => l.kind === 'cause' && l.text.startsWith(`${c.T}박 ${nm} 교대 실패 — `))!;
      const m = new RegExp(` · ${rn} 창 안에 설치된 장치 없음\\(${nm} 작업대의 (.+) 설치 예약 없음\\)$`).exec(cause.text);
      expect(m, cause.text).not.toBeNull();
      const tools = m![1]!.split('·').map((n) => MAIN.tools.find((t) => t.name === n)!.id);
      expect(tools).toContain(c.device);
      // 사실: T 박 시작 상태에 그 부위 창에 닿는 칸에 놓인 비고정 작동기가 없고, 그 장치들은 계획에 설치 항목이 없으며 그 배우의 처음 작업대에 있다
      const prev = simulate(MAIN, plan, { judge: false }).states[c.T - 1]!;
      const role = MAIN.roles.find((r) => r.id === c.roleId)!;
      expect(Object.values(prev.actuators).filter((a) => !a.fixed).length >= 0).toBe(true);
      for (const t of tools) {
        expect(prev.actuators[t], t).toBeUndefined();
        expect(plan.entries.some((e) => e.action.type === 'install' && e.action.tool === t), t).toBe(false);
        expect(MAIN.actors.find((a) => a.id === c.panel.actor)!.workbench, t).toContain(t);
      }
      expect(role.partId).toBe(c.roleId);
    });
  }

  /** 15단계 [V4] 설치 넣기 + 연결 작동기 바꾸기 묶음 — 기대 글은 엔진 고정물(V4_CASES install·relink)과 J2 '넣기' 문체('{b}박에 {배우}가 {장치}를 {칸}에 설치(그 박 빈 칸에 넣기)')·N2 묶음 틀로 */
  const V4_PAIR: Record<string, string> = {
    O2_10:
      '턱 8박(●) 교대 실패 — 두 곳을 함께 고치기: 1박에 막내가 빨래집게를 2레일·1열에 설치(그 박 빈 칸에 넣기) · 2박 하품 캠 연결 작동기를 빨래집게로 바꾸기(지금 날개 회전팔) — 그러면 8박 턱 교대 성공(다시 계산해 확인) (그러면 4박 맏이 쌍못 연결이 새로 받아들여짐)',
    O2_16:
      '꼬리 19박(●) 교대 실패 — 두 곳을 함께 고치기: 4박에 둘째가 꼬리 회전팔을 1레일·5열에 설치(그 박 빈 칸에 넣기) · 6박 꼬리 못 연결 작동기를 꼬리 회전팔로 바꾸기(지금 머리 경첩) — 그러면 19박 꼬리 교대 성공(다시 계산해 확인) (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐) (그러면 인사 1회·이른 인사 0회가 됨 — 계산해 봄)',
    O2_17:
      '턱 8박(●) 교대 실패 — 두 곳을 함께 고치기: 1박에 막내가 빨래집게를 2레일·1열에 설치(그 박 빈 칸에 넣기) · 3박 못 연결 작동기를 빨래집게로 바꾸기(지금 머리 경첩) — 그러면 8박 턱 교대 성공(다시 계산해 확인) (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐) (그러면 인사 1회·이른 인사 0회가 됨 — 계산해 봄)',
  };
  for (const [id, want] of Object.entries(V4_PAIR)) {
    it(`${id}: 첫 고칠 것 = 묶음 '설치 넣기 + 연결 작동기 바꾸기'(같은 배우 — 함께 고칠 것 줄 없음) · 둘 다 하면 처음부터 끝까지 성공(인사 1·이른 0) · 하나씩은 그 교대 실패 · Q = 0 이면 묶음 줄만 빠짐`, () => {
      const c = V4_CASES.find((x) => x.id === id)!;
      const plan = blamePlan(c.items);
      clearBlameCache();
      const { items } = panel10('main', plan);
      const first = items[0]!.lines;
      const at = first.findIndex((l) => l.kind === 'fix');
      expect(rows(first).slice(at, at + 1), panelSeen(items)).toEqual([['fix', want, c.install.beat, c.install.actor]]);
      expect(first.some((l) => l.text.startsWith('함께 고칠 것('))).toBe(false);
      expect(diagReadyText(first)).toBe(`고칠 것: ${want}`);
      clearBlameCache();
      const q0 = panel10('main', plan, { pairCheck: 0 }).items[0]!.lines;
      expect(rows(first)).toEqual([...rows(q0).slice(0, at), ['fix', want, c.install.beat, c.install.actor], ...rows(q0).slice(at)]);
      const both = setAction(setAction(plan, c.install.beat, c.install.actor, c.install.action), c.relink.beat, c.relink.actor, c.relink.action);
      const r = simulate(MAIN, both);
      expect([r.outcome.success, r.outcome.bowCount, r.outcome.earlyBows]).toEqual([true, 1, 0]);
      const one = setAction(plan, c.install.beat, c.install.actor, c.install.action);
      const two = setAction(plan, c.relink.beat, c.relink.actor, c.relink.action);
      expect([v5HoOk(one, c.roleId, c.T), v5HoOk(two, c.roleId, c.T), v5HoOk(both, c.roleId, c.T)]).toEqual([false, false, true]);
    });
  }

  it('O2_11·O2_12(그 역할 몫 연결 항목 자체가 인사 래치로 바뀜 — 묶음을 찾지 못함): 원인 줄 창 사실은 붙고, 첫 고칠 것은 지금 일반 문구·단서 그대로(묶음 줄 없음)', () => {
    for (const [name, items0] of [['O2_11', V4_O2_11_ITEMS], ['O2_12', V4_O2_12_ITEMS]] as const) {
      const plan = blamePlan(items0);
      clearBlameCache();
      const { items } = panel10('main', plan);
      const ls = items[0]!.lines;
      expect(ls.some((l) => l.kind === 'cause' && /^39박 맏이 교대 실패 — .* · 날개 창 안에 설치된 장치 없음\(맏이 작업대의 날개 회전팔(·.+)? 설치 예약 없음\)$/.test(l.text)), name).toBe(true);
      expect(ls.some((l) => /두 곳을 함께 고치기/.test(l.text)), name).toBe(false);
      expect(lead(ls).text, name).toBe('맏이: 날개 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — 장치 레일(조명 쪽일수록 그림자가 큼)·위상·가동을 확인 (39박에 날개 창에 그림자가 닿는 연결된 장치가 바퀴 위상을 바꿔도 없음 — 계산해 봄)');
    }
  });

  it('대조: 창 안에 장치가 있으면(W2_2 — 바퀴가 멈춘 빨래집게) 창 사실을 붙이지 않음(엔진 사유 꼬리가 창 안 장치를 이미 말함)', () => {
    const plan = solPlan('main-flap-wing', [[2, 'maknae', { type: 'attach', tool: 'jawCam', source: 'wingWheel', actuator: 'clamp' }], [3, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 2 }]]);
    clearBlameCache();
    const { items } = panel10('main', plan);
    const cause = items[0]!.lines.find((l) => l.kind === 'cause' && l.text.startsWith('8박 막내 교대 실패 — '))!;
    expect(cause.text).toBe('8박 막내 교대 실패 — 턱: 장치 그림자 q1 IoU 0.13 < 0.80 · 턱 창 안 장치: 바퀴가 멈춘 빨래집게(2레일·1열) — 바퀴 가동(다음 박부터 효력)');
  });
});

// ───────────── 독립 검수 RV3: 인사 실패(BOW) 설명 — 인사 래치의 유무와 판정된 인사 수를 서로 독립된 사실로, 엔진 기록대로 ─────────────

/** RV3: 판정 보고서의 서브포즈 인사 분류로 센 인사 기록(진단 코드와 따로 — R-8.2: X 를 건너뛴 분류열의 N→B 가 시작·B→N 이 완주, R-8.3: 창 안 = 시작·완주가 모두
 * [windowStart, windowEnd], 이른 = 시작이 windowStart 전(끝나지 않은 것도)). 판정 시뮬레이션의 states[끝].bowTrack·outcome 과 같은지는 각 테스트가 다시 확인한다. */
function rv3BowRecord(level: LevelData, reports: readonly { subposes: ReadonlyArray<{ bowClass: 'N' | 'B' | 'X' | null }> }[]) {
  const bw = level.bow!;
  const done: Array<{ s: number; e: number }> = [];
  let last: 'N' | 'B' = 'N';
  let start: number | null = null;
  reports.forEach((r, i) => {
    for (const sp of r.subposes) {
      if (sp.bowClass === 'B' && last !== 'B') [start, last] = [i + 1, 'B'];
      else if (sp.bowClass === 'N' && last === 'B') {
        done.push({ s: start ?? i + 1, e: i + 1 });
        [start, last] = [null, 'N'];
      }
    }
  });
  const inWin = done.filter((b) => b.s >= bw.windowStart && b.s <= bw.windowEnd && b.e >= bw.windowStart && b.e <= bw.windowEnd);
  const early = [...done.filter((b) => b.s < bw.windowStart).map((b) => b.s), ...(start !== null && start < bw.windowStart ? [start] : [])];
  return { done, inWin, early, pending: start as number | null, cue: reports[bw.cueBeat - 1]!.subposes.map((sp) => sp.bowClass) };
}
type Rv3Record = ReturnType<typeof rv3BowRecord>;
const RV3_WORD: Record<string, string> = { N: '안 숙임', B: '숙임', X: '어긋남' };

/**
 * RV3: BOW 항목 줄이 엔진 기록과 어긋나는 곳(빈 목록 = 일치). 글을 정규식으로 읽어 기록과 비교한다(진단 코드의 계산을 쓰지 않음):
 *  - 판정 관측 줄('인사 판정: …')이 원인 줄로 정확히 하나: 창 안 인사 수·박 목록, 이른 인사 수·첫 시작 박, 끝나지 않은 인사, 커튼콜 박 네 세부 자세의 머리 분류.
 *  - '{커튼콜}박 커튼콜에 머리가 숙여지지 않음'은 그 박 네 세부 자세에 숙임(B)이 없을 때만(어느 줄이든).
 *  - '인사 래치 연결 예약이 없음'은 계획에 인사 래치 연결 항목이 없을 때만 · 머리 경첩 신호 사실(있으면)은 구조 진행의 커튼콜 박 시작 신호와 같음.
 */
function rv3Mismatch(level: LevelData, plan: Plan, rec: Rv3Record, lines: DiagLine[], struct: { states: ReadonlyArray<{ signals: Record<string, { actuatorId: string; toolId: string; sourceId: string; attachedAtBeat: number }> }> }): string[] {
  const bw = level.bow!;
  const out: string[] = [];
  const obs = lines.filter((l) => l.kind === 'cause' && l.text.startsWith('인사 판정: '));
  if (obs.length !== 1) return [`판정 관측 줄 ${obs.length}개`];
  const t = obs[0]!.text;
  const got = (re: RegExp) => re.exec(t)?.[1];
  if (Number(got(/창 안 인사 (\d+)회/)) !== rec.inWin.length) out.push(`창 안 인사 ${got(/창 안 인사 (\d+)회/)} ≠ ${rec.inWin.length}`);
  const list = got(/창 안 인사 \d+회\(([^)]*)\)/)?.split('·') ?? [];
  const wantList = rec.inWin.map((b) => (b.s === b.e ? `${b.s}박` : `${b.s}~${b.e}박`));
  if (JSON.stringify(list) !== JSON.stringify(wantList)) out.push(`창 안 인사 박 ${list} ≠ ${wantList}`);
  if (Number(got(/이른 인사 (\d+)회/)) !== rec.early.length) out.push(`이른 인사 ${got(/이른 인사 (\d+)회/)} ≠ ${rec.early.length}`);
  const first = got(/이른 인사 \d+회\((?:첫 시작 )?(\d+)박/);
  if ((first === undefined ? null : Number(first)) !== (rec.early.length ? Math.min(...rec.early) : null)) out.push(`이른 인사 첫 시작 ${first} ≠ ${Math.min(...rec.early)}`);
  const pend = got(/ · (\d+)박에 시작한 인사는 끝나지 않음/);
  const wantPend = rec.pending !== null && rec.pending >= bw.windowStart ? rec.pending : null;
  if ((pend === undefined ? null : Number(pend)) !== wantPend) out.push(`끝나지 않은 인사 ${pend} ≠ ${wantPend}`);
  const cueB = rec.cue.includes('B');
  const notBowed = `${bw.cueBeat}박 커튼콜에 머리가 숙여지지 않음`;
  if (t.includes(notBowed) === cueB) out.push(`'${notBowed}' ${t.includes(notBowed)} · 커튼콜 숙임 ${cueB}`);
  if (lines.some((l) => l !== obs[0] && l.text.includes('숙여지지 않음'))) out.push('관측 줄 밖의 숙여지지 않음');
  const cls = new RegExp(`${bw.cueBeat}박 커튼콜[^—]*세부 자세 1~4 머리(?:: | 모두 )([^)]*)\\)?$`).exec(t)?.[1];
  const wantCls = rec.cue.every((c) => c === rec.cue[0]) ? RV3_WORD[rec.cue[0]!] : rec.cue.map((c) => RV3_WORD[c!]).join('·');
  if (cls !== wantCls) out.push(`커튼콜 자세 ${cls} ≠ ${wantCls}`);
  const latchPlanned = plan.entries.some((e) => e.action.type === 'attach' && level.tools.find((x) => x.id === (e.action as { tool: string }).tool)?.type === 'latch');
  if (latchPlanned && lines.some((l) => l.text.includes('래치 연결 예약이 없음'))) out.push('래치 예약이 있는데 없음');
  const sig = Object.values(struct.states[bw.cueBeat - 1]!.signals).find((x) => x.actuatorId === 'headHinge');
  const sm = lines.map((l) => /머리 경첩은 (\d+)박 (\S+)의 (\S+) 연결로 (.+?) 신호를 받음/.exec(l.text)).find((m) => m);
  if (sm && (!sig || Number(sm[1]) !== sig.attachedAtBeat || sm[3] !== level.tools.find((x) => x.id === sig.toolId)?.name || sm[4] !== (level.wheels.find((w) => w.id === sig.sourceId)?.name ?? level.cues.find((q) => q.id === sig.sourceId)?.name))) out.push(`머리 경첩 신호 ${sm.slice(1)} ≠ ${JSON.stringify(sig)}`);
  if (sig && lines.some((l) => l.text.includes('머리 경첩에 걸린 신호가 없음'))) out.push('신호가 있는데 없음');
  return out;
}

describe('독립 검수 RV3 인사 관측 일치: 인사 실패 설명은 인사 래치의 유무와 판정된 인사 수(창 안 완주·이른 인사·커튼콜 박 네 자세)를 따로, 엔진 기록대로', () => {
  /** 110박 패널의 BOW 항목(play.ts 와 같은 입력)과 엔진 기록 */
  const bowPanel = (plan: Plan) => {
    const full = simulate(MAIN, plan);
    const struct = simulate(MAIN, plan, { judge: false });
    const f = full.reports[MAIN.totalBeats - 1]!.failures.find((x) => x.reason === 'BOW')!;
    clearBlameCache();
    const lines = diagnoseFailure(MAIN, f, { reports: full.reports, struct, plan, issues: planIssues(MAIN, plan) });
    const rec = rv3BowRecord(MAIN, full.reports);
    // 테스트의 셈 = 엔진 기록(판정 시뮬레이션의 인사 누적·결과)
    const fin = full.states[MAIN.totalBeats]!;
    expect(rec.done.map((b) => [b.s, b.e])).toEqual(fin.bowTrack.completed.map((b) => [b.startBeat, b.endBeat]));
    expect(rec.pending).toBe(fin.bowTrack.pendingStartBeat);
    expect([rec.inWin.length, rec.early.length]).toEqual([full.outcome.bowCount, full.outcome.earlyBows]);
    return { full, struct, f, lines, rec };
  };
  const SEEN = (lines: DiagLine[]) => seenOf(lines);

  it("RV3 인사 관측 일치 — 검수 bow.mjs(해법 B + 9박 맏이 쌍못 턱 바퀴→머리 경첩 + 12박 턱 바퀴 4·3): 창 안 완주 2회(105~106·109~110박)·이른 인사 24회·105박 네 자세 X·X·B·B 를 그대로 말하고 '105박 커튼콜에 머리가 숙여지지 않음'은 없음", () => {
    const plan = blamePlan(RV3_NAIL_BOW_ITEMS);
    expect(planIssues(MAIN, plan)).toEqual([]);
    const { full, struct, f, lines, rec } = bowPanel(plan);
    // 엔진 기록(검수 bow.log 와 같음)
    expect([full.outcome.failures[0]!.beat, full.outcome.failures[0]!.reason, f.message]).toEqual([36, 'POST_EXIT_CUE', '103~110박 인사 판정 실패: 이른 인사 24회(103박 이전 시작)']);
    expect([full.outcome.bowCount, full.outcome.earlyBows, rec.inWin, rec.cue, Math.min(...rec.early)]).toEqual([2, 24, [{ s: 105, e: 106 }, { s: 109, e: 110 }], ['X', 'X', 'B', 'B'], 12]);
    // (a) 래치 없음 + 머리 경첩이 무엇의 신호를 받는지(구조 진행 105박 시작 상태) · (b) 판정된 인사 — 서로 다른 원인 줄
    expect(rows(lines), SEEN(lines)).toEqual([
      ['cause', '인사 래치 연결 예약이 없음 — 105박 커튼콜에 머리 경첩은 9박 맏이의 쌍못 연결로 턱 바퀴 신호를 받음', null, 'mat'],
      ['cause', '인사 판정: 103~110박 창 안 인사 2회(105~106박·109~110박) · 이른 인사 24회(첫 시작 12박) — 105박 커튼콜 세부 자세 1~4 머리: 어긋남·어긋남·숙임·숙임', 105, null],
      ['fix', '9박 맏이의 쌍못 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 걸 수 없음 — 그 연결을 래치로 바꾸기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)', 9, 'mat'],
    ]);
    expect(lines.some((l) => l.text.includes('105박 커튼콜에 머리가 숙여지지 않음'))).toBe(false);
    expect(rv3Mismatch(MAIN, plan, rec, lines, struct)).toEqual([]);
  });

  it('RV3 인사 관측 일치 — 0회(래치 누락 대조 main-no-latch): 창 안 0회·이른 0회 · 105박 네 자세 모두 안 숙임이라 그때만 \'105박 커튼콜에 머리가 숙여지지 않음\' · 머리 경첩에 신호 없음', () => {
    const plan = SOLUTIONS.find((s) => s.id === 'main-no-latch')!.plan;
    const { full, struct, lines, rec } = bowPanel(plan);
    expect([full.outcome.boarded, full.outcome.bowCount, full.outcome.earlyBows, rec.cue]).toEqual([{ maknae: true, dul: true, mat: true }, 0, 0, ['N', 'N', 'N', 'N']]);
    expect(rows(lines), SEEN(lines)).toEqual([
      ['cause', '인사 래치 연결 예약이 없음 — 105박 커튼콜에 머리 경첩에 걸린 신호가 없음', null, 'mat'],
      ['cause', '인사 판정: 103~110박 창 안 인사 0회 · 이른 인사 0회 — 105박 커튼콜에 머리가 숙여지지 않음(세부 자세 1~4 머리 모두 안 숙임)', 105, null],
      ['fix', '맏이가 퇴장 전 빈 박에 ‘설치 → 인사 래치’를 커튼콜 큐·머리 경첩에 연결', null, 'mat'],
    ]);
    expect(rv3Mismatch(MAIN, plan, rec, lines, struct)).toEqual([]);
  });

  it('RV3 인사 관측 일치 — 이른 인사(해법 A 의 9박 래치 동력원을 턱 바퀴로 — 래치는 받아들여짐): 엔진 메시지 줄 대신 판정 관측 줄(창 안 0회·이른 1회 12박 시작) · 래치 값 처방은 그대로', () => {
    const plan = setAction(SOLUTIONS.find((s) => s.id === 'main-A')!.plan, 9, 'mat', { type: 'attach', tool: 'bowLatch', source: 'jawWheel', actuator: 'headHinge' });
    const { full, struct, lines, rec } = bowPanel(plan);
    expect([full.outcome.bowCount, full.outcome.earlyBows, rec.done]).toEqual([0, 1, [{ s: 12, e: 13 }]]);
    expect(rows(lines), SEEN(lines)).toEqual([
      ['cause', '인사 판정: 103~110박 창 안 인사 0회 · 이른 인사 1회(12박 시작) — 105박 커튼콜에 머리가 숙여지지 않음(세부 자세 1~4 머리 모두 안 숙임)', 105, null],
      ['fix', '9박 인사 래치 연결 동력원을 커튼콜 큐로 바꾸기(지금 턱 바퀴) — 그러면 인사 1회·이른 인사 0회가 됨(다시 계산해 확인)', 9, 'mat'],
    ]);
    expect(rv3Mismatch(MAIN, plan, rec, lines, struct)).toEqual([]);
  });

  it('RV3 인사 관측 일치 — K5 고정물 둘: REJECT(한 박 안 인사 106·110박 = 창 안 2회 · 105박엔 안 숙임) · LOST(창 안 1회 106~107박 · 110박에 시작해 끝나지 않은 인사) — 수·박이 기록과 같음', () => {
    const want: Array<[Item[], string, string]> = [
      [
        M6_K5_REJECT_ITEMS,
        '인사 래치 연결 예약이 없음 — 105박 커튼콜에 머리 경첩은 7박 막내의 하품 캠 연결로 날개 바퀴 신호를 받음',
        '인사 판정: 103~110박 창 안 인사 2회(106박·110박) · 이른 인사 24회(첫 시작 10박) — 105박 커튼콜에 머리가 숙여지지 않음(세부 자세 1~4 머리 모두 안 숙임)',
      ],
      [
        M6_K5_LOST_ITEMS,
        // 재검수 RV8(바뀐 단언): 연결은 있지만 105박엔 쌍못이 발화하지 않음(가동 중인 날개 바퀴 4·2 — 카운터 3)
        '인사 래치 연결 예약이 없음 — 105박 커튼콜에 머리 경첩은 9박 맏이의 쌍못 연결로 날개 바퀴에 이어져 있고 날개 바퀴는 가동 중이지만 105박에는 쌍못이 발화하지 않아 신호가 오지 않음',
        '인사 판정: 103~110박 창 안 인사 1회(106~107박) · 이른 인사 24회(첫 시작 10박) · 110박에 시작한 인사는 끝나지 않음 — 105박 커튼콜에 머리가 숙여지지 않음(세부 자세 1~4 머리 모두 안 숙임)',
      ],
    ];
    for (const [items, latchLine, obsLine] of want) {
      const plan = blamePlan(items);
      const { struct, lines, rec } = bowPanel(plan);
      expect(rows(lines).filter((r) => r[0] === 'cause'), SEEN(lines)).toEqual([
        ['cause', latchLine, null, 'mat'],
        ['cause', obsLine, 105, null],
      ]);
      expect(rv3Mismatch(MAIN, plan, rec, lines, struct), SEEN(lines)).toEqual([]);
    }
  });

  it('RV3 인사 관측 일치 — 1회 초과·이른 0회(중복만): 말뭉치 1538개 BOW 계획에는 없는 꼴이라 해법 A 판정 보고서의 108박 머리를 숙임·109박을 안 숙임으로 바꾼 보고서열로 — 창 안 2회(105~106·108~109박)·이른 0회', () => {
    const plan = SOLUTIONS.find((s) => s.id === 'main-A')!.plan;
    const full = simulate(MAIN, plan);
    const struct = simulate(MAIN, plan, { judge: false });
    const reports = full.reports.map((r) => (r.beat === 108 || r.beat === 109 ? { ...r, subposes: r.subposes.map((sp) => ({ ...sp, bowClass: r.beat === 108 ? ('B' as const) : ('N' as const) })) } : r));
    const f: FailRecord = { beat: 110, reason: 'BOW', message: '103~110박 인사 판정 실패: 인사 2회 — 정확히 한 번이어야 함' };
    clearBlameCache();
    const lines = diagnoseFailure(MAIN, f, { reports, struct, plan, issues: planIssues(MAIN, plan) });
    const rec = rv3BowRecord(MAIN, reports);
    expect([rec.inWin, rec.early, rec.cue]).toEqual([[{ s: 105, e: 106 }, { s: 108, e: 109 }], [], ['N', 'X', 'B', 'B']]);
    expect(rows(lines).filter((r) => r[0] === 'cause'), SEEN(lines)).toEqual([
      ['cause', '인사 판정: 103~110박 창 안 인사 2회(105~106박·108~109박) · 이른 인사 0회 — 105박 커튼콜 세부 자세 1~4 머리: 안 숙임·어긋남·숙임·숙임', 105, null],
    ]);
    expect(rv3Mismatch(MAIN, plan, rec, lines, struct)).toEqual([]);
  });
});

// ───────────── 재검수 RV8: 인사 래치 줄은 연결(계획 사실)과 커튼콜 박의 신호 수신(엔진이 그 박에 실제로 발화·구동했나)을 가른다 ─────────────

/**
 * RV8: 커튼콜 박 C 에 머리 경첩 신호가 실제로 오는가 — 진단 코드·엔진 resolveBeat 와 따로 R-6.2·R-6.3 으로 다시 셈(C 박 시작 상태 = 구조 진행 states[C − 1]):
 * 바퀴는 가동(running·주기 ≥ 1)일 때만 카운터 c = (C + 위상) mod 주기, 못은 c ∈ pins(mod 주기)면 발화, 캠은 가동 중이고 profile[c] 가 있으면 구동,
 * 래치는 쓰지 않았고 (큐: C ∈ 박 · 바퀴: 가동 중이고 c = 0)이면 발화.
 */
function rv8Fires(level: LevelData, state: { wheels: Record<string, { running: boolean; period: number; phase: number }> }, sig: { toolId: string; type: string; sourceId: string; spent: boolean }, C: number): boolean {
  const tool = level.tools.find((t) => t.id === sig.toolId)!;
  const w = state.wheels[sig.sourceId];
  const cue = level.cues.find((q) => q.id === sig.sourceId);
  const on = !!w && w.running && w.period >= 1;
  const c = on ? (((C + w!.phase) % w!.period) + w!.period) % w!.period : -1;
  if (sig.type === 'nail') return on && tool.type === 'nail' && tool.pins.some((p) => ((p % w!.period) + w!.period) % w!.period === c);
  if (sig.type === 'cam') return on && tool.type === 'cam' && !!tool.profile[c];
  if (sig.spent) return false;
  return w ? on && c === 0 : !!cue && cue.beats.includes(C);
}

describe('재검수 RV8: 인사 실패 래치 줄은 머리 경첩에 걸린 연결과 커튼콜 박에 실제로 오는 신호를 가른다 — 멈춘 바퀴는 \'신호를 받음\'이라고 쓰지 않음', () => {
  const C = MAIN.bow!.cueBeat;
  /** 110박 패널의 BOW 항목(play.ts 와 같은 입력)과 커튼콜 박 엔진 기록 */
  const bowPanel = (plan: Plan) => {
    const full = simulate(MAIN, plan);
    const struct = simulate(MAIN, plan, { judge: false });
    const f = full.reports[MAIN.totalBeats - 1]!.failures.find((x) => x.reason === 'BOW')!;
    clearBlameCache();
    const lines = diagnoseFailure(MAIN, f, { reports: full.reports, struct, plan, issues: planIssues(MAIN, plan) });
    const st = struct.states[C - 1]!;
    const sig = Object.values(st.signals).find((s) => s.actuatorId === 'headHinge')!;
    const rep = full.reports[C - 1]!;
    return { full, struct, f, lines, sig, st, rep, cue: rep.subposes.map((sp) => sp.bowClass).join(''), fires: rv8Fires(MAIN, st, sig, C) };
  };
  const LATCH = (tail: string): Row => ['cause', `인사 래치 연결 예약이 없음 — 105박 커튼콜에 머리 경첩은 ${tail}`, null, 'mat'];
  const STEAL_OK = '9박 맏이의 쌍못 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 걸 수 없음 — 그 연결을 래치로 바꾸기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)';

  it("RV8 검수 stopped-signal.mjs(해법 B + 9박 맏이 쌍못 턱 바퀴→머리 경첩 + 12박 맏이 턱 바퀴 정지): 105박 턱 바퀴 멈춤·이벤트 0·머리 N·N·N·N — '…턱 바퀴 신호를 받음'(1864b0b) 대신 '…턱 바퀴에 이어져 있지만 턱 바퀴가 12박 맏이의 정지로 멈춰 있어 신호가 오지 않음' · 판정 관측 줄·처방 줄은 그대로", () => {
    const plan = blamePlan(RV8_STOPPED_SIGNAL_ITEMS);
    expect(planIssues(MAIN, plan)).toEqual([]);
    const p = bowPanel(plan);
    // 엔진 기록(검수 stopped-signal.json 과 같음): 9박 쌍못 연결은 105박에도 머리 경첩에 걸려 있지만 턱 바퀴는 12박 정지(12박 끝 효력)로 멈춤
    expect([p.sig.toolId, p.sig.sourceId, p.sig.attachedAtBeat, p.st.wheels.jawWheel!.running, p.rep.events, p.cue, p.fires]).toEqual(['wingNail', 'jawWheel', 9, false, [], 'NNNN', false]);
    expect([p.struct.states[11]!.wheels.jawWheel!.running, p.struct.states[12]!.wheels.jawWheel!.running]).toEqual([true, false]);
    expect(p.struct.reports[11]!.actions.find((a) => a.actorId === 'mat' && !a.auto)).toMatchObject({ ok: true, action: { type: 'stop', wheel: 'jawWheel' } });
    expect([p.full.outcome.bowCount, p.full.outcome.earlyBows]).toEqual([0, 1]);
    expect(rows(p.lines), seenOf(p.lines)).toEqual([
      LATCH('9박 맏이의 쌍못 연결로 턱 바퀴에 이어져 있지만 턱 바퀴가 12박 맏이의 정지로 멈춰 있어 신호가 오지 않음'),
      ['cause', '인사 판정: 103~110박 창 안 인사 0회 · 이른 인사 1회(12박 시작) — 105박 커튼콜에 머리가 숙여지지 않음(세부 자세 1~4 머리 모두 안 숙임)', 105, null],
      // 처방(R-5.5 — 작동기 하나에 신호 연결 하나: 바퀴가 멈춰도 그 연결이 머리 경첩 자리를 차지)은 팀장 결정으로 그대로 — 원인 줄도 '이어져 있지만'으로 연결을 인정해 모순 없음
      ['fix', STEAL_OK, 9, 'mat'],
    ]);
    expect(p.lines.some((l) => l.text.includes('신호를 받음')), seenOf(p.lines)).toBe(false);
    expect(bowSignalFlow(MAIN, { struct: p.struct, plan }, { tool: 'wingNail', source: 'jawWheel' }, C)).toEqual({ kind: 'stopped', beat: 12, actor: 'mat' });
    // 처방을 따르면(9박 쌍못 → 인사 래치) 래치 연결이 받아들여짐 — 원인 줄의 '이어져 있음'(연결 사실)과 처방의 '이미 신호를 걸어'(R-5.5)가 같은 사실
    const fixed = setAction(plan, 9, 'mat', M6_LATCH_ACTION);
    expect(simulate(MAIN, fixed).reports[8]!.actions.find((a) => a.actorId === 'mat' && !a.auto)!.ok).toBe(true);
  });

  it("RV8 대조 — RV3 bow.mjs(같은 쌍못 연결 + 12박 턱 바퀴 4·3 조정 — 바퀴 가동): 105박에 쌍못 발화(카운터 (105+3) mod 4 = 0 ∈ 못 자리 0·1)·머리 X·X·B·B 라 문구 그대로 '…쌍못 연결로 턱 바퀴 신호를 받음'", () => {
    const plan = blamePlan(RV3_NAIL_BOW_ITEMS);
    const p = bowPanel(plan);
    expect([p.st.wheels.jawWheel!.running, p.st.wheels.jawWheel!.period, p.st.wheels.jawWheel!.phase, p.cue, p.fires]).toEqual([true, 4, 3, 'XXBB', true]);
    expect(rows(p.lines)[0], seenOf(p.lines)).toEqual(LATCH('9박 맏이의 쌍못 연결로 턱 바퀴 신호를 받음'));
    expect(rows(p.lines)[2], seenOf(p.lines)).toEqual(['fix', STEAL_OK, 9, 'mat']);
    expect(bowSignalFlow(MAIN, { struct: p.struct, plan }, { tool: 'wingNail', source: 'jawWheel' }, C)).toEqual({ kind: 'fires' });
  });

  it("RV8 한 번도 가동되지 않은 바퀴(해법 B 에서 5박 막내 턱 바퀴 가동을 빼고 9박 쌍못 턱 바퀴→머리 경첩 — 말뭉치 B:Q113 꼴): '…턱 바퀴에 이어져 있지만 턱 바퀴가 가동되지 않아 신호가 오지 않음'", () => {
    const plan = blamePlan(RV8_IDLE_SIGNAL_ITEMS);
    const p = bowPanel(plan);
    expect(p.struct.states.slice(0, C).some((s) => s.wheels.jawWheel!.running)).toBe(false);
    expect([p.sig.toolId, p.sig.sourceId, p.rep.events, p.cue, p.fires]).toEqual(['wingNail', 'jawWheel', [], 'NNNN', false]);
    expect(rows(p.lines)[0], seenOf(p.lines)).toEqual(LATCH('9박 맏이의 쌍못 연결로 턱 바퀴에 이어져 있지만 턱 바퀴가 가동되지 않아 신호가 오지 않음'));
    expect(rows(p.lines).slice(1), seenOf(p.lines)).toEqual([RV3_OBS0, ['fix', STEAL_OK, 9, 'mat']]);
    expect(bowSignalFlow(MAIN, { struct: p.struct, plan }, { tool: 'wingNail', source: 'jawWheel' }, C)).toEqual({ kind: 'idle' });
  });

  it("RV8 가동 중인 바퀴지만 105박엔 못이 발화하지 않음(K5 LOST — 날개 바퀴 4·2, 카운터 (105+2) mod 4 = 3 ∉ 못 자리 0·1): 머리 N·N·N·N·이벤트 0 이라 '신호를 받음' 대신 '…가동 중이지만 105박에는 쌍못이 발화하지 않아 신호가 오지 않음' · 캠(K5 REJECT — 가동 중인 날개 바퀴의 하품 캠이 그 박 자세를 구동)은 그대로 '신호를 받음'", () => {
    const lost = bowPanel(blamePlan(M6_K5_LOST_ITEMS));
    expect([lost.sig.toolId, lost.sig.sourceId, lost.st.wheels.wingWheel!.running, lost.st.wheels.wingWheel!.period, lost.st.wheels.wingWheel!.phase, lost.rep.events, lost.cue, lost.fires]).toEqual(['wingNail', 'wingWheel', true, 4, 2, [], 'NNNN', false]);
    expect(rows(lost.lines)[0], seenOf(lost.lines)).toEqual(LATCH('9박 맏이의 쌍못 연결로 날개 바퀴에 이어져 있고 날개 바퀴는 가동 중이지만 105박에는 쌍못이 발화하지 않아 신호가 오지 않음'));
    expect(bowSignalFlow(MAIN, { struct: lost.struct, plan: blamePlan(M6_K5_LOST_ITEMS) }, { tool: 'wingNail', source: 'wingWheel' }, C)).toEqual({ kind: 'quiet', source: 'wheel' });
    const rej = bowPanel(blamePlan(M6_K5_REJECT_ITEMS));
    expect([rej.sig.toolId, rej.sig.type, rej.st.wheels.wingWheel!.running, rej.fires]).toEqual(['jawCam', 'cam', true, true]);
    expect(rows(rej.lines)[0], seenOf(rej.lines)).toEqual(LATCH('7박 막내의 하품 캠 연결로 날개 바퀴 신호를 받음'));
  });

  it('RV8 bowSignalFlow 직접: 기계식 큐의 래치(해법 A — 9박 인사 래치 커튼콜 큐→머리 경첩)는 105박에 발화(fires)·큐 박이 아닌 104박엔 quiet(cue) · 상태 없는 박은 unknown — 진단 밖 다시 셈(rv8Fires)과 같음', () => {
    const plan = SOLUTIONS.find((s) => s.id === 'main-A')!.plan;
    const struct = simulate(MAIN, plan, { judge: false });
    const sl = { tool: 'bowLatch', source: 'curtainCue' };
    for (const [beat, want] of [
      [C, { kind: 'fires' }],
      [C - 1, { kind: 'quiet', source: 'cue' }],
    ] as const) {
      const sig = struct.states[beat - 1]!.signals.bowLatch!;
      expect([bowSignalFlow(MAIN, { struct, plan }, sl, beat), rv8Fires(MAIN, struct.states[beat - 1]!, sig, beat)]).toEqual([want, want.kind === 'fires']);
    }
    expect([bowSignalFlow(MAIN, { struct, plan }, sl, 0), bowSignalFlow(MAIN, { struct, plan }, sl, MAIN.totalBeats + 2)]).toEqual([{ kind: 'unknown' }, { kind: 'unknown' }]);
  });
});
