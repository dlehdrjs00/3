/**
 * 7단계 E3 접근성·키 잔여 회귀(화면 없이 순수 함수): 진행 키 자동 반복 무시, 숫자 키 배우 선택 알림, 키 안내 문구,
 * 리허설 1 안내 박 진행 보류 판정·문구, 타임라인 배우 칸 오차(△) 문구, 퇴장 칸 '출구 출구' 중복 제거, 실패 원인 줄 표시 순서(O-16).
 */
import { describe, expect, it } from 'vitest';
import { cellLabel, normalizePlan, planIssues, setAction, simulate, type BeatReport, type Plan } from '../core';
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
  DIAG_PARTNER_HEAD,
  isPartnerLine,
  diagReadyText,
  diagResponseAction,
  diagResponseValid,
  diagRoute,
  diagSettled,
  type DiagSlotLike,
  failAckKey,
  failuresKey,
  lruGet,
  lruPut,
  nextPanel,
  panelPending,
  panelStops,
  PREFETCH_CACHE_MAX,
  PREFETCH_DEBOUNCE_MS,
  prefetchKey,
  prefetchPlanKey,
  PREFETCH_RACE_MS,
  prefetchRaceDelay,
  prefetchStale,
  prefetchUse,
  raceFirst,
  raceLimitMs,
  raceStart,
  type RaceCanSend,
  waitRaceNext,
  waitRaceOwed,
  workerTrustNext,
  type WaitRace,
  type WaitRaceAction,
  type WaitRaceEvent,
  WORKER_RETRY_MAX,
  workerHealthNext,
  workerUsable,
  type WorkerHealth,
  type WorkerHealthEvent,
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
  cursorLockText,
  planEditBlock,
  PLAN_BEAT_LOCK_TEXT,
  resultDue,
  resultRearm,
  restoreDefaultBeat,
  FAIL_TAIL_TEXT,
  failTailText,
  resumeFailBeats,
} from './a11y';
// 재검수(1864b0b) RV6·RV7
import { overlayPauses, restoreOrigin, restoreReturn, type RestoreOrigin } from './a11y';
// 재검수(1864b0b) RV6 보강: 결과 창을 Esc·바깥 탭으로 닫은 뒤 '🏁 결과'
import { resultReopenVisible } from './a11y';
// 재재검수(a97aae9) O-112·O-115: 잠긴 커서의 'N박 보기' — 실패 맥락 복원 박·잠금 칩·초점
import {
  intentSelectors,
  jumpFocusPlan,
  keepFocusOnRedraw,
  LOCK_RESTORE_SELECTOR,
  lockedFailContext,
  lockedFailContextValid,
  lockedJumpText,
  lockRestoreLabel,
  lockRestoreTarget,
  lockRestoreText,
} from './a11y';
import { diagnoseFailure, errorCauses, type DiagLine } from './diagnose';
import { computeDiag, computePrefetch, nextPending, nextPrefetch, prefetchSteps, type DiagPrefetchRequest, type DiagRequest, type DiagWorkerIn } from './diagWorker';
import { Session } from './session';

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

  // 15단계 [V6] (O-82): 첫 고칠 것이 배우가 다른 묶음(두 편집)이면 그 '함께 고칠 것' 줄을 첫 고칠 것 바로 다음에(원인들 앞) — 첫 고칠 것은 그대로 맨 앞
  it('V6: 첫 고칠 것 바로 뒤(줄 순)에 이어진 함께 고칠 것 줄은 첫 고칠 것 바로 다음 — 원인·나머지 고칠 것의 상대 순서는 그대로', () => {
    const L = (kind: 'cause' | 'fix', text: string) => ({ kind, text });
    const yy42 = [
      L('cause', '45박 맏이 퇴장 거부'),
      L('cause', '39박 맏이 교대 실패'),
      L('fix', '날개 39박(●) 교대 실패 — 두 곳을 함께 고치기: 2박 … · 4박 … — 그러면 39박 날개 교대 성공(다시 계산해 확인)'),
      L('fix', '함께 고칠 것(2박 하품 캠 연결 바꾸기와 함께) — 맏이: 4박 …'),
      L('fix', '맏이: 날개 필수 박(●)에 ‘교대’가 성공해야 …'),
      L('fix', '맏이: 45박까지 출구에 닿도록 …'),
    ];
    expect(diagDisplayOrder(yy42)).toEqual([2, 3, 0, 1, 4, 5]);
    // kind 만 주면 예전 순서(함께 고칠 것을 알 수 없음)
    expect(diagDisplayOrder(yy42.map((l) => l.kind))).toEqual([2, 0, 1, 3, 4, 5]);
    // 여러 줄 이어지면 모두, 이어지지 않은(첫 고칠 것 뒤 다른 고칠 것 다음에 온) 함께 고칠 것은 제자리
    const two = [L('cause', 'c'), L('fix', 'f0'), L('fix', '함께 고칠 것(a와 함께) — x'), L('fix', '함께 고칠 것(b와 함께) — y'), L('fix', 'f1'), L('fix', '함께 고칠 것(f1과 함께) — z')];
    expect(diagDisplayOrder(two)).toEqual([1, 2, 3, 0, 4, 5]);
    // 함께 고칠 것이 첫 고칠 것 바로 뒤가 아니면(사이에 원인 줄) 제자리 — 원인은 그 처방의 줄이 아님
    const gap = [L('fix', 'f0'), L('cause', 'c'), L('fix', '함께 고칠 것(a와 함께) — x')];
    expect(diagDisplayOrder(gap)).toEqual([0, 1, 2]);
    // '함께 확인할 것'·'또는 —' 줄은 함께 고칠 것이 아님
    const other = [L('cause', 'c'), L('fix', 'f0'), L('fix', '함께 확인할 것 — 둘째: …'), L('fix', '또는 — 4박 둘째: …')];
    expect(diagDisplayOrder(other)).toEqual([1, 0, 2, 3]);
    expect(isPartnerLine('함께 고칠 것(7박 하품 캠 연결 빼기와 함께) — 맏이: 9박 …')).toBe(true);
    expect(isPartnerLine('함께 확인할 것 — 둘째: …')).toBe(false);
    expect(DIAG_PARTNER_HEAD).toBe('함께 고칠 것(');
    // 낭독(diagReadyText)은 첫 표시 줄 = 첫 고칠 것 그대로
    expect(diagReadyText(yy42)).toBe(`고칠 것: ${yy42[2]!.text}`);
    // 줄 수 그대로
    for (const ls of [yy42, two, gap, other]) expect([...diagDisplayOrder(ls)].sort((a, b) => a - b)).toEqual(ls.map((_, i) => i));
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

describe('12단계 L7 미리 진단(키 정규화·키 일치·대기 항목 목록·예측 낡음·캐시 한도·Worker 복구 상태 전이·미리 진단 = 지금 경로)', () => {
  const F = (beat: number, reason: string, actorId?: string, message = `${beat}박 ${reason}`) => ({ beat, reason, actorId, message });
  const R = (beat: number, failures: ReturnType<typeof F>[]) => ({ beat, failures });

  it('failAckKey·panelStops: afterBeat 와 같은 규칙 — 받아들인(계속 보기) 키 밖의 실패가 하나라도 있으면 멈춤', () => {
    expect(failAckKey({ reason: 'SUSPICION' })).toBe('SUSPICION:');
    expect(failAckKey({ reason: 'MISSED_BUS', actorId: 'maknae' })).toBe('MISSED_BUS:maknae');
    const fs = [F(45, 'SUSPICION'), F(45, 'MISSED_BUS', 'maknae')];
    expect(panelStops(fs, [])).toBe(true);
    expect(panelStops(fs, ['SUSPICION:'])).toBe(true);
    expect(panelStops(fs, new Set(['SUSPICION:', 'MISSED_BUS:maknae']))).toBe(false);
    expect(panelStops([], [])).toBe(false);
  });

  it('panelPending: 패널 순서 그대로 캐시 밖 항목만(주 스레드·Worker 가 같은 함수)', () => {
    const fs = [F(45, 'A'), F(45, 'B'), F(45, 'C')];
    expect(panelPending(fs, () => false)).toEqual(fs);
    expect(panelPending(fs, (f) => f.reason === 'B').map((f) => f.reason)).toEqual(['A', 'C']);
    expect(panelPending(fs, () => true)).toEqual([]);
  });

  it('nextPanel: from 박부터 처음 멈추는 박·그 박 실패 전부(받아들인 키만 있는 박은 건너뜀)', () => {
    const reps = [R(1, []), R(2, [F(2, 'X', 'a')]), R(3, []), R(4, [F(4, 'X', 'a'), F(4, 'Y')]), R(5, [F(5, 'Z')])];
    expect(nextPanel(reps, 1, [])).toEqual({ beat: 2, failures: [F(2, 'X', 'a')] });
    expect(nextPanel(reps, 3, [])?.beat).toBe(4);
    // 2박 X:a 를 받아들임 → 4박은 Y 가 새 실패라 멈추고, 항목은 그 박 실패 전부(X 포함)
    expect(nextPanel(reps, 3, ['X:a'])).toEqual({ beat: 4, failures: [F(4, 'X', 'a'), F(4, 'Y')] });
    expect(nextPanel(reps, 3, ['X:a', 'Y:'])?.beat).toBe(5);
    expect(nextPanel(reps, 6, [])).toBeNull();
    expect(nextPanel(reps, 1, ['X:a', 'Y:', 'Z:'])).toBeNull();
  });

  it('prefetchPlanKey: 같은 계획이면 편집 순서와 무관하게 같은 키, 다른 계획은 다른 키, 정규화 꼴이 아니면 null(미리 진단을 쓰지 않음)', () => {
    const base = SOLUTIONS.find((x) => x.id === 'main-B')!.plan;
    const a1 = setAction(setAction(base, 8, 'dul', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 0 }), 21, 'mat', { type: 'tune', wheel: 'wingWheel', period: 4, phase: 0 });
    const a2 = setAction(setAction(base, 21, 'mat', { type: 'tune', wheel: 'wingWheel', period: 4, phase: 0 }), 8, 'dul', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 0 });
    expect(prefetchPlanKey(a1)).not.toBeNull();
    expect(prefetchPlanKey(a1)).toBe(prefetchPlanKey(a2));
    // 되돌리기(같은 계획으로 돌아옴) — 같은 키
    const back = setAction(setAction(a1, 8, 'dul', null), 21, 'mat', null);
    const baseN = normalizePlan(base);
    expect(prefetchPlanKey(back)).toBe(prefetchPlanKey(baseN));
    expect(prefetchPlanKey(a1)).not.toBe(prefetchPlanKey(baseN));
    // 정규화 꼴이 아님(항목 순서 뒤집힘·같은 (박·배우) 중복) — null
    const rev = { levelId: a1.levelId, entries: [...a1.entries].reverse() };
    expect(prefetchPlanKey(rev)).toBeNull();
    const dup = { levelId: a1.levelId, entries: [...a1.entries, a1.entries[0]!] };
    expect(prefetchPlanKey(dup)).toBeNull();
    // 레벨이 다르면 다른 키
    expect(prefetchPlanKey({ levelId: 'rehearsal1', entries: [] })).not.toBe(prefetchPlanKey({ levelId: 'main', entries: [] }));
  });

  it('prefetchKey: 레벨·계획·실패 박·대기 항목(순서 포함)·예산이 모두 같을 때만 같은 키', () => {
    const base = { levelId: 'main', planKey: 'main|[]', beat: 45, failures: [F(45, 'A'), F(45, 'B', 'dul')], budget: undefined as number | undefined };
    const k = prefetchKey(base);
    expect(prefetchKey({ ...base })).toBe(k);
    expect(prefetchKey({ ...base, levelId: 'rehearsal2' })).not.toBe(k);
    expect(prefetchKey({ ...base, planKey: 'main|[1]' })).not.toBe(k);
    expect(prefetchKey({ ...base, beat: 44 })).not.toBe(k);
    expect(prefetchKey({ ...base, failures: [...base.failures].reverse() })).not.toBe(k);
    expect(prefetchKey({ ...base, failures: base.failures.slice(1) })).not.toBe(k);
    expect(prefetchKey({ ...base, failures: [F(45, 'A'), F(45, 'B', 'dul', '다른 문구')] })).not.toBe(k);
    expect(prefetchKey({ ...base, budget: 64 })).not.toBe(k);
    expect(prefetchKey({ ...base, budget: 64 })).toBe(prefetchKey({ ...base, budget: 64 }));
    // 대기 항목 키는 진단 캐시 키와 같은 필드(박·사유·배우·역할·문구) — 없는 배우·역할은 null 로 같게
    expect(failuresKey([{ beat: 1, reason: 'A', message: 'm' }])).toBe(failuresKey([{ beat: 1, reason: 'A', actorId: undefined, roleId: undefined, message: 'm' }]));
  });

  it('prefetchUse: 키 없음 → miss, 결과 있음 → hit, 계산 중인 미리 진단이 같은 키 → wait, 아니면 miss', () => {
    const ready = new Set(['k1']);
    const has = (k: string) => ready.has(k);
    expect(prefetchUse(null, has, 'k1')).toBe('miss');
    expect(prefetchUse('k1', has, null)).toBe('hit');
    expect(prefetchUse('k1', has, 'k2')).toBe('hit');
    expect(prefetchUse('k2', has, 'k2')).toBe('wait');
    expect(prefetchUse('k2', has, 'k3')).toBe('miss');
    expect(prefetchUse('k2', has, null)).toBe('miss');
  });

  it('prefetchStale: 커서가 from 앞으로 되감김·찾은 패널 박을 지남·받아들인 실패가 바뀜이면 낡음', () => {
    const pred = { from: 10, ackKey: '', beat: 30 as number | null | undefined };
    expect(prefetchStale(pred, { cursor: 9, ackKey: '' })).toBe(false); // 다음 박 10 = from
    expect(prefetchStale(pred, { cursor: 20, ackKey: '' })).toBe(false); // 재생 중(10 < 21 ≤ 30)
    expect(prefetchStale(pred, { cursor: 29, ackKey: '' })).toBe(false); // 다음 박이 그 패널 박
    expect(prefetchStale(pred, { cursor: 30, ackKey: '' })).toBe(true); // 패널 박을 지남(계속 보기)
    expect(prefetchStale(pred, { cursor: 5, ackKey: '' })).toBe(true); // from 앞으로 되감김
    expect(prefetchStale(pred, { cursor: 20, ackKey: 'SUSPICION:' })).toBe(true); // 받아들인 실패가 바뀜
    // 응답 전(beat 모름)·패널 없음(null): from 앞으로 되감길 때만
    expect(prefetchStale({ from: 10, ackKey: '' }, { cursor: 80, ackKey: '' })).toBe(false);
    expect(prefetchStale({ from: 10, ackKey: '', beat: null }, { cursor: 80, ackKey: '' })).toBe(false);
    expect(prefetchStale({ from: 10, ackKey: '', beat: null }, { cursor: 3, ackKey: '' })).toBe(true);
  });

  it('디바운스·캐시 한도 상수와 LRU(쓴 것은 뒤로, 넘치면 가장 오래 쓰지 않은 것부터 버림)', () => {
    expect(PREFETCH_DEBOUNCE_MS).toBeGreaterThanOrEqual(50);
    expect(PREFETCH_DEBOUNCE_MS).toBeLessThanOrEqual(400);
    expect(PREFETCH_CACHE_MAX).toBeGreaterThanOrEqual(2);
    expect(PREFETCH_CACHE_MAX).toBeLessThanOrEqual(32);
    const m = new Map<string, number>();
    expect(lruPut(m, 'a', 1, 3)).toEqual([]);
    lruPut(m, 'b', 2, 3);
    lruPut(m, 'c', 3, 3);
    expect(lruGet(m, 'a')).toBe(1); // a 를 씀 → 가장 최근
    expect(lruPut(m, 'd', 4, 3)).toEqual(['b']); // b 가 가장 오래 쓰지 않음
    expect([...m.keys()]).toEqual(['c', 'a', 'd']);
    expect(lruPut(m, 'c', 33, 3)).toEqual([]); // 같은 키는 갈아 끼움(크기 그대로)
    expect(m.get('c')).toBe(33);
    expect(lruGet(m, 'zz')).toBeUndefined();
    for (let i = 0; i < 50; i++) lruPut(m, `k${i}`, i, PREFETCH_CACHE_MAX);
    expect(m.size).toBe(PREFETCH_CACHE_MAX);
  });

  it('Worker 복구 상태 전이: 기한 넘김 → ping 확인 중(동기) → pong 이면 다시 Worker, 답이 없으면 멈춤(동기) → 무대 들어오기에 다시 확인, 오류는 끝까지 broken', () => {
    const run = (evs: WorkerHealthEvent[], h: WorkerHealth = 'ready') => evs.reduce((x, e) => workerHealthNext(x, e), h);
    expect(workerUsable('ready')).toBe(true);
    for (const h of ['probing', 'down', 'broken'] as WorkerHealth[]) expect(workerUsable(h)).toBe(false);
    expect(run(['timeout'])).toBe('probing');
    expect(run(['suspect'])).toBe('probing');
    expect(run(['timeout', 'pong'])).toBe('ready');
    expect(run(['timeout', 'probeTimeout'])).toBe('down');
    // 멈춘 환경(답하지 않는 Worker): 기한을 한 번 넘긴 뒤로는 확인 중·멈춤 — 다음 패널들은 기다리지 않고 동기
    expect(run(['timeout', 'probeTimeout', 'timeout', 'suspect'])).toBe('down');
    expect(run(['timeout', 'probeTimeout', 'retry'])).toBe('probing');
    expect(run(['timeout', 'probeTimeout', 'retry', 'pong'])).toBe('ready');
    // ready 에서 늦은 ping 기한·다시 확인은 아무것도 바꾸지 않음
    expect(run(['probeTimeout'])).toBe('ready');
    expect(run(['retry'])).toBe('ready');
    // 오류(스크립트 적재 실패 등)는 어디서든 broken, broken 은 무엇으로도 돌아오지 않음(11단계 K1 — 이 페이지는 동기)
    for (const h of ['ready', 'probing', 'down'] as WorkerHealth[]) expect(workerHealthNext(h, 'error')).toBe('broken');
    for (const e of ['timeout', 'suspect', 'pong', 'probeTimeout', 'retry'] as WorkerHealthEvent[]) expect(workerHealthNext('broken', e)).toBe('broken');
    expect(WORKER_RETRY_MAX).toBeGreaterThanOrEqual(1);
    expect(WORKER_RETRY_MAX).toBeLessThanOrEqual(5);
  });

  it('Worker 미리 진단 자리(nextPrefetch): 새 미리 진단이 옛 것을 밀어냄·취소는 같은 id 만·패널 요청과 따로(패널 요청 자리는 미리 진단이 건드리지 않음)', () => {
    const P = (id: number): DiagPrefetchRequest => ({ type: 'prefetch', id, levelId: 'main', plan: { levelId: 'main', entries: [] }, from: 1, acked: [] });
    const D = (id: number): DiagRequest => ({ type: 'diag', id, levelId: 'main', plan: { levelId: 'main', entries: [] }, reports: [], failures: [] });
    let pf: DiagPrefetchRequest | null = null;
    let dg: DiagRequest | null = null;
    const msg = (m: DiagWorkerIn) => {
      pf = nextPrefetch(pf, m);
      dg = nextPending(dg, m);
    };
    msg(P(1));
    msg(D(2));
    expect(pf!.id).toBe(1);
    expect(dg!.id).toBe(2);
    msg(P(3));
    expect(pf!.id).toBe(3);
    expect(dg!.id).toBe(2);
    msg({ type: 'cancel', id: 2 });
    expect(dg).toBeNull();
    expect(pf!.id).toBe(3);
    msg({ type: 'ping', id: 9 });
    msg({ type: 'warm', levelId: 'main' });
    expect(pf!.id).toBe(3);
    msg({ type: 'cancel', id: 3 });
    expect(pf).toBeNull();
  });

  /**
   * 지금 경로(주 스레드 패널)를 그대로 따라 함: Session(판정 캐시 — stepBeat 한 박씩)으로 from 박부터 한 박씩 진행하며 afterBeat 규칙(받아들인 키 밖의 실패)으로 멈추고,
   * 패널 대기 항목(캐시 없음)을 play.ts diag 와 같은 입력(판정 보고서 1..실패 박·Session.struct·issues·예산)으로 진단한다.
   */
  const panelNow = (plan: Plan, from: number, acked: string[], budget?: number) => {
    const L = getLevel(plan.levelId);
    const s = new Session(L, plan);
    s.goto(from - 1);
    while (s.cursor < s.total) {
      const rep = s.step()!;
      if (panelStops(rep.failures, acked)) {
        const pend = panelPending(rep.failures, () => false);
        const reports = s.reports().slice(0, rep.beat);
        const lines = pend.map((f) =>
          diagnoseFailure(L, f, { reports, struct: s.struct, plan: s.plan, issues: s.issues }, budget !== undefined ? { budget } : undefined),
        );
        return { beat: rep.beat, failures: pend, lines, key: prefetchKey({ levelId: L.id, planKey: prefetchPlanKey(s.plan)!, beat: rep.beat, failures: pend, budget }) };
      }
    }
    return null;
  };
  const str = (ls: DiagLine[][]) => ls.map((x) => x.map((l) => `${l.kind}|${l.beat}|${l.actorId}|${l.text}`).join('\n')).join('\n--\n');

  it('computePrefetch(Worker 미리 진단) = 지금 경로(Session 패널)와 같은 박·같은 대기 항목·같은 키·같은 줄 — 늦은 막내·case174(실패 2)·계속 보기 뒤 다음 패널·예산 64', () => {
    const late = normalizePlan(SOLUTIONS.find((x) => x.id === 'main-late-maknae')!.plan);
    const c174 = normalizePlan(blamePlan(LATENCY9_CASES.find((x) => x.id === 'case174')!.items));
    const cases: Array<{ id: string; plan: Plan; from: number; acked: string[]; budget?: number }> = [
      { id: 'late-maknae', plan: late, from: 1, acked: [] },
      { id: 'case174', plan: c174, from: 1, acked: [] },
      { id: 'case174 예산 64', plan: c174, from: 1, acked: [], budget: 64 },
    ];
    // 계속 보기 뒤: 첫 패널의 실패를 받아들이고 그 다음 박부터
    const first = panelNow(c174, 1, [])!;
    cases.push({ id: 'case174 계속 보기 뒤', plan: c174, from: first.beat + 1, acked: first.failures.map(failAckKey).sort() });
    let checked = 0;
    for (const c of cases) {
      const now = panelNow(c.plan, c.from, c.acked, c.budget);
      const req: DiagPrefetchRequest = structuredClone({ type: 'prefetch' as const, id: 5, levelId: c.plan.levelId, plan: c.plan, from: c.from, acked: c.acked, budget: c.budget });
      const r = computePrefetch(req);
      expect(r.ok, c.id).toBe(true);
      expect(r.id).toBe(5);
      if (!now) {
        expect(r.beat, c.id).toBeNull();
        continue;
      }
      checked++;
      expect(r.beat, c.id).toBe(now.beat);
      expect(failuresKey(r.failures!), c.id).toBe(failuresKey(now.failures));
      expect(r.key, c.id).toBe(now.key);
      expect(str(r.lines!), c.id).toBe(str(now.lines));
      expect(r.lines!.some((ls) => ls.length > 0), c.id).toBe(true);
      // 패널 Worker(11단계 K1 computeDiag)가 같은 항목을 계산해도 같은 줄
      const full = simulate(getLevel(c.plan.levelId), c.plan, { untilBeat: now.beat });
      const k1 = computeDiag({ type: 'diag', id: 6, levelId: c.plan.levelId, plan: c.plan, reports: full.reports, failures: now.failures, budget: c.budget });
      expect(str(k1.lines!), c.id + ' K1').toBe(str(r.lines!));
    }
    expect(checked).toBeGreaterThanOrEqual(3);
  });

  it('computePrefetch: 주 스레드가 판정해 둔 앞부분(1..k박 보고서·k박 끝 상태)을 받아 그 뒤부터 판정해도 0박부터와 같은 박·키·줄(k < 실패 박·k = 실패 박·k > 실패 박)', () => {
    const c174 = normalizePlan(blamePlan(LATENCY9_CASES.find((x) => x.id === 'case174')!.items));
    const L = getLevel('main');
    const req: DiagPrefetchRequest = { type: 'prefetch', id: 1, levelId: 'main', plan: c174, from: 1, acked: [] };
    const ref = computePrefetch(req);
    expect(ref.beat).toBe(45);
    const s = new Session(L, c174);
    for (const k of [0, 10, 44, 45, 60]) {
      s.ensure(k);
      const base = { reports: s.reports().slice(0, k) as BeatReport[], state: s.stateAt(k) };
      const r = computePrefetch(structuredClone({ ...req, id: 2, base }));
      expect(r.beat, `k=${k}`).toBe(ref.beat);
      expect(r.key, `k=${k}`).toBe(ref.key);
      expect(str(r.lines!), `k=${k}`).toBe(str(ref.lines!));
      if (k >= 45) expect(r.simMs ?? 0, `k=${k} 판정 없음`).toBe(0);
    }
    // from 이 앞부분 안쪽 뒤(계속 보기 뒤 — 45박 실패를 받아들임): 앞부분을 넘어 판정해 다음 패널
    const acked = ref.failures!.map(failAckKey).sort();
    const next0 = computePrefetch({ ...req, id: 3, from: 46, acked });
    const base = { reports: s.reports().slice(0, 60) as BeatReport[], state: s.stateAt(60) };
    const next1 = computePrefetch(structuredClone({ ...req, id: 4, from: 46, acked, base }));
    expect(next1.beat).toBe(next0.beat);
    expect(next1.key ?? null).toBe(next0.key ?? null);
  });

  it('prefetchSteps: 단계마다 쉬어도(Worker 의 취소 지점) 한 번에 끝까지 계산한 것과 같은 결과, 쉬는 지점이 판정·항목마다 있음', () => {
    const c174 = normalizePlan(blamePlan(LATENCY9_CASES.find((x) => x.id === 'case174')!.items));
    const req: DiagPrefetchRequest = { type: 'prefetch', id: 1, levelId: 'main', plan: c174, from: 1, acked: [] };
    const it = prefetchSteps(req);
    let yields = 0;
    let r = it.next();
    while (!r.done) {
      yields++;
      r = it.next();
    }
    const once = computePrefetch(req);
    expect(r.value.key).toBe(once.key);
    expect(str(r.value.lines!)).toBe(str(once.lines!));
    // 판정 16박마다 + 구조 앞 + 항목마다(실패 2) — 45박 실패면 2 + 1 + 2 = 5번 이상
    expect(yields).toBeGreaterThanOrEqual(1 + (r.value.failures?.length ?? 0));
  });

  it('computePrefetch: from 뒤 실패 없음 → beat null(줄 없음), 정규화 꼴이 아닌 계획·알 수 없는 레벨 → ok:false', () => {
    const okPlan = normalizePlan(SOLUTIONS.find((x) => x.id === 'main-A')!.plan);
    const r = computePrefetch({ type: 'prefetch', id: 1, levelId: 'main', plan: okPlan, from: 1, acked: [] });
    expect(r.ok).toBe(true);
    expect(r.beat).toBeNull();
    const rev = { levelId: okPlan.levelId, entries: [...okPlan.entries].reverse() };
    expect(computePrefetch({ type: 'prefetch', id: 2, levelId: 'main', plan: rev, from: 1, acked: [] }).ok).toBe(false);
    const bad = computePrefetch({ type: 'prefetch', id: 3, levelId: 'no-such', plan: { levelId: 'no-such', entries: [] }, from: 1, acked: [] });
    expect(bad.ok).toBe(false);
    expect(bad.id).toBe(3);
  });
});

