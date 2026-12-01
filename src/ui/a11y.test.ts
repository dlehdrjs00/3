/**
 * 7단계 E3 접근성·키 잔여 회귀(화면 없이 순수 함수): 진행 키 자동 반복 무시, 숫자 키 배우 선택 알림, 키 안내 문구,
 * 리허설 1 안내 박 진행 보류 판정·문구, 타임라인 배우 칸 오차(△) 문구, 퇴장 칸 '출구 출구' 중복 제거, 실패 원인 줄 표시 순서(O-16).
 */
import { describe, expect, it } from 'vitest';
import { cellLabel, planIssues, simulate, type Plan } from '../core';
import { getLevel, SOLUTIONS } from '../levels';
import { LATENCY9_CASES, blamePlan } from '../../tests/fixtures/blamePlans';
import {
  ACTOR_KEY_TEXT,
  actionTargetCell,
  actorSelectText,
  autoPassNote,
  cellErrorText,
  controlDisabled,
  DIAG_FILL_FALLBACK_MS,
  DIAG_PENDING_TEXT,
  DIAG_WORKER_TIMEOUT_MS,
  diagDisplayOrder,
  diagReadyText,
  diagResponseAction,
  diagResponseValid,
  diagRoute,
  diagSettled,
  type DiagSlotLike,
  ENTRY_KEY_TEXT,
  exitDesc,
  failPanelStale,
  failPanelStaleReason,
  fillFocusMove,
  fillKeepFocusVisible,
  HOLD_BUTTON_TITLE,
  holdStopsPlay,
  menuKeysText,
  mergeStaleReason,
  OVERLAY_TAB_TEXT,
  overlayKeyAllowed,
  plannedStepSatisfied,
  repeatBlocked,
  shortcutOf,
  STALE_PANEL_PLAN_TEXT,
  STALE_PANEL_REWIND_TEXT,
  stalePanelFocus,
  stalePanelText,
  STEP_KEY_TEXT,
  titleKeysText,
  tutorialHoldsBeat,
  tutorialHoldText,
  tutorialReplayFrom,
  type TutStepLike,
} from './a11y';
import { diagnoseFailure, errorCauses, type DiagLine } from './diagnose';
import { computeDiag, nextPending, type DiagRequest, type DiagWorkerIn } from './diagWorker';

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

// ───────────────────────────── 8단계 G8: 안내·패널 흐름 ─────────────────────────────

describe('G8-1 연속 재생 중 안내 보류(박 진행 단계에서 시작한 재생이 다음 보류 단계에서 멈춤)', () => {
  const L = getLevel('rehearsal1');
  const steps = L.tutorial ?? [];
  const byId = Object.fromEntries(steps.map((s) => [s.id, s])) as Record<string, TutStepLike>;

  it('사용자 재생: 박 뒤 단계가 tap·planned 면 멈춤(4/7 연결 예약·7/7 시작), beat 단계면 계속', () => {
    // 3/7(r1-beat1)에서 P → 1박 뒤 4/7(r1-attach) → 멈춤
    expect(holdStopsPlay(true, true, byId['r1-attach'])).toBe(true);
    // 6/7(r1-beat4)에서 P → 4박 뒤 7/7(r1-handover, tap) → 멈춤
    expect(holdStopsPlay(true, true, byId['r1-handover'])).toBe(true);
    expect(holdStopsPlay(true, true, byId['r1-tune'])).toBe(true);
    // 박 진행 단계에 머무는 동안(아직 그 박 전)은 계속
    expect(holdStopsPlay(true, true, byId['r1-beat1'])).toBe(false);
    expect(holdStopsPlay(true, true, byId['r1-beat4'])).toBe(false);
  });

  it('안내가 꺼졌거나 끝났으면, 또는 검수 훅 재생(userRun=false)이면 멈추지 않음', () => {
    expect(holdStopsPlay(true, false, byId['r1-attach'])).toBe(false);
    expect(holdStopsPlay(true, true, null)).toBe(false);
    expect(holdStopsPlay(false, true, byId['r1-attach'])).toBe(false);
    expect(holdStopsPlay(false, true, byId['r1-handover'])).toBe(false);
  });

  it('리허설 1 해법을 박마다 따라가면 사용자 재생이 멈추는 박은 4/7·7/7 에 들어설 때뿐', () => {
    // 안내 진행을 흉내: beat 단계는 커서가 그 박에 닿으면 다음 단계로, planned 단계는 이미 예약돼 있으면 넘김(G8-4), tap 은 멈춤
    const sol = SOLUTIONS.find((x) => x.id === 'reh1-A')!;
    const stopsAt = (startIdx: number, entries: ReadonlyArray<{ action: { type: string } }>): Array<{ beat: number; step: string }> => {
      let idx = startIdx;
      const out: Array<{ beat: number; step: string }> = [];
      for (let cursor = 1; cursor <= 8 && idx < steps.length; cursor++) {
        const st = steps[idx]!;
        if (st.until.kind === 'beat' && cursor >= st.until.beat) idx++;
        while (idx < steps.length && plannedStepSatisfied(steps[idx]!, entries)) idx++;
        if (holdStopsPlay(true, idx < steps.length, steps[idx])) {
          out.push({ beat: cursor, step: steps[idx]!.id });
          break;
        }
      }
      return out;
    };
    // 3/7 에서 1박 예약만 있음(처음 안내대로) → 1박 뒤 4/7 에서 멈춤
    const onlyShift = sol.plan.entries.filter((e) => e.beat === 1);
    expect(stopsAt(2, onlyShift)).toEqual([{ beat: 1, step: 'r1-attach' }]);
    // 6/7(1~3박 예약) 에서 재생 → 4박 뒤 7/7 에서 멈춤
    const upTo3 = sol.plan.entries.filter((e) => e.beat <= 3);
    let idx6 = steps.findIndex((s) => s.id === 'r1-beat4');
    expect(idx6).toBe(5);
    const r = (() => {
      for (let cursor = 2; cursor <= 8; cursor++) {
        const st = steps[idx6]!;
        if (st.until.kind === 'beat' && cursor >= st.until.beat) idx6++;
        if (holdStopsPlay(true, idx6 < steps.length, steps[idx6])) return { beat: cursor, step: steps[idx6]!.id };
      }
      return null;
    })();
    expect(r).toEqual({ beat: 4, step: 'r1-handover' });
    expect(upTo3.length).toBe(3);
  });
});

