/**
 * 7단계 E3 접근성·키 잔여 회귀(화면 없이 순수 함수): 진행 키 자동 반복 무시, 숫자 키 배우 선택 알림, 키 안내 문구,
 * 리허설 1 안내 박 진행 보류 판정·문구, 타임라인 배우 칸 오차(△) 문구, 퇴장 칸 '출구 출구' 중복 제거, 실패 원인 줄 표시 순서(O-16).
 */
import { describe, expect, it } from 'vitest';
import { cellLabel, simulate } from '../core';
import { getLevel, SOLUTIONS } from '../levels';
import {
  ACTOR_KEY_TEXT,
  actorSelectText,
  cellErrorText,
  diagDisplayOrder,
  ENTRY_KEY_TEXT,
  exitDesc,
  HOLD_BUTTON_TITLE,
  menuKeysText,
  OVERLAY_TAB_TEXT,
  repeatBlocked,
  shortcutOf,
  STEP_KEY_TEXT,
  titleKeysText,
  tutorialHoldsBeat,
  tutorialHoldText,
  type TutStepLike,
} from './a11y';
import { errorCauses } from './diagnose';

describe('E3-1 진행 키 자동 반복(e.repeat) 무시', () => {
  it('N·ㅜ·조합 중 KeyN·Space·P·ㅔ·Backspace·숫자 키의 반복은 막는다', () => {
    for (const [key, code] of [
      ['n', 'KeyN'],
      ['N', 'KeyN'],
      ['ㅜ', 'KeyN'],
      ['Process', 'KeyN'],
      [' ', 'Space'],
      ['Spacebar', 'Space'],
      ['p', 'KeyP'],
      ['ㅔ', 'KeyP'],
      ['Process', 'KeyP'],
      ['Backspace', 'Backspace'],
      ['1', 'Digit1'],
      ['3', 'Digit3'],
    ] as const) {
      expect(repeatBlocked(key, code, true), `${key}/${code}`).toBe(true);
      // 처음 누름(repeat=false)은 그대로 처리
      expect(repeatBlocked(key, code, false), `${key}/${code} 첫 누름`).toBe(false);
    }
  });

  it('그 밖의 키(화살표·Enter·Esc·글자·조합 중 다른 키)의 반복은 이 판정과 무관', () => {
    for (const [key, code] of [
      ['ArrowRight', 'ArrowRight'],
      ['Enter', 'Enter'],
      ['Escape', 'Escape'],
      ['a', 'KeyA'],
      ['Process', 'KeyA'],
      ['0', 'Digit0'],
    ] as const) {
      expect(repeatBlocked(key, code, true), key).toBe(false);
    }
  });

  it('단축키 판정(shortcutOf)은 그대로 — 반복 무시는 그 위에 얹힘', () => {
    expect(shortcutOf('n', 'KeyN')).toBe('step');
    expect(shortcutOf('p', 'KeyP')).toBe('play');
    expect(shortcutOf('Backspace', 'Backspace')).toBeNull();
  });
});

describe('E3-4 숫자 키 배우 선택·해제 알림', () => {
  it("선택 → '막내 선택 — 3박', 해제 → '배우 선택 해제'", () => {
    expect(actorSelectText('막내', 3)).toBe('막내 선택 — 3박');
    expect(actorSelectText('둘째', 12)).toBe('둘째 선택 — 12박');
    expect(actorSelectText(null, 3)).toBe('배우 선택 해제');
  });
});