describe('13단계 M3 미리 진단 기다림 경합(기한·상태 전이·먼저 온 결과 선택·늦은 결과 버림·같은 줄)', () => {
  /** 13단계 M3 의 네 상태(14단계 N3 이 miss·raceMiss·alt 를 더함 — 아래 N3 묶음) */
  const ALL_STATES = ['wait', 'race', 'panel', 'done'] as const satisfies readonly WaitRace[];
  const ALL_EVENTS: WaitRaceEvent[] = ['due', 'prefetchOk', 'prefetchBad', 'panelOk', 'panelBad', 'deadline'];
  /** 사건 열을 차례로 — 각 단계의 할 일과 끝 상태 */
  const run = (evs: Array<WaitRaceEvent | [WaitRaceEvent, boolean]>, s0: WaitRace = 'wait') => {
    let s = s0;
    const acts: WaitRaceAction[] = [];
    for (const e of evs) {
      const [ev, canSend] = Array.isArray(e) ? e : [e, true];
      const r = waitRaceNext(s, ev, canSend);
      s = r.state;
      acts.push(r.action);
    }
    return { state: s, acts };
  };

  it('기한 상수: 정상 미리 진단 Worker 시간(13단계 실측 최대 500ms — 12단계 382ms)의 2배 이상, 기한 + 무거운 패널 Worker 시간(~0.3초)이 1.5초 안, 응답 기한(5초)보다 작음', () => {
    expect(PREFETCH_RACE_MS).toBeGreaterThanOrEqual(2 * 500);
    expect(PREFETCH_RACE_MS + 300).toBeLessThan(1500);
    expect(PREFETCH_RACE_MS).toBeLessThan(DIAG_WORKER_TIMEOUT_MS);
  });

  it('prefetchRaceDelay: 보낸 지 age ms — 기한까지 남은 시간(이미 넘겼으면 0, 이상한 값은 0으로 봄)', () => {
    expect(prefetchRaceDelay(0)).toBe(PREFETCH_RACE_MS);
    expect(prefetchRaceDelay(850, 1000)).toBe(150); // 실제 흐름(편집 → 1초 → 한 박): 열 때 이미 850ms — 150ms 뒤 경합
    expect(prefetchRaceDelay(50, 1000)).toBe(950); // 차가운 흐름(넣자마자): 열 때 50ms — 정상 미리 진단(< 0.4초)이 먼저 옴
    expect(prefetchRaceDelay(1000, 1000)).toBe(0);
    expect(prefetchRaceDelay(4000, 1000)).toBe(0);
    expect(prefetchRaceDelay(-5, 1000)).toBe(1000);
    expect(prefetchRaceDelay(Number.NaN, 1000)).toBe(1000);
    expect(prefetchRaceDelay(100, 0)).toBe(0);
    expect(prefetchRaceDelay(100, Number.NaN)).toBe(PREFETCH_RACE_MS - 100);
  });

  it('상태 전이 표 전체(4 상태 × 6 사건 × 보낼 수 있음/없음)', () => {
    const table: Record<(typeof ALL_STATES)[number], Partial<Record<WaitRaceEvent, [string, string]>>> = {
      wait: { due: ['race/send', 'done/sync'], prefetchOk: ['done/applyPrefetch', 'done/applyPrefetch'], prefetchBad: ['panel/send', 'done/sync'], panelOk: ['wait/drop', 'wait/drop'], panelBad: ['wait/drop', 'wait/drop'], deadline: ['done/timeout', 'done/timeout'] },
      race: { due: ['race/none', 'race/none'], prefetchOk: ['done/applyPrefetch', 'done/applyPrefetch'], prefetchBad: ['panel/none', 'panel/none'], panelOk: ['done/applyPanel', 'done/applyPanel'], panelBad: ['done/sync', 'done/sync'], deadline: ['done/timeout', 'done/timeout'] },
      panel: { due: ['panel/none', 'panel/none'], prefetchOk: ['panel/drop', 'panel/drop'], prefetchBad: ['panel/drop', 'panel/drop'], panelOk: ['done/applyPanel', 'done/applyPanel'], panelBad: ['done/sync', 'done/sync'], deadline: ['done/timeout', 'done/timeout'] },
      done: { due: ['done/none', 'done/none'], prefetchOk: ['done/drop', 'done/drop'], prefetchBad: ['done/drop', 'done/drop'], panelOk: ['done/drop', 'done/drop'], panelBad: ['done/drop', 'done/drop'], deadline: ['done/none', 'done/none'] },
    };
    for (const s of ALL_STATES)
      for (const ev of ALL_EVENTS)
        [true, false].forEach((canSend, k) => {
          const r = waitRaceNext(s, ev, canSend);
          expect(`${r.state}/${r.action}`, `${s} + ${ev} (보냄 ${canSend})`).toBe(table[s][ev]![k]);
        });
  });

  it('흐름: 정상 wait 은 경합 없이 미리 진단으로 채움 / 멈춘 미리 진단은 기한에 패널 Worker 로 보내 그 응답으로 채우고, 늦게 온 미리 진단은 버림', () => {
    expect(run(['prefetchOk'])).toEqual({ state: 'done', acts: ['applyPrefetch'] });
    expect(run(['due', 'panelOk', 'prefetchOk'])).toEqual({ state: 'done', acts: ['send', 'applyPanel', 'drop'] });
    // 저사양 기기에서 느린 미리 진단: 기한 뒤 보냈지만 미리 진단이 먼저 옴 → 그 줄, 늦게 온 패널 응답은 버림
    expect(run(['due', 'prefetchOk', 'panelOk'])).toEqual({ state: 'done', acts: ['send', 'applyPrefetch', 'drop'] });
  });

  it('먼저 온 결과 선택: 기한 뒤 두 응답이 어느 순서로 와도 채움은 정확히 한 번(먼저 온 쪽), 다른 쪽은 버림', () => {
    const oks: WaitRaceEvent[] = ['prefetchOk', 'panelOk'];
    for (const order of [oks, [...oks].reverse()]) {
      const r = run(['due', ...order]);
      expect(r.acts.filter((a) => a === 'applyPrefetch' || a === 'applyPanel'), order.join('→')).toHaveLength(1);
      expect(r.acts[1], order.join('→')).toBe(order[0] === 'prefetchOk' ? 'applyPrefetch' : 'applyPanel');
      expect(r.acts[2], order.join('→')).toBe('drop');
    }
    // 채운 뒤에는 어떤 사건도 다시 채우지 않음(늦은 응답·기한·경합 기한)
    for (const ev of ALL_EVENTS) expect(['drop', 'none']).toContain(waitRaceNext('done', ev, true).action);
  });

  it('한쪽 실패: 미리 진단이 실패하면 패널 Worker 를 기다리고, 경합 중 패널 Worker 가 실패하면 기한을 넘긴 미리 진단을 더 기다리지 않고 동기', () => {
    expect(run(['due', 'prefetchBad', 'panelOk'])).toEqual({ state: 'done', acts: ['send', 'none', 'applyPanel'] });
    expect(run(['due', 'panelBad', 'prefetchOk'])).toEqual({ state: 'done', acts: ['send', 'sync', 'drop'] });
    // 기한 전 미리 진단 실패(키 어긋남·오류·취소·멈춤 판정): 12단계 L7 rerouteFill 과 같음 — 패널 Worker 로(보낼 수 없으면 동기)
    expect(run(['prefetchBad', 'panelOk'])).toEqual({ state: 'done', acts: ['send', 'applyPanel'] });
    expect(run([['prefetchBad', false]])).toEqual({ state: 'done', acts: ['sync'] });
    // 패널 Worker 를 쓸 수 없는 때(확인 중·멈춤·오류) 기한 — 동기 경로
    expect(run([['due', false], 'prefetchOk'])).toEqual({ state: 'done', acts: ['sync', 'drop'] });
  });

  it('둘 다 무응답: 패널 기한에 기다리던 쪽 모두 기한 넘김(복구 — 새 Worker·ping)하고 동기 경로(12단계 L7 (b) 그대로)', () => {
    const r = run(['due', 'deadline']);
    expect(r).toEqual({ state: 'done', acts: ['send', 'timeout'] });
    expect(waitRaceOwed('race')).toEqual({ prefetch: true, panel: true });
    expect(waitRaceOwed('wait')).toEqual({ prefetch: true, panel: false });
    expect(waitRaceOwed('panel')).toEqual({ prefetch: false, panel: true });
    expect(waitRaceOwed('done')).toEqual({ prefetch: false, panel: false });
    // 미리 진단만 실패한 뒤 패널 Worker 도 무응답: 패널 쪽만
    const r2 = run(['due', 'prefetchBad', 'deadline']);
    expect(r2.acts.at(-1)).toBe('timeout');
  });

  it('어느 사건 열에서도 채움(apply·sync·timeout)은 최대 한 번이고, 채운 뒤 상태는 done(늦은 응답이 줄을 바꾸지 않음)', () => {
    // 길이 4 까지의 모든 사건 열 × 보낼 수 있음/없음
    const evs = ALL_EVENTS;
    const fills = new Set<WaitRaceAction>(['applyPrefetch', 'applyPanel', 'sync', 'timeout']);
    let n = 0;
    const walk = (s: WaitRace, depth: number, filled: number) => {
      if (depth === 4) return;
      for (const ev of evs)
        for (const canSend of [true, false]) {
          const r = waitRaceNext(s, ev, canSend);
          const f = filled + (fills.has(r.action) ? 1 : 0);
          expect(f).toBeLessThanOrEqual(1);
          if (fills.has(r.action)) expect(r.state).toBe('done');
          if (r.action === 'send') expect(['race', 'panel']).toContain(r.state);
          n++;
          walk(r.state, depth + 1, f);
        }
    };
    walk('wait', 0, 0);
    expect(n).toBeGreaterThan(1000);
  });

  it('같은 키 → 같은 줄: 미리 진단(computePrefetch)과 패널 Worker(computeDiag)가 같은 대기 항목을 계산한 줄이 같아, 경합에서 어느 쪽이 이겨도 패널 줄은 하나', () => {
    const c174 = normalizePlan(blamePlan(LATENCY9_CASES.find((x) => x.id === 'case174')!.items));
    const late = normalizePlan(SOLUTIONS.find((x) => x.id === 'main-late-maknae')!.plan);
    const strL = (ls: DiagLine[][]) => JSON.stringify(ls);
    for (const [id, plan] of [['case174', c174], ['late-maknae', late]] as const) {
      for (const budget of [undefined, 64]) {
        const pf = computePrefetch(structuredClone({ type: 'prefetch' as const, id: 1, levelId: plan.levelId, plan, from: 1, acked: [], budget }));
        expect(pf.ok && typeof pf.beat === 'number', id).toBe(true);
        const full = simulate(getLevel(plan.levelId), plan, { untilBeat: pf.beat! });
        const st = simulate(getLevel(plan.levelId), plan, { judge: false });
        const panel = computeDiag(
          structuredClone({ type: 'diag' as const, id: 2, levelId: plan.levelId, plan, reports: full.reports, failures: pf.failures!, struct: st, issues: planIssues(getLevel(plan.levelId), plan), budget }),
        );
        expect(panel.ok, id).toBe(true);
        // 경합 결과를 두 순서로 고름 — 먼저 온 쪽의 줄
        const pick = (first: 'prefetch' | 'panel') => {
          const order: WaitRaceEvent[] = first === 'prefetch' ? ['prefetchOk', 'panelOk'] : ['panelOk', 'prefetchOk'];
          let s: WaitRace = waitRaceNext('wait', 'due', true).state;
          let used: DiagLine[][] | null = null;
          for (const ev of order) {
            const r = waitRaceNext(s, ev, true);
            s = r.state;
            if (r.action === 'applyPrefetch') used = pf.lines!;
            if (r.action === 'applyPanel') used = panel.lines!;
          }
          return used!;
        };
        expect(strL(pick('prefetch')), `${id} 예산 ${budget ?? 'd'}`).toBe(strL(pick('panel')));
        expect(pick('prefetch').some((ls) => ls.length > 0)).toBe(true);
      }
    }
  });
});

