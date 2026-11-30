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
 */
import { describe, expect, it } from 'vitest';
import { planIssues, simulate, type BlameResult, type FailRecord, type Plan } from '../core';
import { getLevel } from '../levels';
import {
  B1_NOTUNE_ITEMS,
  B1_PHASE_ITEMS,
  B1_WINGCELL_ITEMS,
  B1_WINGTUNE_ITEMS,
  B2_NOSTART_ITEMS,
  B2_REH1_ITEMS,
  B2_T1_NOSTART_ITEMS,
  IC_ITEMS,
  BLAME8_CASES,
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
  U6_ITEMS,
  X1_ITEMS,
  blamePlan,
} from '../../tests/fixtures/blamePlans';
import { O12_CASES, o12Plan } from '../../tests/fixtures/o12Plans';
import { smallClampSpareFanItems } from '../../tests/fixtures/o9Plans';
import { MAIN_A_ITEMS, REH1_A_ITEMS, SOLUTIONS, editItems, type Item } from '../levels/solutions';
import {
  DIAG_BLAME_LIMITS,
  DIAG_SUSPICION_LIMITS,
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
  type DiagLine,
} from './diagnose';
import { setAction, type Action } from '../core';

const MAIN = getLevel('main');

type Row = [kind: 'cause' | 'fix', text: string, beat: number | null, actor: string | null];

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
      // 8단계 G7: culprit·묶음이 없으면 처방 끝에도 단서(걸쇠 유지 갈래도 같음 — 필수 박 갈래와 같은 D2 대체 처방이라)
      ['fix', `${TAIL_HEAD}26박 가동 박과 바퀴 위상을 다시 맞추기${mayNotFixText(27)}`, 26, 'dul'],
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
      ['fix', `${TAIL_HEAD}24박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(필수 박 동작이 빠지지 않게 · 그 전 값 주기 2·위상 0)${mayNotFixText(27)}`, 24, 'dul'],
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
  const cases: Array<[string, Item[], Row[]]> = [
    [
      'O12(53박)',
      O12_ITEMS,
      [
        ['cause', '30박 둘째: 꼬리 바퀴 정지 — 이 행동을 빼면 31박(●) 꼬리 큐가 통과함(다시 계산해 확인)', 30, 'dul'],
        ['cause', '32박 둘째: 꼬리 바퀴 재가동', 32, 'dul'],
        ['fix', `${TAIL_HEAD}30박 정지·32박 재가동을 빼기(31박이 꼬리 필수 박(●)이라 바퀴가 멈추면 그 박 동작이 빠짐)`, 30, 'dul'],
      ],
    ],
    [
      'M13(86박)',
      M13_ITEMS,
      [
        ['cause', '40박 맏이: 날개 바퀴 정지 — 이 행동을 빼면 42박(●) 날개 큐가 통과함(다시 계산해 확인)', 40, 'mat'],
        ['fix', `${WING_HEAD}40박 정지를 빼거나 바로 다음 박(41박)에 재가동(멈춘 박이 빈 박(○)뿐이면 필수 박 동작이 빠지지 않음)`, 40, 'mat'],
      ],
    ],
  ];
  for (const [name, items, want] of cases) {
    it(`${name}: 오차 줄 다음에 culprit 줄, 첫 고칠 것 = culprit 처방`, () => {
      const { f, lines } = diagOf(items, (x) => x.reason === 'SUSPICION');
      const seen = seenOf(lines);
      expect(f.reason).toBe('SUSPICION');
      expect(lines[0]!.text, seen).toMatch(/^오차 \+4 \d+박/);
      const got = rows(lines).filter((r) => want.some((w) => w[1] === r[1]));
      expect(got, seen).toEqual(want);
      expect(lines.find((l) => l.kind === 'fix'), seen).toMatchObject({ beat: want[want.length - 1]![2], actorId: want[want.length - 1]![3] });
    });
  }
});