describe('E3-7 키 안내 문구(첫 화면 바닥글·메뉴)', () => {
  const ENTRY = '무대에 들어오면 초점은 ‘행동 바로 건너뛰기’(안내가 있으면 ‘다음’) — Enter 로 행동 바';

  it('들어온 직후 초점 문구는 결정문 그대로, 숫자 키에 (다시 누르면 해제)', () => {
    expect(ENTRY_KEY_TEXT).toBe(ENTRY);
    expect(ACTOR_KEY_TEXT).toContain('(다시 누르면 해제)');
  });

  it('바닥글: 한 박 문구·들어온 직후 초점·숫자 키 해제, 옛 "첫 Tab" 문구 없음', () => {
    const t = titleKeysText();
    expect(t).toContain(STEP_KEY_TEXT);
    expect(t).toContain(ENTRY);
    expect(t).toContain('(다시 누르면 해제)');
    expect(t).not.toMatch(/첫 Tab/);
    expect(t).not.toMatch(/Space 한 박/);
  });

  it('메뉴: 같은 문구 + 실패 원인 패널은 Tab 이 밖으로 나갈 수 있음', () => {
    const m = menuKeysText();
    expect(m).toContain(STEP_KEY_TEXT);
    expect(m).toContain(ENTRY);
    expect(m).toContain('(다시 누르면 해제)');
    expect(m).toContain(OVERLAY_TAB_TEXT);
    expect(m).toContain('실패 원인 패널은 밖으로 나갈 수 있음');
    expect(m).not.toMatch(/첫 Tab/);
    expect(m).not.toMatch(/창이 떠 있으면 Tab 은 창 안에서만$/);
  });
});

describe('E3-8 리허설 1 안내 박 진행 보류', () => {
  const L = getLevel('rehearsal1');
  const steps = L.tutorial ?? [];

  it('보류 = 안내가 켜져 있고 tap·planned 단계, beat 단계(r1-beat1·r1-beat4)는 진행', () => {
    const want: Record<string, boolean> = {
      'r1-panels': true,
      'r1-shift': true,
      'r1-beat1': false,
      'r1-attach': true,
      'r1-tune': true,
      'r1-beat4': false,
      'r1-handover': true,
    };
    expect(steps.map((s) => s.id)).toEqual(Object.keys(want));
    for (const st of steps) expect(tutorialHoldsBeat(true, st), st.id).toBe(want[st.id]);
  });

  it('안내가 꺼졌거나(건너뛰기·마침) 단계가 없으면 보류 없음', () => {
    for (const st of steps) expect(tutorialHoldsBeat(false, st), st.id).toBe(false);
    expect(tutorialHoldsBeat(true, null)).toBe(false);
    expect(tutorialHoldsBeat(true, undefined)).toBe(false);
  });

  it('문구: tap 단계는 주 버튼, planned 단계는 행동(칸)을 예약, 끝은 ‘건너뛰기’ 안내', () => {
    const byId = Object.fromEntries(steps.map((s) => [s.id, s])) as Record<string, TutStepLike>;
    expect(tutorialHoldText(byId['r1-panels']!, { tapLabel: '다음' })).toBe(
      '먼저 안내를 따라 해 주세요 — ‘다음’을 누르세요. 안내를 끄려면 ‘건너뛰기’',
    );
    expect(tutorialHoldText(byId['r1-handover']!, { tapLabel: '시작' })).toBe(
      '먼저 안내를 따라 해 주세요 — ‘시작’을 누르세요. 안내를 끄려면 ‘건너뛰기’',
    );
    const shift = steps.find((s) => s.id === 'r1-shift')!;
    const cell = shift.until.kind === 'planned' && shift.until.cell ? cellLabel(L, shift.until.cell) : undefined;
    expect(cell).toBe('2레일·1열');
    expect(tutorialHoldText(shift, { cellName: cell })).toBe(
      '먼저 안내를 따라 해 주세요 — 장치 옮기기(2레일·1열)를 예약하세요. 안내를 끄려면 ‘건너뛰기’',
    );
    expect(tutorialHoldText(byId['r1-attach']!)).toBe('먼저 안내를 따라 해 주세요 — 못·캠 연결을 예약하세요. 안내를 끄려면 ‘건너뛰기’');
    expect(tutorialHoldText(byId['r1-tune']!)).toBe('먼저 안내를 따라 해 주세요 — 바퀴 주기·위상 조정을 예약하세요. 안내를 끄려면 ‘건너뛰기’');
    // tapLabel 생략 = '다음'
    expect(tutorialHoldText({ until: { kind: 'tap' } })).toContain('‘다음’을 누르세요');
    expect(HOLD_BUTTON_TITLE).toContain('건너뛰기');
  });
});