describe('14단계 N3 대칭 경합(miss 패널 → 미리 진단 Worker)·멈춤 판정 뒤 기한 0·먼저 온 결과·늦은 결과 버림·같은 줄', () => {
  const N3_STATES = ['miss', 'raceMiss', 'alt'] as const satisfies readonly WaitRace[];
  const ALL: WaitRace[] = ['wait', 'race', 'panel', 'miss', 'raceMiss', 'alt', 'done'];
  const EVENTS: WaitRaceEvent[] = ['due', 'prefetchOk', 'prefetchBad', 'panelOk', 'panelBad', 'deadline'];
  const CANS: RaceCanSend[] = [
    { panel: true, prefetch: true },
    { panel: true, prefetch: false },
    { panel: false, prefetch: true },
    { panel: false, prefetch: false },
  ];
  /** 거울: 미리 진단 ↔ 패널 Worker(상태·사건·할 일·보낼 수 있음) */
  const MS: Record<WaitRace, WaitRace> = { wait: 'miss', race: 'raceMiss', panel: 'alt', miss: 'wait', raceMiss: 'race', alt: 'panel', done: 'done' };
  const ME: Record<WaitRaceEvent, WaitRaceEvent> = { due: 'due', deadline: 'deadline', prefetchOk: 'panelOk', panelOk: 'prefetchOk', prefetchBad: 'panelBad', panelBad: 'prefetchBad' };
  const MA: Record<WaitRaceAction, WaitRaceAction> = { none: 'none', send: 'sendAlt', sendAlt: 'send', sync: 'sync', applyPrefetch: 'applyPanel', applyPanel: 'applyPrefetch', drop: 'drop', timeout: 'timeout' };
  const run = (evs: Array<WaitRaceEvent | [WaitRaceEvent, RaceCanSend]>, s0: WaitRace = 'miss') => {
    let s = s0;
    const acts: WaitRaceAction[] = [];
    for (const e of evs) {
      const [ev, can] = Array.isArray(e) ? e : [e, CANS[0]!];
      const r = waitRaceNext(s, ev, can);
      s = r.state;
      acts.push(r.action);
    }
    return { state: s, acts };
  };

  it('전이 표(N3 세 상태 × 6 사건 × 보낼 수 있는 Worker 네 경우): miss 는 13단계 wait 의 거울 — 기한·기한 전 실패에 미리 진단 Worker 로(보낼 수 없으면 동기)', () => {
    // [미리 진단 Worker 로 보낼 수 있음, 없음] — 패널 Worker 로 보낼 수 있는지는 N3 상태에 영향 없음
    const table: Record<(typeof N3_STATES)[number], Record<WaitRaceEvent, [string, string]>> = {
      miss: { due: ['raceMiss/sendAlt', 'done/sync'], prefetchOk: ['miss/drop', 'miss/drop'], prefetchBad: ['miss/drop', 'miss/drop'], panelOk: ['done/applyPanel', 'done/applyPanel'], panelBad: ['alt/sendAlt', 'done/sync'], deadline: ['done/timeout', 'done/timeout'] },
      raceMiss: { due: ['raceMiss/none', 'raceMiss/none'], prefetchOk: ['done/applyPrefetch', 'done/applyPrefetch'], prefetchBad: ['done/sync', 'done/sync'], panelOk: ['done/applyPanel', 'done/applyPanel'], panelBad: ['alt/none', 'alt/none'], deadline: ['done/timeout', 'done/timeout'] },
      alt: { due: ['alt/none', 'alt/none'], prefetchOk: ['done/applyPrefetch', 'done/applyPrefetch'], prefetchBad: ['done/sync', 'done/sync'], panelOk: ['alt/drop', 'alt/drop'], panelBad: ['alt/drop', 'alt/drop'], deadline: ['done/timeout', 'done/timeout'] },
    };
    for (const s of N3_STATES)
      for (const ev of EVENTS)
        for (const can of CANS) {
          const r = waitRaceNext(s, ev, can);
          expect(`${r.state}/${r.action}`, `${s} + ${ev} (${JSON.stringify(can)})`).toBe(table[s][ev][can.prefetch ? 0 : 1]);
        }
  });

  it('대칭: 일곱 상태 × 6 사건 × 네 경우 모두 — 미리 진단 ↔ 패널 Worker 를 바꾼 거울 상태·사건·보낼 수 있음의 결과가 그 결과의 거울(13단계 M3 표를 그대로 넓힘)', () => {
    let n = 0;
    for (const s of ALL)
      for (const ev of EVENTS)
        for (const can of CANS) {
          const r = waitRaceNext(s, ev, can);
          const m = waitRaceNext(MS[s], ME[ev], { panel: can.prefetch, prefetch: can.panel });
          expect(`${m.state}/${m.action}`, `${s} + ${ev} ${JSON.stringify(can)}`).toBe(`${MS[r.state]}/${MA[r.action]}`);
          n++;
        }
    expect(n).toBe(7 * 6 * 4);
    // 기다리는 쪽(기한 넘김 처리 대상)도 거울
    for (const s of ALL) {
      const o = waitRaceOwed(s);
      expect(waitRaceOwed(MS[s]), s).toEqual({ prefetch: o.panel, panel: o.prefetch });
    }
    expect(waitRaceOwed('miss')).toEqual({ prefetch: false, panel: true });
    expect(waitRaceOwed('raceMiss')).toEqual({ prefetch: true, panel: true });
    expect(waitRaceOwed('alt')).toEqual({ prefetch: true, panel: false });
  });

  it('13단계 호출(canSend 가 boolean)은 그대로: M3 네 상태는 패널 Worker 로 보낼 수 있는지만 봄', () => {
    for (const s of ['wait', 'race', 'panel', 'done'] as const)
      for (const ev of EVENTS)
        for (const b of [true, false]) {
          const viaBool = waitRaceNext(s, ev, b);
          expect(waitRaceNext(s, ev, { panel: b, prefetch: true }), `${s} ${ev} ${b}`).toEqual(viaBool);
          expect(waitRaceNext(s, ev, { panel: b, prefetch: false }), `${s} ${ev} ${b}`).toEqual(viaBool);
        }
  });

  it('흐름 (a): 패널 Worker 만 멈춤(검토관 X3 — miss 첫 패널 5158ms) — 기한에 미리 진단 Worker 로 보내 그 줄로 채우고, 늦게 온 패널 Worker 응답은 버림', () => {
    // 정상 miss: 경합 없이 패널 Worker 응답
    expect(run(['panelOk'])).toEqual({ state: 'done', acts: ['applyPanel'] });
    // 패널 Worker 멈춤: 기한(1초) → 미리 진단 Worker 에도 → 그 응답으로 채움, 뒤에 온 패널 응답(있으면) 버림
    expect(run(['due', 'prefetchOk', 'panelOk'])).toEqual({ state: 'done', acts: ['sendAlt', 'applyPrefetch', 'drop'] });
    // 느린 패널 Worker(기한 뒤 먼저 옴): 그 줄, 늦게 온 경합 응답 버림
    expect(run(['due', 'panelOk', 'prefetchOk'])).toEqual({ state: 'done', acts: ['sendAlt', 'applyPanel', 'drop'] });
    // 경합 중 패널 Worker 멈춤 판정(빚진 답 — owe): 새로 보낸 미리 진단 Worker 요청을 기다림
    expect(run(['due', 'panelBad', 'prefetchOk'])).toEqual({ state: 'done', acts: ['sendAlt', 'none', 'applyPrefetch'] });
    // 경합 중 미리 진단 Worker 실패: 남은 것은 기한을 넘긴 패널 Worker 요청뿐 — 동기
    expect(run(['due', 'prefetchBad', 'panelOk'])).toEqual({ state: 'done', acts: ['sendAlt', 'sync', 'drop'] });
    // 기한에 미리 진단 Worker 를 쓸 수 없음(확인 중·멈춤·오류): 동기(13단계 wait 의 due 와 같음)
    expect(run([['due', { panel: true, prefetch: false }], 'panelOk'])).toEqual({ state: 'done', acts: ['sync', 'drop'] });
    // 기한 전 패널 Worker 실패: 미리 진단 Worker 로 옮김(12단계 rerouteFill 의 거울) — 그쪽도 실패하면 동기
    expect(run(['panelBad', 'prefetchOk'])).toEqual({ state: 'done', acts: ['sendAlt', 'applyPrefetch'] });
    expect(run(['panelBad', 'prefetchBad'])).toEqual({ state: 'done', acts: ['sendAlt', 'sync'] });
    // 둘 다 무응답: 패널 기한에 기다리던 쪽 모두 복구하고 동기(12단계 L7 (b) 5초 복구 그대로)
    expect(run(['due', 'deadline'])).toEqual({ state: 'done', acts: ['sendAlt', 'timeout'] });
    expect(run(['due', 'panelBad', 'deadline']).acts.at(-1)).toBe('timeout');
  });

  it('먼저 온 결과: miss 경합에서 두 응답이 어느 순서로 와도 채움은 정확히 한 번(먼저 온 쪽), 다른 쪽은 버림', () => {
    const oks: WaitRaceEvent[] = ['panelOk', 'prefetchOk'];
    for (const order of [oks, [...oks].reverse()]) {
      const r = run(['due', ...order]);
      expect(r.acts.filter((a) => a === 'applyPrefetch' || a === 'applyPanel'), order.join('→')).toHaveLength(1);
      expect(r.acts[1]).toBe(order[0] === 'prefetchOk' ? 'applyPrefetch' : 'applyPanel');
      expect(r.acts[2]).toBe('drop');
    }
  });

  it('어느 사건 열에서도(miss·wait 에서 시작, 길이 4, 보낼 수 있는 Worker 네 경우) 채움(apply·sync·timeout)은 최대 한 번, 채운 뒤 done, 보내기는 맞는 상태로만', () => {
    const fills = new Set<WaitRaceAction>(['applyPrefetch', 'applyPanel', 'sync', 'timeout']);
    let n = 0;
    // 마디가 30만 개 넘어 expect 대신 어긴 것을 모아 끝에 한 번 단언(빠르게)
    const bad: string[] = [];
    const walk = (s: WaitRace, depth: number, filled: number, sends: number, path: string) => {
      if (depth === 4 || bad.length > 5) return;
      for (const ev of EVENTS)
        for (const can of CANS) {
          const r = waitRaceNext(s, ev, can);
          const at = `${path} → ${s}+${ev}${can.panel ? 'P' : 'p'}${can.prefetch ? 'F' : 'f'}=${r.state}/${r.action}`;
          const f = filled + (fills.has(r.action) ? 1 : 0);
          if (f > 1) bad.push(`채움 두 번: ${at}`);
          if (fills.has(r.action) && r.state !== 'done') bad.push(`채운 뒤 done 아님: ${at}`);
          if (r.action === 'send' && (!can.panel || (r.state !== 'race' && r.state !== 'panel'))) bad.push(`send: ${at}`);
          if (r.action === 'sendAlt' && (!can.prefetch || (r.state !== 'raceMiss' && r.state !== 'alt'))) bad.push(`sendAlt: ${at}`);
          // 한 패널에서 다른 Worker 로 보내는 것은 최대 한 번(경합 또는 옮김)
          const sn = sends + (r.action === 'send' || r.action === 'sendAlt' ? 1 : 0);
          if (sn > 1) bad.push(`두 번 보냄: ${at}`);
          // done 이면 무엇이 와도 drop·none(늦은 결과 버림)
          if (s === 'done' && r.action !== 'drop' && r.action !== 'none') bad.push(`done 뒤 할 일: ${at}`);
          n++;
          walk(r.state, depth + 1, f, sn, at);
        }
    };
    walk('miss', 0, 0, 0, 'miss');
    walk('wait', 0, 0, 0, 'wait');
    expect(bad).toEqual([]);
    expect(n).toBeGreaterThan(100000);
  });

  it('시작 상태·처음 쪽: wait 패널은 미리 진단(13단계), miss 패널은 패널 Worker(14단계)', () => {
    expect(raceStart('prefetch')).toBe('wait');
    expect(raceStart('panel')).toBe('miss');
    expect(['wait', 'race', 'panel'].map((s) => raceFirst(s as WaitRace))).toEqual(['prefetch', 'prefetch', 'prefetch']);
    expect(['miss', 'raceMiss', 'alt'].map((s) => raceFirst(s as WaitRace))).toEqual(['panel', 'panel', 'panel']);
    expect(raceFirst('done')).toBeNull();
  });

  it('(b) 기한 원리: 처음 기다리는 쪽 Worker 를 못 믿으면(멈춤 판정 뒤 제때 답한 적 없음) 기한 0 — 보낸 때와 무관하게 바로 경합, 믿으면 PREFETCH_RACE_MS', () => {
    expect(raceLimitMs(false)).toBe(PREFETCH_RACE_MS);
    expect(raceLimitMs(true)).toBe(0);
    expect(raceLimitMs(false, 700)).toBe(700);
    expect(raceLimitMs(true, 700)).toBe(0);
    expect(raceLimitMs(false, Number.NaN)).toBe(PREFETCH_RACE_MS);
    expect(raceLimitMs(false, -3)).toBe(0);
    // 검토관 Y1 MM805: 복구한 미리 진단 Worker 에 미리 진단을 다시 보낸 지 24ms 에 연 패널 — 13단계 기한(보낸 때부터 1초)이면 976ms 뒤 경합, 이제 바로
    expect(prefetchRaceDelay(24, raceLimitMs(false))).toBe(976);
    expect(prefetchRaceDelay(24, raceLimitMs(true))).toBe(0);
    for (const age of [0, 24, 500, 999, 1000, 4000, Number.NaN]) expect(prefetchRaceDelay(age, raceLimitMs(true)), String(age)).toBe(0);
    // 검토관 X3 cold0(패널 Worker 만 멈춤, 처음 miss): 멈춤 판정 전이라 기한 1초 — 1초 뒤 미리 진단 Worker 로
    expect(prefetchRaceDelay(3, raceLimitMs(false))).toBe(997);
    // 검토관 Y1c(넣고 200ms 뒤 한 박 연속): 둘째 패널부터는 앞 패널이 경합을 시작한 미리 진단에 아직 아무 답도 없음(빚진 답 — play.ts owing) — 못 믿음과 같이 기한 0
    const untrusted = (s: { distrusted: boolean; owing: boolean }) => s.distrusted || s.owing;
    expect(prefetchRaceDelay(200, raceLimitMs(untrusted({ distrusted: false, owing: true })))).toBe(0);
    expect(prefetchRaceDelay(200, raceLimitMs(untrusted({ distrusted: false, owing: false })))).toBe(800);
  });

  it('(b) 믿음 상태 전이: 멈춤 판정 → 못 믿음, 기한 안 계산 응답 → 믿음, 늦은 응답·ping 답은 근거가 아님(상태 그대로)', () => {
    expect(workerTrustNext(false, 'stall')).toBe(true);
    expect(workerTrustNext(true, 'stall')).toBe(true);
    expect(workerTrustNext(true, 'prompt')).toBe(false);
    expect(workerTrustNext(false, 'prompt')).toBe(false);
    expect(workerTrustNext(true, 'slow')).toBe(true);
    expect(workerTrustNext(false, 'slow')).toBe(false);
    // 검토관 Y1(미리 진단을 받은 Worker 는 그 뒤 무응답): 멈춤 판정 → 복구한 Worker 는 ping 에만 답하고(계산 응답 없음) 다시 멈춤 — 계속 못 믿음 → 다음 패널마다 기한 0
    let d = false;
    for (const ev of ['stall', 'stall'] as const) d = workerTrustNext(d, ev);
    expect(d).toBe(true);
    expect(raceLimitMs(d)).toBe(0);
    // 일시 멈춤(검토관 X3 — 처음 Worker 만 멈춤): 멈춤 판정 → 다음 패널 기한 0 → 복구한 Worker 가 기한 안에 답함 → 다시 기한 1초(헛경합을 계속하지 않음)
    d = workerTrustNext(false, 'stall');
    expect(raceLimitMs(d)).toBe(0);
    d = workerTrustNext(d, 'prompt');
    expect(raceLimitMs(d)).toBe(PREFETCH_RACE_MS);
    // 느리게라도 답함(기한 넘김 — 저사양): 근거가 아니어서 계속 기한 0(바로 경합이 그 기기에 유리)
    d = workerTrustNext(workerTrustNext(false, 'stall'), 'slow');
    expect(raceLimitMs(d)).toBe(0);
  });

  it('미리 진단 Worker 도 같은 스크립트로 진단 요청을 처리: 진단 요청은 계산할 요청이 되고 미리 진단 자리는 그대로, 그 id 취소는 진단 요청만 지움(두 Worker 가 같이 쓰는 id)', () => {
    const pf: DiagPrefetchRequest = { type: 'prefetch', id: 7, levelId: 'main', plan: { levelId: 'main', entries: [] }, from: 1, acked: [] };
    const dg: DiagRequest = { type: 'diag', id: 8, levelId: 'main', plan: { levelId: 'main', entries: [] }, reports: [], failures: [] };
    expect(nextPending(null, dg)).toBe(dg);
    expect(nextPrefetch(pf, dg)).toBe(pf);
    expect(nextPending(dg, { type: 'cancel', id: 8 })).toBeNull();
    expect(nextPrefetch(pf, { type: 'cancel', id: 8 })).toBe(pf);
    expect(nextPending(dg, { type: 'cancel', id: 7 })).toBe(dg);
    expect(nextPrefetch(pf, { type: 'cancel', id: 7 })).toBeNull();
  });

  it('같은 입력 → 같은 줄: miss 경합에서 패널 Worker 와 미리 진단 Worker 는 같은 요청을 같은 computeDiag 로 계산 — 어느 쪽이 이겨도 줄 하나(미리 진단 줄과도 같음)', () => {
    const c174 = normalizePlan(blamePlan(LATENCY9_CASES.find((x) => x.id === 'case174')!.items));
    const late = normalizePlan(SOLUTIONS.find((x) => x.id === 'main-late-maknae')!.plan);
    const strL = (ls: DiagLine[][]) => JSON.stringify(ls);
    for (const [id, plan] of [['case174', c174], ['late-maknae', late]] as const) {
      for (const budget of [undefined, 64]) {
        const L = getLevel(plan.levelId);
        const pf = computePrefetch(structuredClone({ type: 'prefetch' as const, id: 1, levelId: plan.levelId, plan, from: 1, acked: [], budget }));
        const full = simulate(L, plan, { untilBeat: pf.beat! });
        const st = simulate(L, plan, { judge: false });
        const req = { type: 'diag' as const, id: 2, levelId: plan.levelId, plan, reports: full.reports, failures: pf.failures!, struct: st, issues: planIssues(L, plan), budget };
        // 두 Worker 에 보낸 같은 요청(구조화 복제 — 각 Worker 가 받는 값)
        const viaPanel = computeDiag(structuredClone(req));
        const viaAlt = computeDiag(structuredClone({ ...req, id: 3 }));
        expect(viaPanel.ok && viaAlt.ok, id).toBe(true);
        const pick = (first: 'prefetch' | 'panel') => {
          const order: WaitRaceEvent[] = first === 'prefetch' ? ['prefetchOk', 'panelOk'] : ['panelOk', 'prefetchOk'];
          let s: WaitRace = waitRaceNext('miss', 'due', true).state;
          let used: DiagLine[][] | null = null;
          for (const ev of order) {
            const r = waitRaceNext(s, ev, true);
            s = r.state;
            if (r.action === 'applyPrefetch') used = viaAlt.lines!;
            if (r.action === 'applyPanel') used = viaPanel.lines!;
          }
          return used!;
        };
        expect(strL(pick('prefetch')), `${id} 예산 ${budget ?? 'd'}`).toBe(strL(pick('panel')));
        expect(strL(pick('panel')), `${id} 미리 진단과도 같음`).toBe(strL(pf.lines!));
        expect(pick('panel').some((ls) => ls.length > 0)).toBe(true);
      }
    }
  });
});