describe('7단계 E2: 교대 처방의 "맞는 자리의 장치"는 probeRelink 로 교대가 성공할 때만', () => {
  const NEAR = '연결된 장치가 목표와 거의 겹치지 않음: ';
  const C_PART = '또는 교대 전 박에 턱 부채(2레일·2열)의 바퀴 주기·위상(조정)이나 장치 자리를 확인 — 목표 윤곽과 겹치게';
  const HO = '막내: 턱 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — ';
  const WANT: Record<'T1' | 'T2', string> = {
    T1: `${HO}${NEAR}3박 못 연결을 맞는 자리의 장치(연결 안 된 빨래집게(2레일·1열))로 옮겨 걸기 / ${C_PART}`,
    T2: `${HO}${NEAR}창 안의 연결 안 된 장치(빨래집게(3레일·1열))도 지금 자리로는 맞지 않음(3박 못을 옮겨 걸어도 장치 IoU 0.52/0.51 < 0.80) — 목표 윤곽과 겹치는 칸에 장치를 두고 못·캠 연결 / ${C_PART}`,
  };
  for (const c of RELINK_CASES) {
    it(`${c.id}: 다시 걸면 교대 ${c.handoverOk ? '성공 → 지금 문구 유지' : '실패 → "…도 지금 자리로는 맞지 않음"'}, 첫 고칠 것 [3박 보기] = 막내`, () => {
      const { f, lines } = diagOf(c.items, (x) => x.reason === 'MISSED_BUS');
      const seen = seenOf(lines);
      expect(`${f.beat}박 ${f.actorId}`).toBe('20박 maknae');
      const fx = lines.find((l) => l.kind === 'fix')!;
      expect([fx.text, fx.beat, fx.actorId], seen).toEqual([WANT[c.id], 3, 'maknae']);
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
const umbrellaSusp = (b: number, errBeats: string): Row[] => [
  ['cause', `오차 +4 25박(${errBeats}) — 필수 박 부위 큐 실패 · 그림자 윤곽 IoU < 0.90`, 5, null],
  ['cause', cut(b, '맏이', '큰 우산을 2레일·3열에 설치', '21박(●) 꼬리 큐'), b, 'mat'],
  ['fix', intrude('꼬리', b, '큰 우산'), b, 'mat'],
  ['fix', ERR_FIX, 5, null],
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
    ['fix', intrude('턱', 40, '큰 우산'), 40, 'mat'],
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
    ['cause', '다른 부위도 어긋남: 날개 42박(●)부터 — 40박 맏이: 날개 바퀴 정지', 40, 'mat'],
    ['fix', `${TAIL_HEAD}30박 정지·32박 재가동을 빼기(31박이 꼬리 필수 박(●)이라 바퀴가 멈추면 그 박 동작이 빠짐)`, 30, 'dul'],
  ],
  // S1(G5 (1) 유지): 꼬리 역할 큐 culprit 20박 — 의심 반사실은 부르지 않음
  S1: [
    ['cause', '오차 +4 25박(5·7·21·22·23·24…) — 꼬리 제자리 실패 11박(빈 박에 움직임) · 필수 박 부위 큐 실패 · 그림자 윤곽 IoU < 0.90', 5, null],
    ['cause', cut(20, '둘째', '꼬리 바퀴를 주기 2·위상 1로 조정', '21박(●) 꼬리 큐'), 20, 'dul'],
    ['fix', `${TAIL_HEAD}20박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 2·위상 0)`, 20, 'dul'],
    ['fix', ERR_FIX, 5, null],
  ],
  // S3(G6): 꼬리 20박 지목 + 턱 12박 정지 줄
  S3: [
    ['cause', '오차 +4 25박(5·7·16·20·21·22…) — 꼬리 제자리 실패 10박(빈 박에 움직임) · 필수 박 부위 큐 실패 · 그림자 윤곽 IoU < 0.90', 5, null],
    ['cause', cut(20, '둘째', '꼬리 바퀴를 주기 2·위상 1로 조정', '21박(●) 꼬리 큐'), 20, 'dul'],
    ['cause', '다른 부위도 어긋남: 턱 16박(●)부터 — 12박 둘째: 턱 바퀴 정지', 12, 'dul'],
    ['fix', `${TAIL_HEAD}20박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 2·위상 0)`, 20, 'dul'],
    ['fix', ERR_FIX, 5, null],
  ],
  // S4(G6 (b)): 턱 12박 지목 + 날개 39박 교대 실패(엉뚱한 연결 예약이 아니라 원인 하나로 정해지지 않음 → [39박 보기] 맏이)
  S4: [
    ['cause', '오차 +4 25박(5·7·14·18·21·22…) — 턱 제자리 실패 7박(빈 박에 움직임) · 날개 제자리 실패 11박(빈 박에 움직임) · 필수 박 부위 큐 실패', 5, null],
    ['cause', cut(12, '둘째', '턱 바퀴를 주기 2·위상 0으로 조정', '14박(○) 턱 제자리'), 12, 'dul'],
    ['cause', '다른 부위도 어긋남: 날개 39박(●) 교대 실패부터 (원인 하나로 정해지지 않음)', 39, 'mat'],
    ['fix', `${JAW_HEAD}12박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 4·위상 0)`, 12, 'dul'],
  ],
  R1a: [
    ['cause', postCue(12, '턱', '0.56/0.98'), 12, null],
    ['cause', cut(9, '막내', '턱 바퀴 정지', '12박(●) 턱 큐'), 9, 'maknae'],
    ['cause', hoOk(8, '막내', '12박(●) 턱 큐'), 8, 'maknae'],
    ['fix', `${JAW_HEAD}9박 정지를 빼거나 바로 다음 박(10박)에 재가동(멈춘 박이 빈 박(○)뿐이면 필수 박 동작이 빠지지 않음)`, 9, 'maknae'],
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

  it('G7 필수 박 갈래(M11 + maxSims 0 — culprit·묶음 없음): 첫 고칠 것 끝에 "(이 행동 하나만 바꿔서는 고쳐지지 않을 수 있음 — 21박 앞 …)"', () => {
    const { lines } = diagOf(M11_ITEMS, () => true, { blame: { maxSims: 0 } });
    expect(rows(lines), seenOf(lines)).toEqual([
      ['cause', postCue(45, '꼬리', '0.35/0.25'), 45, null],
      ['cause', `18박 둘째: 꼬리 바퀴를 주기 4·위상 2로 조정 — 그 뒤 21박(●) 꼬리 큐부터 어긋남${NOT_CHECKED}`, 18, 'dul'],
      ['cause', '2박 둘째: 꼬리 바퀴를 주기 2·위상 0으로 조정', 2, 'dul'],
      ['cause', hoOk(19, '둘째', '21박(●) 꼬리 큐'), 19, 'dul'],
      [
        'fix',
        `${TAIL_HEAD}18박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(필수 박 동작이 빠지지 않게 · 그 전 값 주기 2·위상 0) (이 행동 하나만 바꿔서는 고쳐지지 않을 수 있음 — 21박 앞 장치 행동들을 함께 확인)`,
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
    T1P1: `${HO}${NEAR}창 안의 연결 안 된 장치(빨래집게(2레일·1열))는 자리는 맞음 — 3박 못을 그 장치로 옮겨 걸고 턱 바퀴 위상을 0으로 조정(교대 전 빈 박) / ${C_PART}`,
    T2: `${HO}${NEAR}창 안의 연결 안 된 장치(빨래집게(3레일·1열))도 지금 자리로는 맞지 않음(3박 못을 옮겨 걸어도 장치 IoU 0.52/0.51 < 0.80) — 목표 윤곽과 겹치는 칸에 장치를 두고 못·캠 연결 / ${C_PART}`,
  };
  for (const c of RELINK_PHASE_CASES) {
    it(`${c.id}: 패널 첫 고칠 것 전문 [3박 보기 막내] — ${c.handoverOk ? 'handoverOk(지금 문구)' : c.phaseFix ? `phaseFix 위상 ${c.phaseFix.phase}` : '그 밖(T2 문구)'}`, () => {
      const { f, lines } = diagOf(c.items, (x) => x.reason === 'MISSED_BUS');
      const seen = seenOf(lines);
      expect(`${f.beat}박 ${f.actorId}`).toBe('20박 maknae');
      const fx = lines.find((l) => l.kind === 'fix')!;
      expect([fx.text, fx.beat, fx.actorId], seen).toEqual([WANT[c.id], 3, 'maknae']);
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

  it('T1P1 처방 따라하기: 3박 못을 빨래집게로 옮겨 걸고 7박(턱 빈 박)에 막내가 턱 바퀴 위상 0 조정 → 8박 교대 성공', () => {
    const c = RELINK_PHASE_CASES.find((x) => x.id === 'T1P1')!;
    const items = editItems(T1P1_ITEMS, [[3, 'maknae']], [
      [3, 'maknae', { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'clamp' }],
      [c.realTune!.beat, c.realTune!.actor, { type: 'tune', wheel: 'jawWheel', period: 4, phase: 0 }],
    ]);
    const r = simulate(MAIN, blamePlan(items));
    expect(r.reports[7]!.handovers.find((h) => h.actorId === 'maknae')?.ok).toBe(true);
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
      ['fix', '의심(오차 +4·노출 +10)이 한도에 닿지 않게 — 9박 큰 우산 설치를 빼거나 그림자가 목표 윤곽·부위 창을 가리지 않는 칸에 두기', 9, 'mat'],
      ['fix', ERR_FIX, 5, null],
    ]);
    // 턱(12박부터)도 같은 9박 설치가 원인 → '다른 부위도' 줄 없음. 처방 따라하기: 9박 설치를 빼면 32박까지 실패 없음·의심 < 100
    const r = simulate(MAIN, { ...plan, entries: plan.entries.filter((e) => !(e.beat === 9 && e.actor === 'mat' && e.action.type === 'install')) });
    expect(r.reports.slice(0, 32).some((x) => x.failures.length)).toBe(false);
    expect(r.reports[31]!.suspicionAfter).toBe(8);
  });

  it('(3) U8 + 의심 반사실 시도 0: 일반 문구, 첫 고칠 것 [10박 보기](첫 오차 5박이 아니라 의심이 가장 많이 쌓인 10~32박 구간 시작) + 다른 부위 줄(턱 9박 설치)', () => {
    const { lines } = diagOf(U8_ITEMS, () => true, { suspicion: { maxSims: 0 } });
    expect(rows(lines), seenOf(lines)).toEqual([
      ['cause', '오차 +4 25박(5·7·10·11·12·13…) — 필수 박 부위 큐 실패 · 그림자 윤곽 IoU < 0.90', 5, null],
      ['cause', '다른 부위도 어긋남: 턱 12박(●)부터 — 9박 맏이: 큰 우산을 3레일·1열에 설치', 9, 'mat'],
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
      ['cause', '다른 부위도 어긋남: 꼬리 31박(●)부터 — 30박 둘째: 꼬리 바퀴 정지', 30, 'dul'],
      ['cause', '다른 부위도 어긋남: 날개 42박(●)부터 — 40박 맏이: 날개 바퀴 정지', 40, 'mat'],
      ['fix', `${JAW_HEAD}12박 정지를 빼거나 바로 다음 박(13박)에 재가동(멈춘 박이 빈 박(○)뿐이면 필수 박 동작이 빠지지 않음)`, 12, 'dul'],
    ]);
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
  for (const [id, tune] of [
    ['R1b(9박 조정 2·0)', { period: 2, phase: 0 }],
    ['R1d(9박 조정 4·1)', { period: 4, phase: 1 }],
  ] as const) {
    it(`${id}: 리허설 1 턱 — '바퀴 주기·위상·못 확인'(턱에 없는 '쌍못' 없음)`, () => {
      const items = editItems(REH1_A_ITEMS, [[9, 'maknae']], [
        [9, 'maknae', { type: 'tune', wheel: 'jawWheel', ...tune }],
        [10, 'maknae', walkOut],
      ]);
      const { f, lines } = diagOf(items, () => true, undefined, 'rehearsal1');
      expect([f.reason, f.roleId]).toEqual(['POST_EXIT_CUE', 'jaw']);
      const fx = lines.find((l) => l.kind === 'fix')!;
      expect([fx.text, fx.beat, fx.actorId], seenOf(lines)).toEqual(['턱 장치는 필수 박(●)에만 움직이고 빈 박(○)엔 멈춰 있어야 함 — 바퀴 주기·위상·못 확인', 9, 'maknae']);
      expect(lines.some((l) => l.text.includes('쌍못')), seenOf(lines)).toBe(false);
    });
  }

  it("역할별 신호 도구 이름(roleSignalText, 해법 A 40박): 턱 '못' · 꼬리 '꼬리 못' · 날개 '쌍못'", () => {
    const s = setup(MAIN_A_ITEMS);
    expect(MAIN.roles.map((r) => `${r.id}:${roleSignalText(MAIN, r.id, s.ctx, 40)}`)).toEqual(['jaw:못', 'tail:꼬리 못', 'wing:쌍못']);
  });

  it("의심 갈래 걸쇠 유지 처방(main-double-yawn 94박): '3박 막내가 맞춘 턱 바퀴(주기 2·위상 0)와 못 확인'", () => {
    const sol = SOLUTIONS.find((x) => x.id === 'main-double-yawn')!;
    const full = simulate(MAIN, sol.plan);
    const f = full.outcome.failures.find((x) => x.reason === 'SUSPICION')!;
    const lines = diagnoseFailure(MAIN, f, { reports: full.reports, struct: simulate(MAIN, sol.plan, { judge: false }), plan: sol.plan, issues: planIssues(MAIN, sol.plan) });
    const hold = lines.find((l) => l.kind === 'fix' && l.text.startsWith('턱 장치는 필수 박(●)에만'))!;
    expect([hold.text, hold.beat, hold.actorId]).toEqual(['턱 장치는 필수 박(●)에만 움직이고 빈 박(○)엔 멈춰 있어야 함 — 3박 막내가 맞춘 턱 바퀴(주기 2·위상 0)와 못 확인', 3, 'maknae']);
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
    expect(other.text).toBe('다른 부위도 어긋남: 턱 24박(●)부터 — 21박 맏이: 턱 바퀴 정지');
    expect([other.beat, other.actorId]).toEqual([21, 'mat']);
    // 역할 큐 반사실이 의심을 셌으므로 의심 반사실은 (2) 갈래 한 번
    expect(blameComputeCount.suspicion).toBe(1);
    const after = simulate(MAIN, setAction(plan, 12, 'dul', null));
    expect(after.outcome.failures.some((x) => x.reason === 'SUSPICION' && x.beat <= 34)).toBe(false);
    // 둘 다 따르면 성공
    expect(ok('main', setAction(setAction(plan, 12, 'dul', null), 21, 'mat', null))).toBe(true);
  });
});