describe('E3-5 타임라인 배우 칸 오차(△) 문구', () => {
  it('오차 박이면 까닭과 함께, 까닭이 없으면 (윤곽·큐), 오차가 없으면 빈 글', () => {
    expect(cellErrorText(4, ['꼬리 큐 0.63'])).toBe('△ 오차 +4(꼬리 큐 0.63)');
    expect(cellErrorText(4, ['턱 큐 0.41', '윤곽 IoU 0.85'])).toBe('△ 오차 +4(턱 큐 0.41 · 윤곽 IoU 0.85)');
    expect(cellErrorText(4, [])).toBe('△ 오차 +4(윤곽·큐)');
    expect(cellErrorText(0, ['꼬리 큐 0.63'])).toBe('');
  });

  it('종합 무대 해법 A: 오차 박(5·7박 등)의 배우 칸 문구에 그 박의 까닭(부위 큐·윤곽)', () => {
    const L = getLevel('main');
    const sol = SOLUTIONS.find((x) => x.id === 'main-A')!;
    const sim = simulate(L, sol.plan);
    const errBeats = sim.reports.filter((r) => r.errorAdded).map((r) => r.beat);
    expect(errBeats.length).toBeGreaterThan(0);
    for (const n of errBeats) {
      const r = sim.reports[n - 1]!;
      const causes = errorCauses(L, r);
      const t = cellErrorText(r.errorAdded, causes);
      expect(t.startsWith('△ 오차 +4(')).toBe(true);
      if (causes.length) expect(t).toContain(causes[0]!);
    }
  });
});

describe('E3-6 퇴장 칸 설명의 출구 중복 제거', () => {
  it("'퇴장 출구' + 통과 → '출구' 한 번만", () => {
    expect(exitDesc('퇴장 출구', true)).toBe('퇴장 출구 통과·탑승');
    expect(exitDesc('퇴장 출구', false)).toBe('퇴장 출구 통과·막차 놓침');
    expect(exitDesc('퇴장 출구', true)).not.toMatch(/출구 출구/);
  });

  it('설명이 비었거나 다른 행동이면 출구를 붙인다', () => {
    expect(exitDesc('', true)).toBe('출구 통과·탑승');
    expect(exitDesc('걷기 1칸', false)).toBe('걷기 1칸 · 출구 통과·막차 놓침');
  });
});

describe('E3-9 실패 원인 줄 표시 순서(O-16): 첫 고칠 것 → 원인들 → 나머지 고칠 것', () => {
  it('원인 뒤에 있던 첫 고칠 것을 맨 앞으로, 원인끼리·고칠 것끼리 순서는 그대로', () => {
    expect(diagDisplayOrder(['cause', 'cause', 'cause', 'fix', 'fix'])).toEqual([3, 0, 1, 2, 4]);
    expect(diagDisplayOrder(['cause', 'fix', 'cause', 'fix'])).toEqual([1, 0, 2, 3]);
  });

  it('고칠 것이 없거나 이미 맨 앞이면 그대로', () => {
    expect(diagDisplayOrder(['cause', 'cause'])).toEqual([0, 1]);
    expect(diagDisplayOrder(['fix', 'cause', 'fix'])).toEqual([0, 1, 2]);
    expect(diagDisplayOrder([])).toEqual([]);
  });

  it('줄 수는 그대로(빠지거나 겹치는 줄 없음)', () => {
    const kinds = ['cause', 'fix', 'cause', 'cause', 'fix', 'fix'] as const;
    const o = diagDisplayOrder(kinds);
    expect([...o].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(kinds[o[0]!]).toBe('fix');
  });
});