// ───────────────────────────── 독립 검수 수정 RV2: 마지막 퇴장 뒤 잠긴 커서에서 지난 박 편집 막기 ─────────────────────────────

describe('RV2 — 잠긴 커서에서 지난 박을 열어도 계획 편집을 막는다(planEditBlock)', () => {
  const mainA = () => SOLUTIONS.find((x) => x.id === 'main-A')!.plan;
  const blockOf = (s: Session, extra: Partial<Parameters<typeof planEditBlock>[0]> = {}) =>
    planEditBlock({
      loading: null,
      playing: false,
      cursorLocked: s.state.locked,
      lastExitBeat: s.state.lastExitBeat,
      planBeatLocked: () => s.lockedAt(s.planBeat),
      ...extra,
    });

  it('해법 A 43박(맏이 퇴장 — 잠김)에서 계획 박을 43박으로 되돌려도 막힘 — 15단계 판정식(lockedAt(계획 박))은 43박을 열어 두었다', () => {
    const s = new Session(getLevel('main'), mainA());
    s.goto(43);
    expect(s.state.locked).toBe(true);
    expect(s.state.lastExitBeat).toBe(43);
    expect(s.planBeat).toBe(44);
    expect(blockOf(s)).toBe(cursorLockText(43));
    // 독립 검수 lock.py: '이전 박 계획'(◀) → 43박
    s.setPlanBeat(43);
    // 15단계 판정식: 계획 박 시작(42박 끝)만 봐서 잠기기 전 — 편집이 열려 예약 삭제가 42박으로 되감고 퇴장을 취소했다
    expect(s.lockedAt(43)).toBe(false);
    // 지금: 커서가 잠겼으니 막힘(지난 박 1·20박도)
    expect(blockOf(s)).toBe(cursorLockText(43));
    for (const b of [1, 20, 42, 43, 60, 110]) {
      s.setPlanBeat(b);
      expect(blockOf(s), `${b}박`).toMatch(/^무대 입력 잠김 — 43박 마지막 퇴장 뒤라 지난 박 계획도 읽기만/);
    }
    expect(cursorLockText(43)).toContain('42박 이전으로');
    expect(cursorLockText(43)).toContain('잠김'); // D5-UI-5 가 보는 낱말
  });

  it('명시적으로 잠기기 전 박(42박)으로 가면 다시 편집할 수 있고, 43박 퇴장 예약을 지우면 그때만 계획이 바뀐다', () => {
    const s = new Session(getLevel('main'), mainA());
    s.goto(43);
    s.goto(42); // 리허설 복원 창의 '잠기기 전(42박)' = goto(42)
    expect(s.state.locked).toBe(false);
    expect(s.planBeat).toBe(43);
    expect(blockOf(s)).toBeNull();
    // 계획 박이 앞으로 잠길 박이면 기존 문구(장치가 공연을 이어감)
    s.setPlanBeat(44);
    expect(blockOf(s)).toBe(PLAN_BEAT_LOCK_TEXT);
  });

  it('우선순위: 불러오는 중 > 재생 중 > 커서 잠김 > 계획 박 잠김, 커서 잠김은 lastExitBeat 가 없어도 문구가 있다', () => {
    const s = new Session(getLevel('main'), mainA());
    s.goto(46);
    expect(blockOf(s, { loading: '이어서 불러오는 중… 3/46박' })).toBe('이어서 불러오는 중… 3/46박');
    expect(blockOf(s, { playing: true })).toBe('재생 중 — 정지하면 계획할 수 있습니다');
    expect(blockOf(s)).toBe(cursorLockText(43));
    expect(cursorLockText(null)).toMatch(/^무대 입력 잠김 — /);
    let asked = 0;
    expect(planEditBlock({ loading: null, playing: false, cursorLocked: false, lastExitBeat: null, planBeatLocked: () => (asked++, false) })).toBeNull();
    expect(asked).toBe(1);
  });
});

