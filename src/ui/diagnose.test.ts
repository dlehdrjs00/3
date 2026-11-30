/**
 * 7단계 실패 패널 진단 회귀(화면 없이 — diagnoseFailure 줄 = 패널의 '원인'·'고칠 것' 줄, beat·actorId = [N박 보기] 가 고르는 박·배우).
 *  E1(b) 반사실 지목(R-12.14, 엔진 blameRoleCue): 잠금 뒤 걸쇠 유지 moved=false · 잠금 뒤 필수 박 큐 실패 · 교대 뒤 큐 실패가 섞인 의심.
 *        culprit 이 있으면 '{b}박 {배우}: {행동} — 이 행동을 빼면 {F}박(●) {부위} 큐가 통과함(다시 계산해 확인)' + 행동 종류별 처방[b박 보기],
 *        없으면 D2 지목(F 직전 마지막 장치·바퀴 행동, noop 제외) + '(이 행동 하나만 빼서는 고쳐지지 않음 — 여러 행동이 겹쳤을 수 있음)'.
 *  E2 교대 처방의 '맞는 자리의 장치' 단정은 probeRelink(다시 걸어 계산)로 교대가 성공할 때만(T1), 실패면 '…도 지금 자리로는 맞지 않음'(T2).
 *  캐시: 같은 계획·같은 역할·같은 실패 박의 반사실 계산은 한 번만(blameFor LRU).
 * 계획 고정물: tests/fixtures/blamePlans.ts(엔진·콘텐츠 담당 — o12Plans·o9Plans 재수출 포함). 기대 문구는 아래 표에 전문으로 적는다.
 */
import { describe, expect, it } from 'vitest';
import { planIssues, simulate, type FailRecord, type Plan } from '../core';
import { getLevel } from '../levels';
import {
  BLAME_CASES,
  BLAME_CONTROLS,
  M6_ITEMS,
  M7_ITEMS,
  M13_ITEMS,
  O12_ITEMS,
  RELINK_CASES,
  T1_ITEMS,
  blamePlan,
} from '../../tests/fixtures/blamePlans';
import { O12_CASES, o12Plan } from '../../tests/fixtures/o12Plans';
import { smallClampSpareFanItems } from '../../tests/fixtures/o9Plans';
import type { Item } from '../levels/solutions';
import { DIAG_BLAME_LIMITS, NO_SINGLE_FIX, NOT_CHECKED, blameFor, clearBlameCache, diagnoseFailure, handoverFixText, type DiagLine } from './diagnose';

const MAIN = getLevel('main');

type Row = [kind: 'cause' | 'fix', text: string, beat: number | null, actor: string | null];

function setup(items: Item[]) {
  const plan = blamePlan(items);
  const full = simulate(MAIN, plan);
  const struct = simulate(MAIN, plan, { judge: false });
  return { plan, full, struct, ctx: { reports: full.reports, struct, plan, issues: planIssues(MAIN, plan) } };
}

function diagOf(items: Item[], pick: (f: FailRecord) => boolean = () => true, opts?: Parameters<typeof diagnoseFailure>[3]) {
  const s = setup(items);
  const f = s.full.outcome.failures.find(pick)!;
  const lines = diagnoseFailure(MAIN, f, s.ctx, opts);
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
      ['fix', `${TAIL_HEAD}26박 가동 박과 바퀴 위상을 다시 맞추기`, 26, 'dul'],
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
      ['fix', `${TAIL_HEAD}24박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(필수 박 동작이 빠지지 않게 · 그 전 값 주기 2·위상 0)`, 24, 'dul'],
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