describe('G8-2 리허설 1 마지막 안내 문구', () => {
  it("7/7(r1-handover, tap)은 '‘시작’을 누르고 ‘재생’' — 보류 문구('‘시작’을 누르세요')와 맞음", () => {
    const st = (getLevel('rehearsal1').tutorial ?? []).find((s) => s.id === 'r1-handover')!;
    expect(st.until.kind).toBe('tap');
    expect(st.text.endsWith('다 예약했으면 ‘시작’을 누르고 ‘재생’!')).toBe(true);
    expect(st.text).not.toMatch(/다 예약하면 ‘재생’/);
    expect(tutorialHoldText(st, { tapLabel: '시작' })).toContain('‘시작’을 누르세요');
  });
});

describe('G8-3 낡은 실패 원인 패널 닫기', () => {
  it('계획이 바뀌거나 커서가 실패 박 아래로 가면 닫음', () => {
    // M6: 44박 패널을 연 채 🗑 로 24박 조정 삭제 → 계획 바뀜 + 커서 23
    expect(failPanelStale(44, true, 23)).toBe(true);
    // 행동 바로 실패 박 뒤(50박)에 예약 → 커서는 그대로지만 계획이 바뀜
    expect(failPanelStale(44, true, 44)).toBe(true);
    // Backspace·되감기 → 커서 43 < 44
    expect(failPanelStale(44, false, 43)).toBe(true);
    expect(failPanelStale(44, false, 0)).toBe(true);
  });

  it('계획이 그대로이고 커서가 실패 박 이상이면 유지, 패널이 없으면 해당 없음', () => {
    expect(failPanelStale(44, false, 44)).toBe(false);
    // 다시 연 패널(커서 50, 실패 44)에서 한 박 되감기 → 49 ≥ 44 유지
    expect(failPanelStale(44, false, 49)).toBe(false);
    expect(failPanelStale(null, true, 0)).toBe(false);
  });

  it('닫은 뒤 초점: 패널 안이었으면 한 박(쓸 수 없으면 대체 순서), 뒤 화면이었으면 그 자리', () => {
    const at = (cursor: number, total = 60) => controlDisabled({ cursor, total, playing: false, loading: false });
    expect(stalePanelFocus(true, at(23))).toBe('btn-step');
    // 마지막 박(되감기로 total 아래가 되지 않는 경우는 없지만) 한 박이 막히면 재생 → 되감기 → 메뉴
    expect(stalePanelFocus(true, at(60))).toBe('btn-rewind');
    expect(stalePanelFocus(false, at(23))).toBeNull();
  });

  it('#sr-live 문구', () => {
    expect(STALE_PANEL_PLAN_TEXT).toBe('계획이 바뀌어 실패 원인 창을 닫음 — 다시 진행해 확인');
  });

  it('겹침 창이 떠 있을 때의 키: Esc 는 늘, Backspace 는 비모달 실패 패널일 때만, 그 밖은 막음', () => {
    expect(overlayKeyAllowed('Escape', true)).toBe(true);
    expect(overlayKeyAllowed('Escape', false)).toBe(true);
    expect(overlayKeyAllowed('Backspace', false)).toBe(true);
    expect(overlayKeyAllowed('Backspace', true)).toBe(false);
    for (const k of ['n', 'N', ' ', 'p', '1', 'Enter', 'ArrowLeft']) {
      expect(overlayKeyAllowed(k, false), k).toBe(false);
      expect(overlayKeyAllowed(k, true), k).toBe(false);
    }
  });
});