// ───────────────────────────── 재검수(1864b0b) RV9·RV10: 잠긴 실패 화면 안내·실패 중 이어하기 ─────────────────────────────

describe('RV9 — 잠긴 커서의 실패 패널 꼬리 문구는 원인 확인 → 복원 → 수정(failTailText·restoreDefaultBeat)', () => {
  /** 검수자 webkit-cue.py 계획: main-B 에서 9박 맏이 = 쌍못 턱 바퀴→머리 경첩 연결, 12박 맏이 = 턱 바퀴 정지(35박 마지막 퇴장으로 잠김) */
  const stoppedSignalPlan = (): Plan => {
    const plan = structuredClone(SOLUTIONS.find((x) => x.id === 'main-B')!.plan);
    plan.entries = plan.entries.filter((e) => !(e.beat === 9 && e.actor === 'mat'));
    plan.entries.push(
      { beat: 9, actor: 'mat', action: { type: 'attach', tool: 'wingNail', source: 'jawWheel', actuator: 'headHinge' } },
      { beat: 12, actor: 'mat', action: { type: 'stop', wheel: 'jawWheel' } },
    );
    return plan;
  };

  it('restoreDefaultBeat = play.ts openRestore 기본값 식: 직전 박(커서 이하), 잠긴 커서면 잠기기 전 박(L−1)까지', () => {
    // 잠기지 않음: 실패 패널(실패 박 16) → 15, 메뉴(커서+1) → 커서, 기본(없음) → 커서−1
    expect(restoreDefaultBeat(16, 16, null)).toBe(15);
    expect(restoreDefaultBeat(17, 16, null)).toBe(16);
    expect(restoreDefaultBeat(undefined, 16, null)).toBe(15);
    expect(restoreDefaultBeat(undefined, 0, null)).toBe(0);
    expect(restoreDefaultBeat(1, 0, null)).toBe(0);
    // 잠긴 커서(110박, 마지막 퇴장 35박): 실패 패널(110)·메뉴(111)·잠금 칩(35) 모두 34
    for (const d of [110, 111, 35]) expect(restoreDefaultBeat(d, 110, 35), `${d}`).toBe(34);
    // 잠긴 커서에서 다시 연 더 이른 실패 패널(16박, 마지막 퇴장 20박) — 실패 직전 15박이 잠기기 전 19박보다 앞이면 15
    expect(restoreDefaultBeat(16, 22, 20)).toBe(15);
    // 마지막 퇴장 0·1박이어도 음수가 아님
    expect(restoreDefaultBeat(5, 5, 1)).toBe(0);
  });

  it('잠기지 않은 커서는 15단계까지의 문구 그대로, 잠긴 커서는 L박·복원 기본 박·버튼 순서를 담는다', () => {
    expect(FAIL_TAIL_TEXT).toBe('‘N박 보기’를 누르면 그 박의 세부 자세(누락·돌출·노출 표시)를 보고 그 배우의 그 박 계획을 바로 고칠 수 있습니다.');
    expect(failTailText({ locked: false, lastExitBeat: null, restoreBeat: 15 })).toBe(FAIL_TAIL_TEXT);
    // 잠기지 않았으면 lastExitBeat 가 있어도(앞서 퇴장했지만 마지막 퇴장 전) 그대로
    expect(failTailText({ locked: false, lastExitBeat: 10, restoreBeat: 15 })).toBe(FAIL_TAIL_TEXT);
    const t = failTailText({ locked: true, lastExitBeat: 35, restoreBeat: 34 });
    expect(t).toBe('🔒 35박 마지막 퇴장 뒤라 무대 입력이 잠겨 있습니다. ‘N박 보기’로 원인을 확인한 뒤 ‘↺ 리허설 복원…’(기본 34박)으로 돌아가 그 박 계획을 고치세요.');
    expect(t).not.toContain('바로 고칠 수 있습니다');
    // 순서: N박 보기 → 리허설 복원 → 고치세요
    expect(t.indexOf('‘N박 보기’')).toBeLessThan(t.indexOf('‘↺ 리허설 복원…’'));
    expect(t.indexOf('‘↺ 리허설 복원…’')).toBeLessThan(t.indexOf('고치세요'));
    expect(failTailText({ locked: true, lastExitBeat: null, restoreBeat: 7 })).toBe(
      '🔒 마지막 퇴장 뒤라 무대 입력이 잠겨 있습니다. ‘N박 보기’로 원인을 확인한 뒤 ‘↺ 리허설 복원…’(기본 7박)으로 돌아가 그 박 계획을 고치세요.',
    );
  });

  it('검수자 계획(main-B 9박 쌍못·12박 정지) 110박: 잠김(35박) → 꼬리 기본 34박 = 잠금 안내·잠금 칩의 34박', () => {
    const s = new Session(getLevel('main'), stoppedSignalPlan());
    s.goto(110);
    expect(s.report(110)!.failures.length).toBeGreaterThan(0);
    expect(s.state.locked).toBe(true);
    expect(s.state.lastExitBeat).toBe(35);
    const L = s.state.lastExitBeat!;
    // 실패 패널 '↺ 리허설 복원…' = openRestore(110), 행동 바 잠금 칩 = openRestore(35, 'lock'), 메뉴 = openRestore(커서+1)
    const fromPanel = restoreDefaultBeat(110, s.cursor, L);
    expect(fromPanel).toBe(34);
    expect(restoreDefaultBeat(L, s.cursor, L)).toBe(fromPanel);
    expect(restoreDefaultBeat(s.cursor + 1, s.cursor, L)).toBe(fromPanel);
    const tail = failTailText({ locked: s.state.locked, lastExitBeat: L, restoreBeat: fromPanel });
    expect(tail).toContain('35박 마지막 퇴장');
    expect(tail).toContain('(기본 34박)');
    // '9박 보기' 뒤 행동 바 잠금 안내(cursorLockText)와 같은 박 — 35박 퇴장, 34박 이전으로
    expect(cursorLockText(L)).toContain('35박 마지막 퇴장');
    expect(cursorLockText(L)).toContain('34박 이전으로');
    // 34박으로 복원하면 잠기지 않아 그 박 계획을 고칠 수 있음 → 꼬리는 원래 문구
    s.goto(fromPanel);
    expect(s.state.locked).toBe(false);
    expect(failTailText({ locked: s.state.locked, lastExitBeat: s.state.lastExitBeat, restoreBeat: 0 })).toBe(FAIL_TAIL_TEXT);
  });
});

describe('RV10 — 실패 중 이어하기: 끝 박 전 실패 박은 패널, 다시 보기 박은 저장 커서 이하 가장 늦은 실패(resumeFailBeats)', () => {
  it('합성: 실패 3·7박, 끝 10박', () => {
    const fails = new Set([3, 7]);
    const f = (b: number) => fails.has(b);
    expect(resumeFailBeats(0, 10, f)).toEqual({ panel: null, last: null });
    expect(resumeFailBeats(2, 10, f)).toEqual({ panel: null, last: null });
    expect(resumeFailBeats(3, 10, f)).toEqual({ panel: 3, last: 3 });
    expect(resumeFailBeats(5, 10, f)).toEqual({ panel: null, last: 3 });
    expect(resumeFailBeats(7, 10, f)).toEqual({ panel: 7, last: 7 });
    expect(resumeFailBeats(9, 10, f)).toEqual({ panel: null, last: 7 });
    // 끝 박은 결과 창이 먼저(RV5) — 끝 박에 실패가 있어도 패널 아님, 다시 보기 박은 끝 박
    expect(resumeFailBeats(10, 10, f)).toEqual({ panel: null, last: 7 });
    expect(resumeFailBeats(10, 10, (b) => b === 10 || f(b))).toEqual({ panel: null, last: 10 });
    // 범위 밖 커서는 끝 박으로 자름
    expect(resumeFailBeats(99, 10, f)).toEqual({ panel: null, last: 7 });
  });

  it('리허설 1 reh1-small-clamp(16박 MISSED_BUS): 16박 저장 → 패널 16, 18박 → 다시 보기 16, 22박(끝) → 결과 창·다시 보기 16', () => {
    const L = getLevel('rehearsal1');
    const sol = SOLUTIONS.find((x) => x.id === 'reh1-small-clamp')!;
    // play.ts 이어하기와 같게: 새 세션이 저장 커서까지 계산(goto) 뒤 판정 캐시의 보고서로 본다
    const at = (c: number) => {
      const s = new Session(L, sol.plan);
      s.goto(c);
      return { s, rf: resumeFailBeats(s.cursor, s.total, (b) => !!s.report(b)?.failures.length) };
    };
    const r16 = at(16);
    expect(r16.s.report(16)!.failures.map((x) => x.reason)).toEqual(['MISSED_BUS']);
    expect(r16.rf).toEqual({ panel: 16, last: 16 });
    // 15박까지는 실패 없음
    expect(at(15).rf).toEqual({ panel: null, last: null });
    expect(at(18).rf).toEqual({ panel: null, last: 16 });
    const end = at(L.totalBeats);
    expect(end.s.total).toBe(22);
    expect(end.rf).toEqual({ panel: null, last: 16 });
    // 끝 박은 결과 창(실패 결과의 첫 실패 = 16박 — 결과 창 '✕ 16박 실패 원인 보기'가 여는 패널 박)
    expect(resultDue(end.s.cursor, end.s.total, false)).toBe(true);
    expect(end.s.outcome().failures[0]!.beat).toBe(16);
  });
});

describe('RV5 — 마지막 박에 어느 길로 닿아도 결과 창을 다시 띄운다(resultDue·resultRearm)', () => {
  // play.ts 의 흐름을 세션으로 흉내: 세션 알림(cursor)마다 resultRearm 이면 resultShown=false, 박 뒤(afterBeat)·계속하기 복원 뒤 resultDue 면 결과 창
  const drive = (s: Session) => {
    let shown = false;
    let count = 0;
    s.on((c) => {
      if (c.cursor && resultRearm(s.cursor, s.total)) shown = false;
    });
    const arrive = () => {
      if (resultDue(s.cursor, s.total, shown)) {
        shown = true;
        count++;
      }
    };
    return { arrive, count: () => count, shown: () => shown };
  };
  for (const [levelId, solId] of [
    ['rehearsal1', 'reh1-A'],
    ['rehearsal2', 'reh2-A'],
    ['main', 'main-A'],
  ] as const) {
    it(`${levelId}: 첫 완주 → 처음부터 관람(goto 0 → 끝까지) → 계속하기(새 세션 goto 끝) 모두 결과 창`, () => {
      const sol = SOLUTIONS.find((x) => x.id === solId);
      expect(sol, solId).toBeTruthy();
      const L = getLevel(levelId);
      const s = new Session(L, sol!.plan);
      const d = drive(s);
      while (s.cursor < s.total) {
        s.step();
        d.arrive();
      }
      expect(d.count()).toBe(1);
      // 처음부터 관람: goto(0) 뒤 다시 끝까지 — 수정 전에는 resultShown 이 남아 두 번째 결과 창이 없었다
      s.goto(0);
      expect(d.shown()).toBe(false);
      while (s.cursor < s.total) {
        s.step();
        d.arrive();
      }
      expect(d.count()).toBe(2);
      // 끝에서 머물며 다시 묻기만 하면 거듭 띄우지 않는다
      d.arrive();
      expect(d.count()).toBe(2);
      // 계속하기: 새 화면(resultShown=false)이 저장 커서(마지막 박)로 goto 한 뒤 resultDue
      const s2 = new Session(L, sol!.plan);
      const d2 = drive(s2);
      s2.goto(s2.total);
      d2.arrive();
      expect(d2.count()).toBe(1);
    });
  }

  it('순수 함수: 마지막 박 이상·아직 안 띄움일 때만 띄우고, 마지막 박 아래로 내려가면 다시 무장', () => {
    expect(resultDue(22, 22, false)).toBe(true);
    expect(resultDue(22, 22, true)).toBe(false);
    expect(resultDue(21, 22, false)).toBe(false);
    expect(resultDue(22, 22, false, true)).toBe(false);
    expect(resultRearm(0, 22)).toBe(true);
    expect(resultRearm(21, 22)).toBe(true);
    expect(resultRearm(22, 22)).toBe(false);
  });
});

// ───────────────────────────── 재검수(1864b0b) RV6·RV7: 리허설 복원 창을 닫은 뒤 돌아갈 곳·재생 중 모달 창 ─────────────────────────────