describe('9단계 H7 낡은 패널 알림 — 계획 바뀜 / 되감기만', () => {
  it('까닭: 계획이 바뀌면(커서가 함께 되감겨도) plan, 계획은 그대로 커서만 실패 박 아래면 rewind, 그 밖은 null', () => {
    // M6 44박 패널을 연 채 🗑 로 24박 조정 삭제 → 계획 바뀜 + 커서 23
    expect(failPanelStaleReason(44, true, 23)).toBe('plan');
    // 실패 박 뒤에 예약(커서 그대로) → 계획 바뀜
    expect(failPanelStaleReason(44, true, 44)).toBe('plan');
    expect(failPanelStaleReason(44, true, 60)).toBe('plan');
    // 뒤 화면 '⏮ 되감기'·Backspace(계획 그대로) → 43 < 44
    expect(failPanelStaleReason(44, false, 43)).toBe('rewind');
    expect(failPanelStaleReason(44, false, 0)).toBe('rewind');
    // 실패 박 이상 + 계획 그대로 → 유지(다시 연 패널에서 한 박 되감기 50 → 49, 패널을 연 채 뒤 화면 '재생'·N 으로 진행)
    expect(failPanelStaleReason(44, false, 44)).toBeNull();
    expect(failPanelStaleReason(44, false, 49)).toBeNull();
    expect(failPanelStaleReason(44, false, 45)).toBeNull();
    // 패널 없음
    expect(failPanelStaleReason(null, true, 0)).toBeNull();
    expect(failPanelStaleReason(null, false, 0)).toBeNull();
  });

  it('failPanelStale 은 까닭이 있을 때와 같음(8단계 판정 그대로)', () => {
    for (const pb of [null, 1, 23, 44, 60])
      for (const pc of [true, false])
        for (const c of [0, 22, 23, 43, 44, 45, 60]) expect(failPanelStale(pb, pc, c), `${pb}|${pc}|${c}`).toBe(failPanelStaleReason(pb, pc, c) !== null);
  });

  it('알림 문구: 계획이 바뀌었으면 「계획이 바뀌어 …」, 되감기만이면 「되감아 …」', () => {
    expect(STALE_PANEL_REWIND_TEXT).toBe('되감아 실패 원인 창을 닫음 — 다시 진행해 확인');
    expect(stalePanelText('plan')).toBe(STALE_PANEL_PLAN_TEXT);
    expect(stalePanelText('rewind')).toBe(STALE_PANEL_REWIND_TEXT);
    expect(stalePanelText('rewind')).not.toMatch(/계획이 바뀌어/);
    // 두 문구 모두 같은 꼬리(다시 진행해 확인)
    for (const t of [STALE_PANEL_PLAN_TEXT, STALE_PANEL_REWIND_TEXT]) expect(t.endsWith('실패 원인 창을 닫음 — 다시 진행해 확인')).toBe(true);
  });

  it('같은 조작의 알림 여러 번: 계획이 한 번이라도 바뀌었으면 plan(되감기 문구가 계획 변경을 가리지 않음)', () => {
    expect(mergeStaleReason('rewind', 'plan')).toBe('plan');
    expect(mergeStaleReason('plan', 'rewind')).toBe('plan');
    expect(mergeStaleReason('rewind', 'rewind')).toBe('rewind');
    expect(mergeStaleReason('plan', null)).toBe('plan');
    expect(mergeStaleReason(null, 'rewind')).toBe('rewind');
    expect(mergeStaleReason(null, null)).toBeNull();
    // 복원(계획 잘라내기 → 그 박으로 goto): 계획 알림 뒤 커서 알림 → plan
    const seq = (evs: Array<[boolean, number]>) =>
      evs.reduce<ReturnType<typeof mergeStaleReason>>((r, [pc, c]) => mergeStaleReason(r, failPanelStaleReason(44, pc, c)), null);
    expect(seq([[true, 30], [false, 30]])).toBe('plan');
    // 되감기 뒤 같은 틱에 계획 변경 → plan
    expect(seq([[false, 43], [true, 43]])).toBe('plan');
    // 되감기만(한 박씩 두 번) → rewind
    expect(seq([[false, 43], [false, 42]])).toBe('rewind');
  });

  it('닫은 뒤 초점 규칙은 까닭과 무관(8단계 G8-3 그대로): 패널 안이었으면 한 박, 뒤 화면이었으면 그 자리', () => {
    const at = (cursor: number, total = 60) => controlDisabled({ cursor, total, playing: false, loading: false });
    // 패널 안 Backspace(되감기만) → 43박, 한 박
    expect(stalePanelFocus(true, at(43))).toBe('btn-step');
    // 뒤 화면 '⏮ 되감기'·Backspace → 그 자리
    expect(stalePanelFocus(false, at(43))).toBeNull();
  });
});