describe('RV6·RV7 — 리허설 복원 창: 취소는 연 화면으로, 마지막 박 확정은 결과 창, 모달 창은 재생을 멈춤(restoreOrigin·restoreReturn·overlayPauses)', () => {
  it('연 화면: 떠 있던 실패 패널 > 결과 창 > 잠금 이유 / 메뉴', () => {
    expect(restoreOrigin({ failBeat: 16, resultOpen: false, why: 'fail' })).toEqual({ kind: 'fail', beat: 16 });
    // 비모달 실패 패널을 연 채 뒤 화면의 잠금 이유 버튼으로 열어도 그 패널로 돌아간다(연 화면 그대로)
    expect(restoreOrigin({ failBeat: 46, resultOpen: false, why: 'lock' })).toEqual({ kind: 'fail', beat: 46 });
    expect(restoreOrigin({ failBeat: null, resultOpen: true, why: 'fail' })).toEqual({ kind: 'result' });
    expect(restoreOrigin({ failBeat: null, resultOpen: false, why: 'lock' })).toEqual({ kind: 'lock' });
    expect(restoreOrigin({ failBeat: null, resultOpen: false, why: 'fail' })).toEqual({ kind: 'menu' });
  });

  it('취소: 결과 창 → 결과 창, 실패 패널 → 그 박 패널, 메뉴·잠금 이유 → 닫기만(낡은 창은 다시 열지 않음)', () => {
    expect(restoreReturn({ kind: 'result' }, { confirmed: false, cursor: 22, total: 22 })).toBe('result');
    expect(restoreReturn({ kind: 'fail', beat: 16 }, { confirmed: false, cursor: 16, total: 22 })).toBe('fail');
    expect(restoreReturn({ kind: 'fail', beat: 46 }, { confirmed: false, cursor: 46, total: 110 })).toBe('fail');
    expect(restoreReturn({ kind: 'menu' }, { confirmed: false, cursor: 108, total: 110 })).toBeNull();
    expect(restoreReturn({ kind: 'lock' }, { confirmed: false, cursor: 43, total: 110 })).toBeNull();
    // 메뉴·잠금 이유에서 열었으면 마지막 박이어도 결과 창을 새로 띄우지 않는다(닫기만 — 초점은 연 요소로)
    expect(restoreReturn({ kind: 'menu' }, { confirmed: false, cursor: 22, total: 22 })).toBeNull();
    expect(restoreReturn({ kind: 'lock' }, { confirmed: false, cursor: 22, total: 22 })).toBeNull();
    // 복원 창이 떠 있는 동안 커서가 움직였으면(검수 훅 등) 낡은 결과 창·실패 패널은 다시 열지 않는다
    expect(restoreReturn({ kind: 'result' }, { confirmed: false, cursor: 21, total: 22 })).toBeNull();
    expect(restoreReturn({ kind: 'fail', beat: 16 }, { confirmed: false, cursor: 15, total: 22 })).toBeNull();
  });

  it('확정: 복원한 커서가 마지막 박이면 연 화면과 무관하게 결과 창(resultDue(cursor, total, false) 와 같은 판단), 아니면 없음', () => {
    const origins: RestoreOrigin[] = [{ kind: 'result' }, { kind: 'fail', beat: 22 }, { kind: 'fail', beat: 16 }, { kind: 'menu' }, { kind: 'lock' }];
    for (const o of origins) {
      for (const c of [0, 15, 16, 21, 22]) {
        const to = restoreReturn(o, { confirmed: true, cursor: c, total: 22 });
        expect(to === 'result', `${o.kind} → ${c}박`).toBe(resultDue(c, 22, false));
        // 확정은 실패 패널을 다시 열지 않는다(마지막 박이 아니면 그 박 — 지금처럼)
        expect(to === 'fail').toBe(false);
      }
    }
  });

  it('세션 흐름(리허설 1 reh1-A): 22박 성공 결과 → 복원 창 취소 = 결과 창, 22박 확정 = 결과 창, 21박 확정 = 없음', () => {
    const sol = SOLUTIONS.find((x) => x.id === 'reh1-A')!;
    const s = new Session(getLevel('rehearsal1'), sol.plan);
    while (s.cursor < s.total) s.step();
    expect(s.cursor).toBe(22);
    expect(s.outcome().success).toBe(true);
    const origin = restoreOrigin({ failBeat: null, resultOpen: true, why: 'fail' });
    expect(restoreReturn(origin, { confirmed: false, cursor: s.cursor, total: s.total })).toBe('result');
    s.goto(22);
    expect(restoreReturn(origin, { confirmed: true, cursor: s.cursor, total: s.total })).toBe('result');
    s.goto(21);
    expect(restoreReturn(origin, { confirmed: true, cursor: s.cursor, total: s.total })).toBeNull();
  });

  it('세션 흐름(리허설 1 reh1-small-clamp): 16박 MISSED_BUS 실패 패널 → 복원 창 취소 = 16박 패널, 15박 확정 = 없음', () => {
    const sol = SOLUTIONS.find((x) => x.id === 'reh1-small-clamp')!;
    const s = new Session(getLevel('rehearsal1'), sol.plan);
    let failBeat: number | null = null;
    while (s.cursor < s.total && failBeat === null) {
      const rep = s.step();
      if (rep?.failures.length) failBeat = rep.beat;
    }
    expect(failBeat).toBe(16);
    expect(s.report(16)?.failures.map((f) => f.reason)).toEqual(['MISSED_BUS']);
    const origin = restoreOrigin({ failBeat, resultOpen: false, why: 'fail' });
    expect(restoreReturn(origin, { confirmed: false, cursor: s.cursor, total: s.total })).toBe('fail');
    s.goto(15);
    expect(restoreReturn(origin, { confirmed: true, cursor: s.cursor, total: s.total })).toBeNull();
  });

  it('RV7: 모달 창(메뉴·복원·내보내기·소개·결과)을 재생 중에 열면 멈춤 — 비모달 실패 패널·멈춘 상태는 그대로', () => {
    expect(overlayPauses(true, true)).toBe(true);
    expect(overlayPauses(true, false)).toBe(false);
    expect(overlayPauses(false, true)).toBe(false);
    expect(overlayPauses(false, false)).toBe(false);
  });
});

// ───────────────────────────── 재검수(1864b0b) RV6 보강: 결과 창을 Esc·바깥 탭으로 닫은 뒤 '🏁 결과'(btn-result-reopen) ─────────────────────────────

describe("RV6 보강 — 결과 창을 Esc·바깥 탭으로 닫아도 마지막 박에서 '🏁 결과'로 다시 연다(resultReopenVisible)", () => {
  it('순수 함수: 마지막 박 · 결과 창 없음 · 다른 모달 없음일 때만 보인다(비모달 실패 패널은 막지 않음)', () => {
    expect(resultReopenVisible(22, 22, false, false)).toBe(true);
    // 결과 창이 떠 있으면(모달) 숨김
    expect(resultReopenVisible(22, 22, true, true)).toBe(false);
    expect(resultReopenVisible(22, 22, true, false)).toBe(false);
    // 다른 모달(메뉴·리허설 복원·내보내기·소개)이 떠 있으면 숨김
    expect(resultReopenVisible(22, 22, false, true)).toBe(false);
    // 마지막 박 전이면 숨김(한 박·재생이 결과로 가는 길)
    expect(resultReopenVisible(21, 22, false, false)).toBe(false);
    expect(resultReopenVisible(0, 22, false, false)).toBe(false);
    expect(resultReopenVisible(110, 110, false, false)).toBe(true);
    expect(resultReopenVisible(109, 110, false, false)).toBe(false);
    // 박이 없는 무대(가정)는 결과 창도 없다
    expect(resultReopenVisible(0, 0, false, false)).toBe(false);
  });

  // play.ts 흐름을 세션으로 흉내: 박 뒤 resultDue 면 결과 창(모달) 열기, Esc·바깥 탭 = 닫기, '🏁 결과' = showResult(같은 outcome)
  const drive = (levelId: string, solId: string) => {
    const sol = SOLUTIONS.find((x) => x.id === solId);
    expect(sol, solId).toBeTruthy();
    const s = new Session(getLevel(levelId), sol!.plan);
    let shown = false;
    let open = false;
    s.on((c) => {
      if (c.cursor && resultRearm(s.cursor, s.total)) shown = false;
    });
    const visible = (modal = open) => resultReopenVisible(s.cursor, s.total, open, modal);
    const stepToEnd = () => {
      while (s.cursor < s.total) {
        s.step();
        if (resultDue(s.cursor, s.total, shown)) {
          shown = true;
          open = true;
        }
      }
    };
    return {
      s,
      visible,
      stepToEnd,
      open: () => open,
      dismiss: () => {
        open = false;
      },
      reopen: () => {
        expect(visible()).toBe(true);
        shown = true;
        open = true;
      },
      shown: () => shown,
    };
  };

  for (const [levelId, solId, total, success] of [
    ['rehearsal1', 'reh1-A', 22, true],
    ['main', 'main-A', 110, true],
    ['rehearsal1', 'reh1-small-clamp', 22, false],
  ] as const) {
    it(`${solId}: ${total}박 결과 → Esc·바깥 탭 → 갇힘(한 박·재생 비활성, 결과 창 다시 안 뜸) 대신 '🏁 결과' → 같은 결과 창`, () => {
      const d = drive(levelId, solId);
      d.stepToEnd();
      expect(d.s.cursor).toBe(total);
      expect(d.s.outcome().success).toBe(success);
      if (!success) expect(d.s.outcome().failures[0]?.beat).toBe(16);
      // 결과 창이 떠 있는 동안은 숨김
      expect(d.open()).toBe(true);
      expect(d.visible()).toBe(false);
      // Esc·바깥 탭으로 닫으면: 한 박·재생 비활성 · 결과 창은 이미 띄웠으므로 박으로는 다시 안 뜬다(1864b0b·1ba1c57 의 갇힘) → '🏁 결과'가 보인다
      d.dismiss();
      const dis = controlDisabled({ cursor: d.s.cursor, total: d.s.total, playing: false, loading: false });
      expect(dis.step && dis.play).toBe(true);
      expect(resultDue(d.s.cursor, d.s.total, d.shown())).toBe(false);
      expect(d.visible()).toBe(true);
      // 메뉴 등 다른 모달을 열면 숨김, 닫으면 다시 보임
      expect(d.visible(true)).toBe(false);
      expect(d.visible(false)).toBe(true);
      // 누르면 결과 창(같은 outcome) — 떠 있는 동안 다시 숨김, 또 닫으면 다시 보임
      d.reopen();
      expect(d.open()).toBe(true);
      expect(d.visible()).toBe(false);
      d.dismiss();
      expect(d.visible()).toBe(true);
      // 되감으면(마지막 박 아래) 숨김 — 다시 '한 박'으로 마지막 박에 닿으면 결과 창이 저절로 뜬다(RV5)
      d.s.rewind();
      expect(d.visible()).toBe(false);
      d.stepToEnd();
      expect(d.open()).toBe(true);
      expect(d.visible()).toBe(false);
    });
  }

  it("리허설 복원 창(모달)이 떠 있는 동안 숨김 · 결과 창에서 연 복원 '취소'는 결과 창으로(RV6 restoreReturn) — 버튼 없이도 결과가 보임", () => {
    const d = drive('rehearsal1', 'reh1-A');
    d.stepToEnd();
    d.dismiss();
    expect(d.visible()).toBe(true);
    // 메뉴 → '↺ 리허설 복원…' 창(모달)
    expect(d.visible(true)).toBe(false);
    // 결과 창에서 연 복원 창의 취소 = 결과 창(그때도 숨김)
    expect(restoreReturn({ kind: 'result' }, { confirmed: false, cursor: d.s.cursor, total: d.s.total })).toBe('result');
    // 메뉴에서 연 복원 창의 취소 = 닫기만 → 마지막 박이면 '🏁 결과'가 다시 보인다
    expect(restoreReturn({ kind: 'menu' }, { confirmed: false, cursor: d.s.cursor, total: d.s.total })).toBeNull();
    expect(d.visible(false)).toBe(true);
  });
});

describe("재재검수 O-112 — 잠긴 커서에서 실패 패널·결과 창의 'N박 보기'를 거친 복원 박 = 그 패널 기본 박(lockedFailContext·lockRestoreTarget)", () => {
  const lateDul = () => SOLUTIONS.find((x) => x.id === 'main-late-dul')!.plan;
  const stoppedSignalPlan = (): Plan => {
    const plan = JSON.parse(JSON.stringify(SOLUTIONS.find((x) => x.id === 'main-B')!.plan)) as Plan;
    plan.entries = plan.entries.filter((e) => !(e.beat === 9 && e.actor === 'mat'));
    plan.entries.push(
      { beat: 9, actor: 'mat', action: { type: 'attach', tool: 'wingNail', source: 'jawWheel', actuator: 'headHinge' } },
      { beat: 12, actor: 'mat', action: { type: 'stop', wheel: 'jawWheel' } },
    );
    return plan;
  };

  it('검수자 재현(main-late-dul 50박, 43박 잠김, 35박 패널): 패널 꼬리·패널 복원 34 = 보기 뒤 잠금 칩·칩 복원 창·안내 34, 일반 길 잠기기 전 42는 그대로', () => {
    const s = new Session(getLevel('main'), lateDul());
    s.goto(50);
    expect(s.state.locked).toBe(true);
    const L = s.state.lastExitBeat!;
    expect(L).toBe(43);
    expect(s.report(35)!.failures.length).toBeGreaterThan(0);
    // 35박 패널: 꼬리 '(기본 D박)'·'↺ 리허설 복원…' = openRestore(35) → restoreDefaultBeat(35, 50, 43)
    const panelD = restoreDefaultBeat(35, s.cursor, L);
    expect(panelD).toBe(34);
    expect(failTailText({ locked: true, lastExitBeat: L, restoreBeat: panelD })).toContain('(기본 34박)');
    // 'diag-go-35' → 실패 맥락(F 35) — 칩·칩 복원 창·안내 모두 같은 D
    const ctx = lockedFailContext(35, s.cursor, L)!;
    expect(ctx).toEqual({ failBeat: 35, cursor: 50, lockAt: 43, restoreBeat: 34 });
    const t = lockRestoreTarget(ctx, s.cursor, L);
    expect(t).toEqual({ from: 35, beat: 34, fromFail: true });
    // 칩이 여는 복원 창 = openRestore(t.from, 'lock') → restoreDefaultBeat(t.from, 커서, L) — 같은 식
    expect(restoreDefaultBeat(t.from, s.cursor, L)).toBe(panelD);
    expect(lockRestoreText(t.beat)).toBe('↺ 34박으로 복원…');
    expect(lockedJumpText({ beat: 35, actorName: '둘째', lockAt: L, restoreBeat: t.beat })).toBe('35박 둘째: 43박 마지막 퇴장 뒤라 읽기만 — 고치려면 ‘34박으로 복원…’');
    // 잠금 이유 본문은 그대로(L−1 이전으로 — D ≤ L−1 이라 참)
    expect(cursorLockText(L)).toContain('42박 이전으로 돌아가세요');
    expect(t.beat).toBeLessThanOrEqual(L - 1);
    // 실패 맥락 없는 잠금 칩(타임라인으로 연 지난 박)·메뉴 = L−1(RV2 그대로 — 예전 칩 식 Math.max(0, L−1))
    expect(lockRestoreTarget(null, s.cursor, L)).toEqual({ from: 43, beat: 42, fromFail: false });
    expect(lockRestoreText(lockRestoreTarget(null, s.cursor, L).beat)).toBe('↺ 42박으로 복원…');
    expect(restoreDefaultBeat(s.cursor + 1, s.cursor, L)).toBe(42);
    // D 로 복원하면 잠기지 않아 35박 둘째 계획을 고칠 수 있다(planEditBlock null)
    s.goto(t.beat);
    expect(s.state.locked).toBe(false);
    expect(planEditBlock({ loading: null, playing: false, cursorLocked: s.state.locked, lastExitBeat: s.state.lastExitBeat, planBeatLocked: () => s.lockedAt(35) })).toBeNull();
  });

  it('결과 창 첫 실패 줄(110박 결과, 첫 실패 35박): 결과 창 복원 기본값 = 보기 뒤 칩 34', () => {
    const s = new Session(getLevel('main'), lateDul());
    s.goto(110);
    const o = simulate(getLevel('main'), lateDul()).outcome;
    const F = o.failures[0]!.beat;
    expect(F).toBe(35);
    const L = s.state.lastExitBeat!;
    // 결과 창 '↺ 리허설 복원…' = openRestore(첫 실패 박)
    const resultD = restoreDefaultBeat(F, s.cursor, L);
    expect(resultD).toBe(34);
    expect(lockRestoreTarget(lockedFailContext(F, s.cursor, L), s.cursor, L).beat).toBe(resultD);
  });

  it('RV9 계획(110박 인사 실패, 35박 잠김): 9박 보기 뒤 칩은 34 그대로(D = L−1)', () => {
    const s = new Session(getLevel('main'), stoppedSignalPlan());
    s.goto(110);
    const L = s.state.lastExitBeat!;
    expect(L).toBe(35);
    const ctx = lockedFailContext(110, s.cursor, L);
    expect(lockRestoreTarget(ctx, s.cursor, L)).toEqual({ from: 110, beat: 34, fromFail: true });
    expect(lockRestoreTarget(null, s.cursor, L).beat).toBe(34);
    expect(lockedJumpText({ beat: 9, actorName: '맏이', lockAt: L, restoreBeat: 34 })).toBe('9박 맏이: 35박 마지막 퇴장 뒤라 읽기만 — 고치려면 ‘34박으로 복원…’');
  });

  it('맥락은 같은 커서·같은 잠금 박에서만 쓴다 — 커서가 바뀌면(되감기·goto·한 박·복원) L−1 로, 잠기지 않았거나 실패 박이 없으면 맥락 없음', () => {
    const s = new Session(getLevel('main'), lateDul());
    s.goto(50);
    const L = s.state.lastExitBeat!;
    const ctx = lockedFailContext(35, s.cursor, L);
    expect(lockedFailContextValid(ctx, s.cursor, L)).toBe(true);
    // 같은 커서에서 다른 박을 열어도(planBeat 만 바뀜) 그대로
    s.setPlanBeat(36);
    expect(lockedFailContextValid(ctx, s.cursor, s.state.lastExitBeat)).toBe(true);
    // 되감기: 커서 49(여전히 잠김) → 맥락 무효 → 칩 42
    s.rewind();
    expect(s.state.locked).toBe(true);
    expect(lockedFailContextValid(ctx, s.cursor, s.state.lastExitBeat)).toBe(false);
    expect(lockRestoreTarget(ctx, s.cursor, s.state.lastExitBeat!)).toEqual({ from: 43, beat: 42, fromFail: false });
    // 잠금 박이 다르면 무효(계획이 바뀌어 퇴장이 옮겨진 경우)
    expect(lockedFailContextValid(ctx, 50, 44)).toBe(false);
    expect(lockedFailContextValid(ctx, 50, null)).toBe(false);
    expect(lockedFailContextValid(null, 50, 43)).toBe(false);
    // 잠기지 않은 커서·실패 맥락 없는 보기 → null
    expect(lockedFailContext(35, 30, null)).toBeNull();
    expect(lockedFailContext(null, 50, 43)).toBeNull();
    expect(lockedFailContext(undefined, 50, 43)).toBeNull();
    expect(lockedFailContext(Number.NaN, 50, 43)).toBeNull();
    // 다른 실패 패널(F 16, 커서 22, 잠금 20)의 보기 → 그 F 의 D(15)
    expect(lockedFailContext(16, 22, 20)!.restoreBeat).toBe(15);
  });

  it('식은 restoreDefaultBeat 하나: 모든 F·C·L 에서 D = restoreDefaultBeat(F, C, L) ≤ L−1, 맥락 없으면 예전 칩 식 max(0, L−1)', () => {
    for (let C = 1; C <= 24; C++) {
      for (let L = 1; L <= C; L++) {
        expect(lockRestoreTarget(null, C, L).beat, `C${C} L${L}`).toBe(Math.max(0, L - 1));
        for (let F = 1; F <= C + 1; F++) {
          const ctx = lockedFailContext(F, C, L)!;
          expect(ctx.restoreBeat).toBe(restoreDefaultBeat(F, C, L));
          const t = lockRestoreTarget(ctx, C, L);
          expect(t.beat).toBe(ctx.restoreBeat);
          expect(t.beat).toBeLessThanOrEqual(Math.max(0, L - 1));
          expect(lockRestoreText(t.beat)).toBe(`↺ ${t.beat}박으로 복원…`);
        }
      }
    }
  });
});

describe("재재검수 O-115 — 잠긴 커서의 'N박 보기' 뒤 초점은 잠금 칩, 이름에 복원할 박·보던 박(jumpFocusPlan·lockRestoreLabel·keepFocusOnRedraw)", () => {
  it('잠긴 커서 + 배우 줄: 키보드·마우스·터치 모두 잠금 칩(lockRestore), BODY 대체 켬 · 잠기지 않은 커서는 키보드만 분류 버튼(cats) 그대로', () => {
    for (const keyboard of [true, false]) {
      expect(jumpFocusPlan({ locked: true, hasActor: true, keyboard })).toEqual({ intent: 'lockRestore', guard: true });
      expect(jumpFocusPlan({ locked: true, hasActor: false, keyboard })).toEqual({ intent: null, guard: true });
      expect(jumpFocusPlan({ locked: false, hasActor: false, keyboard })).toEqual({ intent: null, guard: false });
    }
    expect(jumpFocusPlan({ locked: false, hasActor: true, keyboard: true })).toEqual({ intent: 'cats', guard: false });
    expect(jumpFocusPlan({ locked: false, hasActor: true, keyboard: false })).toEqual({ intent: null, guard: false });
  });

  it("intentSelectors('lockRestore') = 잠금 칩 하나(분류·후보로 넘어가지 않음) · 'cats' 는 그대로", () => {
    expect(LOCK_RESTORE_SELECTOR).toBe('[data-testid="btn-lock-restore"]');
    for (const [hasSub, cat] of [[false, null], [true, 'install'], [false, 'move']] as Array<[boolean, string | null]>) {
      expect(intentSelectors('lockRestore', hasSub, cat)).toEqual([LOCK_RESTORE_SELECTOR]);
    }
    expect(intentSelectors('cats', false, null)).toEqual(['.ap-cats .btn.cat.on:not(.off)', '.ap-cats .btn.cat:not(.off)']);
  });

  it('잠금 칩 이름: 보이는 글(아이콘 말고)로 시작(WCAG 2.5.3) · 복원 창을 엶 · 복원하면 보던 박·배우를 고칠 수 있음', () => {
    const visible = lockRestoreText(34);
    const label = lockRestoreLabel({ restoreBeat: 34, planBeat: 35, actorName: '둘째', lockAt: 43 });
    expect(label).toBe('34박으로 복원… — 리허설 복원 창을 엽니다. 복원하면 35박 둘째 계획을 고칠 수 있습니다');
    expect(label.startsWith(visible.replace(/^↺\s*/, ''))).toBe(true);
    expect(label).toContain('34박으로 복원');
    expect(lockRestoreLabel({ restoreBeat: 34, planBeat: 9, actorName: '맏이', lockAt: 35 })).toBe('34박으로 복원… — 리허설 복원 창을 엽니다. 복원하면 9박 맏이 계획을 고칠 수 있습니다');
    // 맥락 없음(D = L−1, 보던 박 = 계획 박) — 마지막 퇴장 박 그 자체도 L−1 로 복원하면 고칠 수 있음
    expect(lockRestoreLabel({ restoreBeat: 42, planBeat: 43, actorName: '둘째', lockAt: 43 })).toContain('복원하면 43박 둘째 계획을 고칠 수 있습니다');
    // 보던 박이 마지막 퇴장 뒤(planBeat > L)면 복원해도 그 박은 예측 잠금 — 퇴장 전 계획을 고친다고 밝힘
    const after = lockRestoreLabel({ restoreBeat: 42, planBeat: 50, actorName: '둘째', lockAt: 43 });
    expect(after.startsWith('42박으로 복원…')).toBe(true);
    expect(after).toContain('43박 마지막 퇴장 전 계획을 고칠 수 있습니다');
    // O-123: 그 박에 그 배우가 이미 퇴장했으면(main-late-dul 막내 11박 퇴장 — 21박) 복원해도 그 박 계획은 못 고침 — 퇴장 전 박을 고친다고 밝힘
    const gone = lockRestoreLabel({ restoreBeat: 42, planBeat: 21, actorName: '막내', lockAt: 43, gone: true });
    expect(gone).toBe('42박으로 복원… — 리허설 복원 창을 엽니다. 복원하면 막내 퇴장 전 박의 계획을 고칠 수 있습니다(보던 21박 막내 — 이미 퇴장한 뒤)');
    expect(gone.startsWith('42박으로 복원…')).toBe(true);
    expect(gone).not.toContain('21박 막내 계획을 고칠 수 있습니다');
    expect(lockRestoreLabel({ restoreBeat: 34, planBeat: 35, actorName: '둘째', lockAt: 43, gone: false })).toBe(label);
    expect(after).toContain('50박 둘째');
    expect(after).not.toContain('복원하면 50박 둘째 계획을 고칠 수 있습니다');
  });

  it('보던 박이 퇴장 뒤면 복원해도 그 박은 예측 잠금(main-late-dul: 42박 복원 → 43박은 편집 가능, 50박은 PLAN_BEAT_LOCK_TEXT)', () => {
    const s = new Session(getLevel('main'), SOLUTIONS.find((x) => x.id === 'main-late-dul')!.plan);
    s.goto(42);
    expect(s.state.locked).toBe(false);
    const block = (b: number) => planEditBlock({ loading: null, playing: false, cursorLocked: false, lastExitBeat: s.state.lastExitBeat, planBeatLocked: () => s.lockedAt(b) });
    expect(block(43)).toBeNull();
    expect(block(50)).toBe(PLAN_BEAT_LOCK_TEXT);
  });

  it('다시 그릴 때 지킬 초점: 키보드 초점·다음 단계 의도는 지금처럼, 마우스·터치로 받은 초점은 잠금 칩만', () => {
    expect(keepFocusOnRedraw({ keyboard: true, intent: false, testid: 'btn-step' })).toBe(true);
    expect(keepFocusOnRedraw({ keyboard: false, intent: true, testid: null })).toBe(true);
    expect(keepFocusOnRedraw({ keyboard: false, intent: false, testid: 'btn-step' })).toBe(false);
    expect(keepFocusOnRedraw({ keyboard: false, intent: false, testid: null })).toBe(false);
    expect(keepFocusOnRedraw({ keyboard: false, intent: false, testid: 'btn-lock-restore' })).toBe(true);
  });
});