describe('G8-4 안내 다시 보기: 0박 되감기·이미 만족한 예약 단계 자동 통과', () => {
  const L = getLevel('rehearsal1');
  const steps = L.tutorial ?? [];
  const byId = Object.fromEntries(steps.map((s) => [s.id, s])) as Record<string, TutStepLike>;
  const sol = SOLUTIONS.find((x) => x.id === 'reh1-A')!;

  it('진행한 박이 있으면 0박부터, 이미 0박이면 그대로', () => {
    expect(tutorialReplayFrom(12)).toBe(0);
    expect(tutorialReplayFrom(1)).toBe(0);
    expect(tutorialReplayFrom(0)).toBeNull();
  });

  it('리허설 1 해법 계획(잠금 뒤 다시 보기): 옮기기(2레일·1열)·연결·조정 단계는 모두 만족', () => {
    expect(plannedStepSatisfied(byId['r1-shift']!, sol.plan.entries)).toBe(true);
    expect(plannedStepSatisfied(byId['r1-attach']!, sol.plan.entries)).toBe(true);
    expect(plannedStepSatisfied(byId['r1-tune']!, sol.plan.entries)).toBe(true);
    // tap·beat 단계는 자동 통과 대상이 아님
    for (const id of ['r1-panels', 'r1-beat1', 'r1-beat4', 'r1-handover']) expect(plannedStepSatisfied(byId[id]!, sol.plan.entries), id).toBe(false);
  });

  it('빈 계획·다른 칸 옮기기·연결 없음 → 그 단계는 자동으로 넘기지 않음(직접 예약)', () => {
    expect(plannedStepSatisfied(byId['r1-shift']!, [])).toBe(false);
    // 집게를 안 옮긴 대조 계획: 옮기기 단계는 남고 연결·조정은 만족
    const small = SOLUTIONS.find((x) => x.id === 'reh1-small-clamp')!;
    expect(plannedStepSatisfied(byId['r1-shift']!, small.plan.entries)).toBe(false);
    expect(plannedStepSatisfied(byId['r1-attach']!, small.plan.entries)).toBe(true);
    // 다른 칸(3레일·1열 = 제자리)으로 옮긴 계획
    const shift = sol.plan.entries.find((e) => e.action.type === 'shift')!;
    const wrong = [{ ...shift, action: { ...shift.action, cell: { r: 2, c: 0 } } }];
    expect(plannedStepSatisfied(byId['r1-shift']!, wrong)).toBe(false);
    expect(plannedStepSatisfied(byId['r1-attach']!, sol.plan.entries.filter((e) => e.action.type !== 'attach'))).toBe(false);
  });

  it('잠금 뒤 다시 보기 흐름: 0박 되감기 후 사용자가 멈출 곳은 1/7(다음)·3/7(1박)·6/7(4박)·7/7(시작)뿐 — 예약 단계에 갇히지 않음', () => {
    // 안내 진행 흉내: tap 은 사용자가 누름, beat 는 사용자가 진행, planned 는 계획이 만족하면 자동
    const waits: string[] = [];
    let idx = 0;
    let guard = 0;
    while (idx < steps.length && guard++ < 20) {
      const st = steps[idx]!;
      if (st.until.kind === 'planned') {
        expect(plannedStepSatisfied(st, sol.plan.entries), st.id).toBe(true);
        idx++;
        continue;
      }
      waits.push(st.id);
      idx++;
    }
    expect(waits).toEqual(['r1-panels', 'r1-beat1', 'r1-beat4', 'r1-handover']);
  });

  it('겨냥 칸: 설치·옮기기는 그 칸, 이동은 도착 칸(출구면 없음), 그 밖은 없음', () => {
    expect(actionTargetCell({ type: 'shift', cell: { r: 1, c: 0 } })).toEqual({ r: 1, c: 0 });
    expect(actionTargetCell({ type: 'install', cell: { r: 2, c: 3 } })).toEqual({ r: 2, c: 3 });
    expect(actionTargetCell({ type: 'move', path: [{ r: 1, c: 2 }, { r: 1, c: 3 }] })).toEqual({ r: 1, c: 3 });
    expect(actionTargetCell({ type: 'move', path: [{ r: 1, c: 2 }, { exit: 'trap' }] })).toBeNull();
    expect(actionTargetCell({ type: 'tune' })).toBeNull();
  });

  it('넘긴 단계 알림 문구', () => {
    expect(autoPassNote([2])).toBe('2단계는 이미 예약돼 넘김');
    expect(autoPassNote([4, 5])).toBe('4·5단계는 이미 예약돼 넘김');
    expect(autoPassNote([])).toBe('');
  });
});

describe('10단계 J7 실패 패널 먼저 표시·줄 나중 채움(초점·알림 판단)', () => {
  const P = (): DiagSlotLike => ({ pending: true, lines: 0, buttons: 0 });
  const R = (lines: number, buttons: number): DiagSlotLike => ({ pending: false, lines, buttons });

  it('대기 줄 문구·예비 시각', () => {
    expect(DIAG_PENDING_TEXT).toBe('원인 계산 중…');
    // rAF 가 멈춘 탭에서만 쓰는 예비 — 보이는 탭의 한 프레임(16ms)보다 길고, 사람이 기다림을 느끼기 전(1초 미만)
    expect(DIAG_FILL_FALLBACK_MS).toBeGreaterThan(16);
    expect(DIAG_FILL_FALLBACK_MS).toBeLessThan(1000);
  });

  it('diagSettled: 첫 대기 항목 앞까지만 정해짐 — 첫 버튼·첫 줄', () => {
    // 모두 대기: 아직 모름(초점은 패널 자체, 채운 뒤 알림)
    expect(diagSettled([P()])).toEqual({ button: null, line: null });
    expect(diagSettled([P(), P()])).toEqual({ button: null, line: null });
    // 앞 항목이 캐시로 바로 채워졌고 버튼이 있음 → 첫 버튼·첫 줄 모두 정해짐(뒤 항목은 그 뒤에 붙음)
    expect(diagSettled([R(3, 2), P()])).toEqual({ button: 0, line: 0 });
    // 앞 항목 줄은 있지만 버튼이 없음 → 첫 줄은 정해졌고 첫 버튼은 뒤 대기 항목에 있을 수 있어 모름
    expect(diagSettled([R(1, 0), P()])).toEqual({ button: null, line: 0 });
    // 앞 항목이 줄 없음 → 둘 다 뒤 항목에 달림
    expect(diagSettled([R(0, 0), P()])).toEqual({ button: null, line: null });
    // 모두 채움: 첫 버튼·첫 줄이 있는 항목, 없으면 아래 버튼 줄('row')·줄 없음('none')
    expect(diagSettled([R(0, 0), R(2, 1)])).toEqual({ button: 1, line: 1 });
    expect(diagSettled([R(2, 0), R(2, 1)])).toEqual({ button: 1, line: 0 });
    expect(diagSettled([R(0, 0), R(0, 0)])).toEqual({ button: 'row', line: 'none' });
    expect(diagSettled([R(1, 0)])).toEqual({ button: 'row', line: 0 });
    expect(diagSettled([])).toEqual({ button: 'row', line: 'none' });
  });

  it('앞 항목부터 채우는 모든 경우(항목 1~3개 × 줄 없음/버튼 없는 줄/버튼 있는 줄 × 캐시 여부): 한 번 정해진 것은 바뀌지 않고, 끝 값은 다 채운 DOM 의 첫 버튼·첫 줄', () => {
    const kinds: Array<[number, number]> = [
      [0, 0],
      [1, 0],
      [2, 1],
    ];
    let n = 0;
    for (let len = 1; len <= 3; len++) {
      const combos: Array<Array<[number, number]>> = [[]];
      for (let i = 0; i < len; i++) for (const c of combos.splice(0)) for (const k of kinds) combos.push([...c, k]);
      for (const combo of combos) {
        // 캐시 적중(바로 채움) 여부: 앞에서부터 k 개가 적중(나머지 대기)인 모든 경우 — showFailure 는 항목마다 캐시를 보지만 실제로는 앞 실패가 먼저 계산된다
        for (let cached = 0; cached <= len; cached++) {
          n++;
          const slots: DiagSlotLike[] = combo.map(([l, b], i) => (i < cached ? R(l, b) : P()));
          const want = diagSettled(combo.map(([l, b]) => R(l, b)));
          // DOM 의 첫 버튼(진단 버튼이 없으면 아래 버튼 줄)·첫 줄 — showFailure·fillDiag 의 card.querySelector('button') 과 같은 규칙
          const firstBtn = combo.findIndex(([, b]) => b > 0);
          const firstLine = combo.findIndex(([l]) => l > 0);
          expect(want).toEqual({ button: firstBtn < 0 ? 'row' : firstBtn, line: firstLine < 0 ? 'none' : firstLine });
          let seen = diagSettled(slots);
          const shellLine = seen.line;
          let announced = 0;
          for (let i = cached; i < len; i++) {
            slots[i] = R(combo[i]![0], combo[i]![1]);
            const now = diagSettled(slots);
            // 정해진 값은 바뀌지 않음(초점을 두 번 옮기거나 다른 줄을 알리지 않음)
            if (seen.button !== null) expect(now.button).toBe(seen.button);
            if (seen.line !== null) expect(now.line).toBe(seen.line);
            // 알림: 패널을 열 때 첫 줄이 대기였으면 첫 줄이 정해지는 순간 한 번(줄이 있을 때만)
            if (shellLine === null && seen.line === null && typeof now.line === 'number') announced++;
            seen = now;
          }
          expect(seen).toEqual(want);
          expect(announced).toBe(shellLine === null && typeof want.line === 'number' ? 1 : 0);
        }
      }
    }
    expect(n).toBe(3 * 2 + 9 * 3 + 27 * 4);
  });

  it('fillFocusMove: 초점이 그대로 패널 자체이고 첫 버튼이 정해졌을 때만 옮긴다(사용자가 옮겼으면 그대로)', () => {
    expect(fillFocusMove(true, 0)).toBe(true);
    expect(fillFocusMove(true, 2)).toBe(true);
    expect(fillFocusMove(true, 'row')).toBe(true);
    expect(fillFocusMove(true, null)).toBe(false);
    for (const b of [0, 1, 'row', null] as const) expect(fillFocusMove(false, b)).toBe(false);
  });

  it('fillKeepFocusVisible: 채우기 전에 패널 안 버튼으로 옮겨 둔 초점만 보이게(패널 자체·패널 밖이면 패널 스크롤을 건드리지 않음)', () => {
    // 껍데기에서 Tab → '⏮ 직전 박'(패널 안): 줄이 끼어 밀려도 초점 요소가 가려지지 않게
    expect(fillKeepFocusVisible(false, true)).toBe(true);
    // 초점이 패널 자체: 첫 버튼으로 옮길 차례(fillFocusMove) — 스크롤하지 않음(첫 고칠 것이 보이는 scrollTop 0 유지)
    expect(fillKeepFocusVisible(true, true)).toBe(false);
    // 초점이 패널 밖(뒤 화면으로 Tab·클릭): 패널을 건드리지 않음
    expect(fillKeepFocusVisible(false, false)).toBe(false);
    // 패널 자체와 패널 밖을 함께 만족하는 경우는 없지만, 있어도 하지 않음
    expect(fillKeepFocusVisible(true, false)).toBe(false);
    // 두 판단은 함께 참이 되지 않는다(초점을 옮기거나, 보이게 하거나, 아무것도 안 하거나)
    for (const onCard of [true, false]) for (const inCard of [true, false]) for (const b of [0, 'row', null] as const) {
      expect(fillFocusMove(onCard, b) && fillKeepFocusVisible(onCard, inCard)).toBe(false);
    }
  });

  it('diagReadyText: 그 항목의 첫 표시 줄(첫 고칠 것, 없으면 첫 원인)', () => {
    const c = (text: string) => ({ kind: 'cause' as const, text });
    const f = (text: string) => ({ kind: 'fix' as const, text });
    expect(diagReadyText([c('원인 A'), f('고칠 B'), c('원인 C'), f('고칠 D')])).toBe('고칠 것: 고칠 B');
    expect(diagReadyText([c('원인 A'), c('원인 C')])).toBe('원인: 원인 A');
    expect(diagReadyText([f('고칠 B')])).toBe('고칠 것: 고칠 B');
    expect(diagReadyText([])).toBe('');
  });

  /** 실패 하나의 진단(play.ts diagInput 과 같은 입력 — 실패 박까지의 판정) */
  const MAIN = getLevel('main');
  const diagOf = (plan: Plan, reportsTo?: number) => {
    const full = simulate(MAIN, plan);
    const struct = simulate(MAIN, plan, { judge: false });
    const issues = planIssues(MAIN, plan);
    const run = (fi: number) => {
      const f = full.outcome.failures.filter((x) => x.beat === full.outcome.failures[0]!.beat)[fi]!;
      const reports = full.reports.slice(0, reportsTo ?? f.beat);
      return diagnoseFailure(MAIN, f, { reports, struct, plan, issues });
    };
    return { full, run };
  };
  const strOf = (ls: DiagLine[]) => ls.map((l) => `${l.kind}|${l.beat}|${l.actorId}|${l.text}`).join('\n');

  it('줄을 미뤄 채워도 같은 줄: 그 사이 몇 박 더 진행했어도(입력 = 실패 박까지 판정) 같고, 첫 고칠 것 알림 = DOM 첫 줄', () => {
    const plan = SOLUTIONS.find((x) => x.id === 'main-late-maknae')!.plan;
    const { full, run } = diagOf(plan);
    const F = full.outcome.failures[0]!.beat;
    const now = run(0);
    const later = diagOf(plan, Math.min(full.reports.length, F + 5)).run(0);
    expect(strOf(later)).toBe(strOf(now));
    expect(now.length).toBeGreaterThan(0);
    const lead = now.find((l) => l.kind === 'fix');
    expect(diagReadyText(now)).toBe(lead ? `고칠 것: ${lead.text}` : `원인: ${now[0]!.text}`);
    // DOM 첫 줄(diagDisplayOrder 첫 번째)과 같은 줄을 알린다
    expect(diagReadyText(now)).toContain(now[diagDisplayOrder(now.map((l) => l.kind))[0]!]!.text);
  });

  it('실패 2개 패널(case174 45박): 앞 항목부터 채운 결과 = 뒤 항목만 먼저 계산한 결과(패널 공유 예산 순서가 같아 채우는 때·순서와 무관)', () => {
    const c = LATENCY9_CASES.find((x) => x.id === 'case174')!;
    const plan = blamePlan(c.items);
    const { full, run } = diagOf(plan);
    const fs = full.outcome.failures.filter((x) => x.beat === c.failBeat);
    expect(fs.length).toBe(2);
    const second0 = strOf(run(1)); // 뒤 항목 먼저(앞 항목은 그 안에서 같은 예산 순서로 먼저 진단됨)
    const first = strOf(run(0));
    const second1 = strOf(run(1)); // 앞 항목부터(fillDiag 순서)
    expect(second1).toBe(second0);
    expect(strOf(run(0))).toBe(first);
  });
});

describe('11단계 K1 진단 Worker(경로 고르기·요청 id·응답 확인·Worker 계산 = 동기 계산)', () => {
  it('diagRoute: Worker 가 있고 오류·끔이 없을 때만 Worker, 나머지는 모두 동기(10단계 J7 방식)', () => {
    for (const workerApi of [true, false]) {
      for (const broken of [true, false]) {
        for (const disabled of [true, false]) {
          expect(diagRoute({ workerApi, broken, disabled })).toBe(workerApi && !broken && !disabled ? 'worker' : 'sync');
        }
      }
    }
  });

  it('diagResponseAction: 기다리는 요청 id 의 응답만 채움(계산 실패면 동기로), 다른 id·기다리는 것 없음은 버림', () => {
    expect(diagResponseAction(7, 7, true)).toBe('apply');
    expect(diagResponseAction(7, 7, false)).toBe('fallback');
    // 취소(Esc·되감기·계획 변경) 뒤 — 기다리는 요청 없음: 늦게 온 응답은 패널에도 캐시에도 넣지 않는다
    expect(diagResponseAction(null, 7, true)).toBe('drop');
    expect(diagResponseAction(null, 7, false)).toBe('drop');
    // 새 패널(새 요청 8)을 기다리는 중 옛 요청 7 의 응답: 새 패널에 넣지 않는다(실패해도 새 패널을 동기로 돌리지 않음)
    expect(diagResponseAction(8, 7, true)).toBe('drop');
    expect(diagResponseAction(8, 7, false)).toBe('drop');
    // 요청 id 는 증가만 — 앞선 응답이 뒤 요청을 흉내 낼 수 없다
    for (let w = 1; w <= 5; w++) for (let g = 1; g <= 5; g++) expect(diagResponseAction(w, g, true) === 'apply').toBe(w === g);
  });

  it('요청 흐름 모형: 패널 A → 채우기 전 취소 → 패널 B 에서 A 응답이 먼저 와도 B 만 채움, B 응답 뒤 늦은 A 도 버림', () => {
    let waiting: number | null = null;
    let seq = 0;
    const filled: number[] = [];
    const open = () => (waiting = ++seq);
    const cancel = () => (waiting = null);
    const recv = (id: number, ok = true) => {
      const a = diagResponseAction(waiting, id, ok);
      if (a === 'apply') {
        filled.push(id);
        waiting = null;
      }
      return a;
    };
    const A = open();
    cancel();
    const B = open();
    expect(recv(A)).toBe('drop');
    expect(recv(B)).toBe('apply');
    expect(recv(A)).toBe('drop');
    expect(filled).toEqual([B]);
    // 같은 패널에 응답이 두 번 오면(있을 수 없지만) 두 번째는 버림
    expect(recv(B)).toBe('drop');
  });

  it('diagResponseValid: 대기 항목 수만큼 DiagLine 모양 줄 묶음일 때만', () => {
    const L = (o: Partial<DiagLine> = {}): DiagLine => ({ kind: 'fix', text: '고칠 것', beat: 3, actorId: 'maknae', ...o });
    expect(diagResponseValid([[L()], []], 2)).toBe(true);
    expect(diagResponseValid([[L({ beat: null, actorId: null, kind: 'cause' })]], 1)).toBe(true);
    expect(diagResponseValid([[L()]], 2)).toBe(false);
    expect(diagResponseValid(undefined, 1)).toBe(false);
    expect(diagResponseValid([[{ kind: 'fix', text: 3, beat: 1, actorId: null }]], 1)).toBe(false);
    expect(diagResponseValid([[{ kind: 'note', text: 'x', beat: 1, actorId: null }]], 1)).toBe(false);
    expect(diagResponseValid([[{ kind: 'fix', text: 'x', beat: '1', actorId: null }]], 1)).toBe(false);
    expect(diagResponseValid([null], 1)).toBe(false);
  });

  it('응답 기한: 가장 무거운 패널(0.2초 안팎)의 여러 배 — 멈춘 Worker 에 패널이 남지 않을 만큼 짧게', () => {
    expect(DIAG_WORKER_TIMEOUT_MS).toBeGreaterThanOrEqual(2000);
    expect(DIAG_WORKER_TIMEOUT_MS).toBeLessThanOrEqual(10000);
  });

  it('Worker 대기 요청(nextPending): 새 요청이 옛 대기 요청을 밀어냄·취소는 같은 id 만·예열은 그대로', () => {
    const R = (id: number): DiagRequest => ({ type: 'diag', id, levelId: 'main', plan: { levelId: 'main', entries: [] }, reports: [], failures: [] });
    const C = (id: number): DiagWorkerIn => ({ type: 'cancel', id });
    let next: DiagRequest | null = null;
    next = nextPending(next, R(1));
    expect(next?.id).toBe(1);
    next = nextPending(next, C(2)); // 다른 id 취소 — 그대로
    expect(next?.id).toBe(1);
    next = nextPending(next, R(2)); // 옛 요청 1(아직 시작 전)은 버려짐
    expect(next?.id).toBe(2);
    next = nextPending(next, { type: 'warm', levelId: 'main' });
    expect(next?.id).toBe(2);
    next = nextPending(next, C(2));
    expect(next).toBeNull();
    expect(nextPending(null, C(5))).toBeNull();
  });

  /** play.ts 동기 경로와 같은 입력: 판정 보고서 1..실패 박, Session.recomputeStruct 와 같은 구조 시뮬레이션·계획 점검 */
  const syncLines = (levelId: string, plan: Plan, fs: ReturnType<typeof simulate>['outcome']['failures'], reports: ReturnType<typeof simulate>['reports']) => {
    const L = getLevel(levelId);
    const struct = simulate(L, plan, { judge: false });
    const issues = planIssues(L, plan);
    return fs.map((f) => diagnoseFailure(L, f, { reports, struct, plan, issues }));
  };
  const str = (ls: DiagLine[][]) => ls.map((x) => x.map((l) => `${l.kind}|${l.beat}|${l.actorId}|${l.text}`).join('\n')).join('\n--\n');

  it('computeDiag(Worker 가 하는 계산) = 주 스레드 동기 계산: 늦은 막내(실패 1)·case174(같은 박 실패 2, 패널 순서)·뒤 항목만 보낸 경우', () => {
    const cases: Array<{ id: string; plan: Plan }> = [
      { id: 'main-late-maknae', plan: SOLUTIONS.find((x) => x.id === 'main-late-maknae')!.plan },
      { id: 'case174', plan: blamePlan(LATENCY9_CASES.find((x) => x.id === 'case174')!.items) },
    ];
    for (const c of cases) {
      const L = getLevel(c.plan.levelId);
      const full = simulate(L, c.plan);
      const F = full.outcome.failures[0]!.beat;
      const fs = full.outcome.failures.filter((f) => f.beat === F);
      const reports = full.reports.slice(0, F);
      // 구조화 복제를 거친 입력(postMessage 와 같음)
      const req: DiagRequest = structuredClone({ type: 'diag' as const, id: 1, levelId: L.id, plan: c.plan, reports, failures: fs });
      const res = computeDiag(req);
      expect(res.ok, c.id).toBe(true);
      expect(res.id).toBe(1);
      expect(str(res.lines!), c.id).toBe(str(syncLines(L.id, c.plan, fs, reports)));
      expect(res.lines!.some((ls) => ls.length > 0), c.id).toBe(true);
      // 대기 자리가 뒤 항목뿐(앞 항목은 캐시 적중)이어도 같은 줄 — diagnoseFailure 가 앞선 실패를 같은 예산 순서로 먼저 진단
      if (fs.length > 1) {
        const tail = computeDiag({ ...req, id: 2, failures: fs.slice(1) });
        expect(str(tail.lines!), c.id + ' 뒤 항목만').toBe(str(syncLines(L.id, c.plan, fs.slice(1), reports)));
      }
      // 예산 덮어쓰기(검수 훅) = diagnoseFailure 의 budget 선택과 같음
      const b96 = computeDiag({ ...req, id: 3, budget: 96 });
      const want96 = fs.map((f) =>
        diagnoseFailure(L, f, { reports, struct: simulate(L, c.plan, { judge: false }), plan: c.plan, issues: planIssues(L, c.plan) }, { budget: 96 }),
      );
      expect(str(b96.lines!), c.id + ' 예산 96').toBe(str(want96));
    }
  });

  it('computeDiag: 알 수 없는 레벨이면 ok:false(주 스레드가 동기 계산으로 물러섬), 같은 id 를 돌려줌', () => {
    const r = computeDiag({ type: 'diag', id: 9, levelId: 'no-such-level', plan: { levelId: 'no-such-level', entries: [] }, reports: [], failures: [] });
    expect(r.ok).toBe(false);
    expect(r.id).toBe(9);
    expect(typeof r.error).toBe('string');
  });
});
