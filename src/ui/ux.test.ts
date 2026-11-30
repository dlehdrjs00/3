/**
 * UX 단위 테스트(화면 없이): 무대 뒤 도식 배치·라벨 충돌 회피·탭 스냅, 할 일 점검표, 실패 원인 추적.
 * 4단계 회귀: F4 탭·놓기 해석(resolvePointer), O-1 노출 원인 줄의 배우, 교대 실패 처방(연결/가동),
 * 잠금 전 걸쇠 유지(hold) 실패 표시(errorCauses), 이동 미리보기 노출 예상 = 엔진 판정.
 * 5단계 회귀: O-9 가동 중인 장치 처방(c 항목), O-12 잠금 뒤 hold 실패의 moved 구분 처방, L-11 미리보기 경고 순서,
 * 키보드(타임라인 로빙 이동·창 Tab 가두기·다음 단계 초점) 순수 함수.
 * 5단계 보완: 조작 버튼이 막히거나 사라질 때 초점 되살리기(B1 재생 중 한 박 · B2 0박 되감기 · B3 실패 다시 보기 → 직전 박).
 */
import { describe, expect, it } from 'vitest';
import { legalActions, simulate, planIssues, validateAction } from '../core';
import type { Plan, SimState } from '../core/types';
import { getLevel, SOLUTIONS } from '../levels';
import { BackstageLayout, backstageLabels, describeCell, hasTarget, hitTest, resolvePointer, snapCandidate } from './backstage';
import { canvasTargets, emptyPick, visibleCandidates } from './candidates';
import {
  cueLabel,
  diagnoseFailure,
  errorCauses,
  handoverBeatFor,
  handoverDeviceHint,
  handoverFixText,
  holdWhy,
  previewInfo,
  previewParts,
  stillBoundText,
  stuckDevicePointers,
  worstCueSubpose,
} from './diagnose';
import { controlDisabled, controlFallback, gridMove, intentSelectors, rescueOrder, trapTarget } from './a11y';
import { MAIN_A_ITEMS, VARIANTS, editItems, planOf } from '../levels/solutions';
import { CELLS } from '../levels/stage';
import { miniHit, miniWindow } from './miniTimeline';
import { planGoals } from './goals';
import { Session } from './session';
import { boxesOverlap, estimateWidth, placeLabels, type LabelReq } from './labelPlacer';

const MAIN = getLevel('main');
const REH1 = getLevel('rehearsal1');

function solPlan(id: string): Plan {
  const s = SOLUTIONS.find((x) => x.id === id);
  if (!s) throw new Error(`해법 없음: ${id}`);
  return JSON.parse(JSON.stringify(s.plan)) as Plan;
}

function stateAt(levelId: string, plan: Plan, beat: number): SimState {
  const lv = getLevel(levelId);
  return simulate(lv, plan, { judge: false, untilBeat: beat }).states[beat]!;
}

describe('labelPlacer', () => {
  it('놓인 라벨끼리 겹치지 않고, 자리가 없으면 생략한다(must 는 예외)', () => {
    const anchor = { x: 50, y: 50, w: 10, h: 10 };
    const reqs: LabelReq[] = Array.from({ length: 12 }, (_, i) => ({
      id: `l${i}`,
      texts: [`라벨 ${i} 길게 쓴 이름`, `L${i}`],
      anchor,
      priority: i,
      size: 10,
      color: '#fff',
      bg: '#000',
    }));
    const { placed, hidden } = placeLabels(reqs, [], { x: 0, y: 0, w: 120, h: 120 });
    for (let i = 0; i < placed.length; i++)
      for (let j = i + 1; j < placed.length; j++) expect(boxesOverlap(placed[i].box, placed[j].box)).toBe(false);
    expect(placed.length + hidden.length).toBe(12);
    // 높은 우선순위가 먼저 자리를 차지한다
    expect(placed.some((p) => p.req.id === 'l11')).toBe(true);
  });

  it('자기 대상 아이콘을 덮지 않는다', () => {
    const anchor = { x: 100, y: 40, w: 20, h: 20 };
    const { placed } = placeLabels(
      [{ id: 'a', texts: ['빨래집게 0%'], anchor, priority: 1, size: 10, color: '#fff', bg: '#000' }],
      [],
      { x: 0, y: 0, w: 200, h: 100 },
    );
    expect(placed).toHaveLength(1);
    expect(boxesOverlap(placed[0].box, anchor, -1)).toBe(false);
  });

  it('글자 폭 추정: 한글은 1em, 숫자는 0.6em', () => {
    expect(estimateWidth('턱', 10)).toBeCloseTo(10);
    expect(estimateWidth('12', 10)).toBeCloseTo(12);
  });
});

describe('무대 뒤 도식 배치(휴대폰 세로)', () => {
  for (const [w, h] of [
    [330, 224],
    [356, 236],
  ] as const) {
    it(`${w}×${h}: 칸이 38px 이상이고 서로 겹치지 않는다`, () => {
      const L = new BackstageLayout(MAIN, w, h);
      expect(L.cellW).toBeGreaterThanOrEqual(38);
      expect(L.cellH).toBeGreaterThanOrEqual(38);
      const rects = [];
      for (let r = 0; r < MAIN.rails.length; r++) for (let c = 0; c < MAIN.columns.length; c++) rects.push(L.cellRect({ r, c }));
      for (let i = 0; i < rects.length; i++) {
        const b = rects[i];
        expect(b.x).toBeGreaterThanOrEqual(L.gutterL - 1);
        expect(b.x + b.w).toBeLessThanOrEqual(w);
        for (let j = i + 1; j < rects.length; j++) expect(boxesOverlap(rects[i], rects[j])).toBe(false);
      }
    });
  }

  it('같은 열은 곧은 광선 위에 있고, 조명 쪽 레일이 더 좁다(원근)', () => {
    const L = new BackstageLayout(MAIN, 356, 236);
    for (let c = 0; c < MAIN.columns.length; c++) {
      const a = L.cell({ r: 0, c });
      const b = L.cell({ r: 1, c });
      const d = L.cell({ r: 2, c });
      const cross = (b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x);
      expect(Math.abs(cross)).toBeLessThan(1e-6);
    }
    const w0 = L.cell({ r: 0, c: 4 }).x - L.cell({ r: 0, c: 0 }).x;
    const w2 = L.cell({ r: 2, c: 4 }).x - L.cell({ r: 2, c: 0 }).x;
    expect(w0).toBeLessThan(w2);
    // 출구는 마지막 레일과 스크린 사이 띠
    const ex = L.exit('trap')!;
    expect(ex.y).toBeGreaterThan(L.cell({ r: 2, c: 0 }).y + L.cellH / 2);
    expect(ex.y).toBeLessThan(L.yScreen);
  });

  it('기준 해법 12박 장면: 라벨끼리 겹치지 않고 배우 이름은 모두 나온다', () => {
    const st = stateAt('main', solPlan('main-A'), 12);
    for (const [w, h] of [
      [330, 224],
      [356, 236],
      [480, 300],
    ] as const) {
      const L = new BackstageLayout(MAIN, w, h);
      const view = { state: st, selectedActor: null, candidates: [], pending: null, focus: null, dragOver: null, actorNotes: {}, locked: false, showReach: false };
      const { reqs, obstacles } = backstageLabels(L, view);
      const { placed } = placeLabels(reqs, obstacles, { x: 0, y: 0, w, h });
      const free = placed.filter((p) => !p.overlapped);
      for (let i = 0; i < free.length; i++)
        for (let j = i + 1; j < free.length; j++) expect(boxesOverlap(free[i].box, free[j].box), `${free[i].text} / ${free[j].text}`).toBe(false);
      const names = placed.filter((p) => p.req.id.startsWith('actor:')).map((p) => p.text);
      for (const a of MAIN.actors) if (st.actors[a.id]?.cell) expect(names.some((n) => n.startsWith(a.name))).toBe(true);
    }
  });

  it('탭: 장치 아이콘을 누르면 장치가, 칸 가운데를 누르면 칸이 먼저 잡힌다', () => {
    const st = stateAt('rehearsal1', { levelId: 'rehearsal1', entries: [] }, 0);
    const L = new BackstageLayout(REH1, 330, 224);
    const ap = L.actuatorAt(st.actuators.clamp.cell);
    expect(hitTest(L, st, ap.x, ap.y)[0]).toEqual({ kind: 'actuator', toolId: 'clamp' });
    const c = L.cell({ r: 1, c: 0 });
    expect(hitTest(L, st, c.x, c.y + 4)[0]).toEqual({ kind: 'cell', cell: { r: 1, c: 0 } });
  });

  it('스냅: 후보 칸 바로 바깥(틈)을 눌러도 가장 가까운 후보로 맞춘다', () => {
    const st = stateAt('rehearsal1', { levelId: 'rehearsal1', entries: [] }, 0);
    const L = new BackstageLayout(REH1, 330, 224);
    const b = L.cellRect({ r: 1, c: 0 });
    const cands = [
      { kind: 'cell' as const, cell: { r: 1, c: 0 } },
      { kind: 'cell' as const, cell: { r: 0, c: 0 } },
    ];
    const s = snapCandidate(L, st, b.x + b.w / 2, b.y + b.h + 2, cands);
    expect(s?.target).toEqual({ kind: 'cell', cell: { r: 1, c: 0 } });
    // 멀리 떨어진 곳은 스냅하지 않는다
    expect(snapCandidate(L, st, L.w - 2, 2, cands)).toBeNull();
  });

  it('칸 설명에 배우·장치·바퀴가 나온다', () => {
    const st = stateAt('rehearsal1', { levelId: 'rehearsal1', entries: [] }, 0);
    expect(describeCell(REH1, st, { r: 2, c: 0 })).toContain('빨래집게');
    expect(describeCell(REH1, st, { r: 2, c: 1 })).toContain('막내');
  });
});

describe('할 일 점검표', () => {
  it('기준 해법은 모두 완료, 빈 계획은 모두 남음', () => {
    const done = planGoals(MAIN, simulate(MAIN, solPlan('main-A'), { judge: false }));
    expect(done.length).toBe(MAIN.actors.length * 2 + 1);
    expect(done.every((g) => g.done)).toBe(true);
    const empty = planGoals(MAIN, simulate(MAIN, { levelId: 'main', entries: [] }, { judge: false }));
    expect(empty.some((g) => g.done)).toBe(false);
    expect(empty.find((g) => g.key === 'bow')?.text).toContain('래치');
  });

  it('인사 래치를 빼면 인사 항목만 남는다', () => {
    const p = solPlan('main-A');
    p.entries = p.entries.filter((e) => !(e.action.type === 'attach' && e.action.tool === 'bowLatch'));
    const g = planGoals(MAIN, simulate(MAIN, p, { judge: false }));
    expect(g.filter((x) => !x.done).map((x) => x.key)).toEqual(['bow']);
  });
});

describe('실패 원인 추적', () => {
  it('막내 교대를 빼면: 막차 놓침 원인에 퇴장 거부·교대가 나오고 고칠 박이 있다', () => {
    const p = solPlan('main-A');
    p.entries = p.entries.filter((e) => !(e.actor === 'maknae' && e.action.type === 'handover'));
    const res = simulate(MAIN, p, { untilBeat: 25 });
    const f = res.outcome.failures.find((x) => x.reason === 'MISSED_BUS' && x.actorId === 'maknae');
    expect(f).toBeTruthy();
    const lines = diagnoseFailure(MAIN, f!, {
      reports: res.reports,
      struct: simulate(MAIN, p, { judge: false }),
      plan: p,
      issues: planIssues(MAIN, p),
    });
    const text = lines.map((l) => l.text).join('\n');
    expect(text).toContain('막내');
    expect(lines.some((l) => l.kind === 'cause' && l.beat !== null)).toBe(true);
    expect(lines.some((l) => l.kind === 'fix' && /교대/.test(l.text))).toBe(true);
  });

  it('인사 래치 미설치: 래치 연결 예약이 없다고 말한다', () => {
    const p = solPlan('main-A');
    p.entries = p.entries.filter((e) => !(e.action.type === 'attach' && e.action.tool === 'bowLatch'));
    const lines = diagnoseFailure(
      MAIN,
      { beat: 110, reason: 'BOW', message: '인사 0회' },
      { reports: [], struct: simulate(MAIN, p, { judge: false }), plan: p, issues: planIssues(MAIN, p) },
    );
    expect(lines[0].text).toContain('래치');
    expect(lines.some((l) => l.kind === 'fix')).toBe(true);
  });
});

describe('3단계: 새 규칙 표시', () => {
  it('R-7.4b 걸쇠 유지 실패(main-double-yawn): 누가·몇 박·무엇을 말하고, 가장 나쁜 자세는 q 그대로', () => {
    const p = solPlan('main-double-yawn');
    const res = simulate(MAIN, p, { untilBeat: 50 });
    const f = res.outcome.failures.find((x) => x.reason === 'POST_EXIT_CUE');
    expect(f?.beat).toBe(46);
    const rep = res.reports[45]!;
    const hold = rep.cueChecks.find((c) => c.kind === 'hold' && !c.ok)!;
    expect(hold.ious).toHaveLength(4);
    expect(cueLabel(MAIN, hold)).toBe('턱 제자리');
    const w = worstCueSubpose(MAIN, hold)!;
    // hold 는 ious 인덱스 = 서브포즈 q (지정 서브포즈로 바꾸면 안 된다)
    expect(w.q).toBe(hold.ious.indexOf(Math.min(...hold.ious)));
    const lines = diagnoseFailure(MAIN, f!, { reports: res.reports, struct: simulate(MAIN, p, { judge: false }), plan: p, issues: planIssues(MAIN, p) });
    const text = lines.map((l) => l.text).join('\n');
    expect(text).toContain('46박(턱 빈 박)에 턱 장치가 제자리를 지키지 못함');
    expect(text).toMatch(/3박 막내: 턱 바퀴 주기 2·위상 0/);
    const fixLine = lines.find((l) => l.kind === 'fix');
    expect(fixLine?.beat).toBe(3);
    expect(fixLine?.actorId).toBe('maknae');
  });

  it('필수 큐 라벨·서브포즈는 지정 서브포즈 순', () => {
    const jaw = MAIN.roles.find((r) => r.id === 'jaw')!;
    const cc = { roleId: 'jaw', partId: 'jaw', ok: false, ious: [0.9, 0.5], kind: 'required' as const };
    expect(cueLabel(MAIN, cc)).toBe('턱 큐');
    expect(worstCueSubpose(MAIN, cc)?.q).toBe(jaw.designatedSubposes[1]);
  });

  it('R-5.10 STILL_BOUND: 퇴장 박 전 마지막 필수 박에 교대를 제안', () => {
    expect(handoverBeatFor(MAIN, 'jaw', 11)).toBe(8);
    expect(handoverBeatFor(MAIN, 'jaw', 11, 9)).toBe(12); // 이미 지난 박이면 그 뒤 첫 필수 박
    expect(stillBoundText(MAIN, 'jaw', 11).text).toBe('턱 역할을 쥔 채 퇴장 불가 — 먼저 8박(●)에 교대');
    const p = solPlan('main-no-handover');
    const res = simulate(MAIN, p, { untilBeat: 21 });
    const f = res.outcome.failures.find((x) => x.reason === 'MISSED_BUS' && x.actorId === 'maknae')!;
    const lines = diagnoseFailure(MAIN, f, { reports: res.reports, struct: simulate(MAIN, p, { judge: false }), plan: p, issues: planIssues(MAIN, p) });
    expect(lines.some((l) => l.kind === 'cause' && /11박 막내 퇴장 거부: 턱 역할을 쥔 채 퇴장 불가 — 먼저 8박/.test(l.text))).toBe(true);
    expect(lines.some((l) => l.kind === 'fix' && l.beat === 8)).toBe(true);
  });

  it('미니 타임라인: 구간은 초점 박을 포함하고 1..total 안, 탭 좌표 → 박·배우 줄', () => {
    expect(miniWindow(110, 9, 1)).toEqual({ start: 1, end: 9 });
    expect(miniWindow(110, 9, 50)).toEqual({ start: 48, end: 56 });
    expect(miniWindow(110, 9, 110)).toEqual({ start: 102, end: 110 });
    expect(miniWindow(22, 40, 5)).toEqual({ start: 1, end: 22 });
    for (let f = 1; f <= 110; f += 7) {
      const w = miniWindow(110, 8, f);
      expect(f).toBeGreaterThanOrEqual(w.start);
      expect(f).toBeLessThanOrEqual(w.end);
    }
    const geo = { width: 24 + 9 * 30, labelW: 24, headH: 13, rowH: 12, k: 9, start: 10, rows: 3 };
    expect(miniHit(24 + 30 * 2 + 5, 5, geo)).toEqual({ beat: 12, row: -1 });
    expect(miniHit(24 + 30 * 4 + 5, 13 + 12 * 1 + 3, geo)).toEqual({ beat: 14, row: 1 });
    expect(miniHit(10, 13 + 12 * 2 + 3, geo)).toEqual({ beat: null, row: 2 });
    expect(miniHit(9999, 9999, geo)).toEqual({ beat: 18, row: 2 });
  });
});

describe('4단계: F4 탭·놓기 해석(resolvePointer) — 명시적 대상은 다른 후보로 스냅하지 않는다', () => {
  // 종합 무대: 1박 막내 통로(2레일·3열) 이동 뒤 2박 시작 — 막내는 아직 턱 역할 소품을 쥐고 있다
  const plan1: Plan = { levelId: 'main', entries: [{ beat: 1, actor: 'maknae', action: { type: 'move', path: [{ r: 1, c: 2 }], gait: 'walk' } }] };
  const st = stateAt('main', plan1, 1);
  const legal = legalActions(MAIN, st, 'maknae', 2);
  const cands = canvasTargets(MAIN, legal, emptyPick(), visibleCandidates(MAIN, legal, emptyPick()));

  for (const [w, h] of [
    [412 - 26, 260],
    [330, 224],
    [290, 190],
  ] as const) {
    it(`${w}×${h}: 교대 전 트랩(후보 아님)을 누르면 이웃 칸이 아니라 트랩 그대로(ok=false), 사유는 STILL_BOUND`, () => {
      const L = new BackstageLayout(MAIN, w, h);
      expect(st.actors.maknae!.boundRole).toBe('jaw');
      expect(hasTarget(cands, { kind: 'exit', exitId: 'trap' })).toBe(false);
      expect(cands.length).toBeGreaterThan(0);
      const ex = L.exit('trap')!;
      // 옛 동작: snapCandidate 는 반경 안의 이웃 후보 칸(3레일·4열)을 고른다 — 결함 F4 의 원인
      expect(snapCandidate(L, st, ex.x, ex.y, cands)?.target.kind).toBe('cell');
      const res = resolvePointer(L, st, ex.x, ex.y, cands);
      expect(res).toEqual({ target: { kind: 'exit', exitId: 'trap' }, ok: false, d: 0, ambiguous: [] });
      // 화면이 알리는 사유(validateAction → stillBoundText)
      const r = validateAction(MAIN, st, 'maknae', { type: 'move', path: [{ exit: 'trap' }], gait: 'walk' }, 2);
      expect(r.ok).toBe(false);
      expect(r.reason).toBe('STILL_BOUND');
      expect(stillBoundText(MAIN, st.actors.maknae!.boundRole, 2).text).toMatch(/^턱 역할을 쥔 채 퇴장 불가 — 4박\(●\)에 교대한 뒤 퇴장$/);
      // 드래그 반경(칸×0.7)으로도 같다
      expect(resolvePointer(L, st, ex.x, ex.y, cands, Math.max(24, L.cellSize * 0.7))?.ok).toBe(false);
    });
  }

  it('후보 칸 안·틈은 그대로 스냅, 후보 아닌 칸의 안쪽 절반은 스냅하지 않는다', () => {
    const L = new BackstageLayout(MAIN, 330, 224);
    const cell = cands.find((t) => t.kind === 'cell')!;
    expect(cell.kind).toBe('cell');
    const b = L.cellRect((cell as { cell: { r: number; c: number } }).cell);
    expect(resolvePointer(L, st, b.x + b.w / 2, b.y + b.h / 2, cands)).toMatchObject({ target: cell, ok: true, d: 0 });
    // 칸 바로 아래 틈(2px)
    const gap = resolvePointer(L, st, b.x + b.w / 2, b.y + b.h + 2, cands);
    expect(gap?.ok).toBe(true);
    // 후보가 아닌 칸(1레일·5열: 멀리 떨어짐)의 가운데
    const far = { r: 0, c: 4 };
    expect(hasTarget(cands, { kind: 'cell', cell: far })).toBe(false);
    const fc = L.cell(far);
    expect(resolvePointer(L, st, fc.x, fc.y, cands)).toMatchObject({ target: { kind: 'cell', cell: far }, ok: false });
  });

  it('교대 뒤(역할 소품 없음) 출구 칸에서는 트랩이 후보 — 트랩을 누르면 그대로 고른다', () => {
    const p = solPlan('main-A');
    const st10 = stateAt('main', p, 10);
    expect(st10.actors.maknae!.boundRole).toBeNull();
    const lg = legalActions(MAIN, st10, 'maknae', 11);
    const cs = canvasTargets(MAIN, lg, emptyPick(), visibleCandidates(MAIN, lg, emptyPick()));
    expect(hasTarget(cs, { kind: 'exit', exitId: 'trap' })).toBe(true);
    const L = new BackstageLayout(MAIN, 330, 224);
    const ex = L.exit('trap')!;
    expect(resolvePointer(L, st10, ex.x, ex.y, cs)).toMatchObject({ target: { kind: 'exit', exitId: 'trap' }, ok: true });
  });

  it('다른 배우 아이콘 위에 놓으면 그 배우(ok=false) — 옆 칸으로 스냅하지 않는다', () => {
    const L = new BackstageLayout(MAIN, 330, 224);
    const st0 = stateAt('main', { levelId: 'main', entries: [] }, 0);
    const lg = legalActions(MAIN, st0, 'maknae', 1);
    const cs = canvasTargets(MAIN, lg, emptyPick(), visibleCandidates(MAIN, lg, emptyPick()));
    for (const other of ['dul', 'mat']) {
      const c = st0.actors[other]!.cell!;
      const p = L.actorAt(c);
      const res = resolvePointer(L, st0, p.x, p.y, cs);
      expect(res?.ok, other).toBe(false);
      expect(res?.target, other).toEqual({ kind: 'actor', actorId: other });
    }
  });
});

describe('4단계: 원인 줄·처방', () => {
  function diag(levelId: string, plan: Plan, pickFail = (f: { reason: string }) => true) {
    const lv = getLevel(levelId);
    const full = simulate(lv, plan);
    const f = full.outcome.failures.find(pickFail)!;
    return diagnoseFailure(lv, f, { reports: full.reports, struct: simulate(lv, plan, { judge: false }), plan, issues: planIssues(lv, plan) });
  }

  it('O-1 reh2-twice: 노출 원인 줄이 드러난 배우(막내)를 넘긴다 → [N박 보기]가 막내를 고른다', () => {
    const lines = diag('rehearsal2', solPlan('reh2-twice'));
    const c4 = lines.find((l) => l.kind === 'cause' && l.beat === 4)!;
    expect(c4.text).toContain('4박 노출 +10 — 막내');
    expect(c4.actorId).toBe('maknae');
    expect(lines.find((l) => l.kind === 'fix' && /수그려/.test(l.text))?.actorId).toBe('maknae');
  });

  it('교대 실패 사유 꼬리 읽기(handoverDeviceHint)와 처방(handoverFixText)', () => {
    const un = '턱: 장치 그림자 q1 IoU 0.00 < 0.80 · 턱 창 안 장치: 연결 안 된 빨래집게(2레일·1열)(장치로 치지 않음) — 못·캠 연결';
    expect(handoverDeviceHint(un)).toEqual({ part: '턱', running: [], unlinked: ['빨래집게(2레일·1열)'], stopped: [] });
    expect(handoverFixText(un)).toMatch(/빨래집게\(2레일·1열\)에 신호가 없어 장치로 치지 않음: .*못·캠으로 바퀴에 연결/);
    const st = '턱: 장치 그림자 q3 IoU 0.14 < 0.80 · 턱 창 안 장치: 바퀴가 멈춘 빨래집게(2레일·1열) — 바퀴 가동(다음 박부터 효력)';
    expect(handoverDeviceHint(st)).toEqual({ part: '턱', running: [], unlinked: [], stopped: ['빨래집게(2레일·1열)'] });
    expect(handoverFixText(st)).toMatch(/바퀴가 멈춰 있음: .*바퀴 ‘가동’/);
    const both = '턱: 장치 그림자 q1 IoU 0.00 < 0.80 · 턱 창 안 장치: 연결 안 된 예비 집게(2레일·2열)(장치로 치지 않음), 바퀴가 멈춘 빨래집게(2레일·1열) — 못·캠 연결 / 바퀴 가동(다음 박부터 효력)';
    expect(handoverDeviceHint(both)).toEqual({ part: '턱', running: [], unlinked: ['예비 집게(2레일·2열)'], stopped: ['빨래집게(2레일·1열)'] });
    expect(handoverDeviceHint('턱: 장치 그림자 q1 IoU 0.13 < 0.80')).toBeNull();
    expect(handoverFixText(undefined)).toContain('레일');
  });

  it('못 없는 집게(main-A 에서 2박 못 연결을 뺌): 처방은 "못·캠으로 연결", 고칠 박은 교대 전 박(7)', () => {
    const p = solPlan('main-A');
    p.entries = p.entries.filter((e) => !(e.beat === 2 && e.actor === 'maknae' && e.action.type === 'attach'));
    const lines = diag('main', p, (f) => f.reason === 'MISSED_BUS');
    const cause8 = lines.find((l) => l.kind === 'cause' && l.beat === 8)!;
    expect(cause8.text).toContain('연결 안 된 빨래집게(2레일·1열)(장치로 치지 않음)');
    const fx = lines.find((l) => l.kind === 'fix' && /교대/.test(l.text) && /손을 떼고/.test(l.text))!;
    expect(fx.text).toContain('못·캠으로 바퀴에 연결');
    expect(fx.text).not.toContain('레일(조명');
    expect(fx.beat).toBe(7);
    expect(fx.actorId).toBe('maknae');
  });

  it('바퀴가 멈춘 집게(main-frozen-jaw): 처방은 "바퀴 가동"', () => {
    const lines = diag('main', solPlan('main-frozen-jaw'), (f) => f.reason === 'MISSED_BUS');
    const fx = lines.find((l) => l.kind === 'fix' && /손을 떼고/.test(l.text))!;
    expect(fx.text).toContain('바퀴 ‘가동’');
    expect(fx.text).not.toContain('레일(조명');
  });

  it('꼬리가 없으면 예전 처방(레일·위상·가동)', () => {
    expect(handoverFixText('턱: 장치 그림자 q1 IoU 0.13 < 0.80')).toBe('장치 레일(조명 쪽일수록 그림자가 큼)·위상·가동을 확인');
  });
});

describe('4단계: 잠금 전 걸쇠 유지(hold) 실패 표시 — +4 만, POST_EXIT_CUE 문구 없음', () => {
  for (const [id, beat, role, q] of [
    ['main-early-double-yawn', 6, '턱', 1],
    ['main-flap-wing', 12, '날개', 1],
  ] as const) {
    it(`${id} ${beat}박: 잠금 전 hold 실패 → 오차 +4, 까닭 '${role} 제자리 …: 빈 박에 움직임', 세부 자세 ${q + 1}/4`, () => {
      const res = simulate(MAIN, solPlan(id));
      expect(res.outcome.success).toBe(true);
      expect(res.outcome.failures).toHaveLength(0);
      expect(res.outcome.postExitCueFailures).toHaveLength(0);
      const rep = res.reports[beat - 1]!;
      expect(res.states[beat - 1]!.locked).toBe(false);
      const hold = rep.cueChecks.find((c) => c.kind === 'hold' && !c.ok)!;
      expect(hold).toBeTruthy();
      expect(rep.errorAdded).toBe(4);
      expect(rep.failures).toHaveLength(0);
      expect(cueLabel(MAIN, hold)).toBe(`${role} 제자리`);
      expect(worstCueSubpose(MAIN, hold)?.q).toBe(q);
      const why = errorCauses(MAIN, rep);
      expect(why.some((w) => w.startsWith(`${role} 제자리 `) && w.endsWith(': 빈 박에 움직임')), why.join(' / ')).toBe(true);
      expect(why.join(' ')).not.toMatch(/퇴장 뒤|POST_EXIT/);
    });
  }

  it('잠금 전 hold 실패가 섞인 의심 실패(main-double-yawn SUSPICION) 원인 줄: 제자리 실패 박 수와 바퀴 조정 박을 말한다', () => {
    const p = solPlan('main-double-yawn');
    const full = simulate(MAIN, p);
    const f = full.outcome.failures.find((x) => x.reason === 'SUSPICION')!;
    const lines = diagnoseFailure(MAIN, f, { reports: full.reports, struct: simulate(MAIN, p, { judge: false }), plan: p, issues: planIssues(MAIN, p) });
    const err = lines.find((l) => l.kind === 'cause' && /오차 \+4/.test(l.text))!;
    expect(err.text).toMatch(/턱 제자리 실패 \d+박\(빈 박에 움직임\)/);
    const fx = lines.find((l) => l.kind === 'fix' && /빈 박\(○\)엔 멈춰/.test(l.text))!;
    expect(fx.text).toContain('3박 막내가 맞춘 턱 바퀴(주기 2·위상 0)');
    expect(fx.beat).toBe(3);
    expect(fx.actorId).toBe('maknae');
  });
});

describe('4단계: 이동 미리보기의 노출 예상 = 엔진 판정(재감사 R6 보조)', () => {
  it('리허설 2: 4박(날개 쉼) 통로 진입 미리보기는 노출 +10, 6박(날개 올림)은 0 — 진행 결과와 같은 값', () => {
    const lv = getLevel('rehearsal2');
    const s = new Session(lv, { levelId: 'rehearsal2', entries: [] });
    const walkPass = { type: 'move' as const, path: [{ r: 1, c: 2 }], gait: 'walk' as const };
    for (const [beat, add] of [
      [4, 10],
      [6, 0],
    ] as const) {
      const pv = s.preview('maknae', walkPass, beat)!;
      expect(pv.accepted).toBe(true);
      const ref = simulate(lv, { levelId: 'rehearsal2', entries: [{ beat, actor: 'maknae', action: walkPass }] }, { untilBeat: beat }).reports[beat - 1]!;
      expect(pv.report.exposureAdded).toBe(add);
      expect(pv.report.maxExposure).toBeCloseTo(ref.maxExposure, 10);
      expect(pv.report.exposedActors).toEqual(ref.exposedActors);
    }
  });
});

describe('5단계 O-9: 교대 실패 꼬리의 가동 중인 장치(c 항목) 처방', () => {
  const C_TAIL = '턱: 장치 그림자 q1 IoU 0.13 < 0.80 · 턱 창 안 장치: 가동 중인 빨래집게(2레일·1열) — 바퀴 주기·위상·장치 자리 확인';
  const C_FIX = '교대 전 박에 빨래집게(2레일·1열)의 바퀴 주기·위상(조정)이나 장치 자리를 확인 — 목표 윤곽과 겹치게';

  it('계약 문자열: c 항목 읽기와 처방', () => {
    expect(handoverDeviceHint(C_TAIL)).toEqual({ part: '턱', running: ['빨래집게(2레일·1열)'], unlinked: [], stopped: [] });
    expect(handoverFixText(C_TAIL)).toBe(C_FIX);
  });

  it('계약 문자열: c → b 순서, a 는 c 가 있으면 처방하지 않음(엔진도 넣지 않지만 섞여 와도 무시)', () => {
    const cb = '턱: 장치 그림자 q1 IoU 0.10 < 0.80 · 턱 창 안 장치: 가동 중인 빨래집게(2레일·1열), 바퀴가 멈춘 턱 부채(3레일·1열) — 바퀴 주기·위상·장치 자리 확인 / 바퀴 가동(다음 박부터 효력)';
    expect(handoverDeviceHint(cb)).toEqual({ part: '턱', running: ['빨래집게(2레일·1열)'], unlinked: [], stopped: ['턱 부채(3레일·1열)'] });
    expect(handoverFixText(cb)).toBe(`${C_FIX} / 턱 부채(3레일·1열)의 바퀴가 멈춰 있음: 교대 전 박에 바퀴 ‘가동’(다음 박부터 효력)`);
    const cba = cb.replace(' — ', ', 연결 안 된 예비 집게(2레일·2열)(장치로 치지 않음) — ');
    expect(handoverDeviceHint(cba)?.unlinked).toEqual(['예비 집게(2레일·2열)']);
    expect(handoverFixText(cba)).not.toContain('못·캠');
  });

  it('실제 엔진 출력: wrongPhase + 6박 예비 턱 부채 → 꼬리 c 항목, 고칠 것은 주기·위상·자리, [7박 보기]·막내', () => {
    const items = editItems(VARIANTS.wrongPhase, [], [[6, 'maknae', { type: 'install', tool: 'jawFan', cell: CELLS.jawCanon }]]);
    const p = planOf('main', items);
    const full = simulate(MAIN, p);
    const ho8 = full.reports[7]!.handovers.find((h) => h.actorId === 'maknae')!;
    expect(ho8.ok).toBe(false);
    expect(ho8.reason).toBe(C_TAIL);
    const f = full.outcome.failures.find((x) => x.reason === 'MISSED_BUS')!;
    const lines = diagnoseFailure(MAIN, f, { reports: full.reports, struct: simulate(MAIN, p, { judge: false }), plan: p, issues: planIssues(MAIN, p) });
    const fx = lines.find((l) => l.kind === 'fix' && /손을 떼고/.test(l.text))!;
    expect(fx.text).toContain(C_FIX);
    expect(fx.text).not.toContain('못·캠');
    expect(fx.beat).toBe(7);
    expect(fx.actorId).toBe('maknae');
  });

  it('실제 엔진 출력: 위상만 틀린 경우(main-wrong-phase)도 c 항목 처방', () => {
    const p = solPlan('main-wrong-phase');
    const full = simulate(MAIN, p);
    const f = full.outcome.failures.find((x) => x.reason === 'MISSED_BUS')!;
    const lines = diagnoseFailure(MAIN, f, { reports: full.reports, struct: simulate(MAIN, p, { judge: false }), plan: p, issues: planIssues(MAIN, p) });
    const fx = lines.find((l) => l.kind === 'fix' && /손을 떼고/.test(l.text))!;
    expect(fx.text).toContain(C_FIX);
    expect(fx.beat).toBe(7);
  });
});

describe('5단계 O-12: 잠금 뒤 빈 박 hold 실패를 CueCheck.moved 로 나눠 처방', () => {
  // 검토관 재현: A + 둘째 30박 꼬리 바퀴 정지·32박 재가동·34·35박 퇴장 → 44박 POST_EXIT_CUE(moved=false)
  const stuckPlan = () =>
    planOf(
      'main',
      editItems(MAIN_A_ITEMS, [[26, 'dul'], [27, 'dul']], [
        [30, 'dul', { type: 'stop', wheel: 'tailWheel' }],
        [32, 'dul', { type: 'start', wheel: 'tailWheel' }],
        [34, 'dul', { type: 'move', path: [CELLS.pass], gait: 'walk' }],
        [35, 'dul', { type: 'move', path: [{ exit: 'trap' }], gait: 'walk' }],
      ]),
    );

  it('moved=false: 원인 줄 "멈춰 있음", 고칠 곳 30박 둘째 정지 → 32박 재가동, 고칠 것은 정지·재가동 빼기/위상, [30박 보기] = 둘째', () => {
    const p = stuckPlan();
    const full = simulate(MAIN, p);
    const f = full.outcome.failures[0]!;
    expect(f.reason).toBe('POST_EXIT_CUE');
    expect(f.beat).toBe(44);
    const cc = full.reports[43]!.cueChecks.find((c) => c.kind === 'hold' && !c.ok)!;
    expect(cc.moved).toBe(false);
    const lines = diagnoseFailure(MAIN, f, { reports: full.reports, struct: simulate(MAIN, p, { judge: false }), plan: p, issues: planIssues(MAIN, p) });
    const causes = lines.filter((l) => l.kind === 'cause');
    expect(causes[0]!.text).toContain('44박(꼬리 빈 박)에 꼬리 장치가 움직임 없이 직전 자세와 다른 자세로 멈춰 있음 — 필수 박 동작이 빠짐');
    expect(causes[0]!.text).not.toContain('엉뚱한 박');
    expect(causes[1]).toMatchObject({ text: '30박 둘째: 꼬리 바퀴 정지', beat: 30, actorId: 'dul' });
    expect(causes[2]).toMatchObject({ text: '32박 둘째: 꼬리 바퀴 재가동', beat: 32, actorId: 'dul' });
    const fx = lines.find((l) => l.kind === 'fix')!;
    expect(fx.text).toContain('30박 정지·32박 재가동을 빼거나 바퀴 위상을 다시 맞추기');
    expect(fx).toMatchObject({ beat: 30, actorId: 'dul' });
    // 판정 막대·타임라인·미니 타임라인이 쓰는 짧은 까닭
    expect(errorCauses(MAIN, full.reports[43]!)).toContain('꼬리 제자리 0.22: 멈춘 채 틀린 자세');
    expect(holdWhy(cc)).toBe('멈춘 채 틀린 자세');
  });

  it('moved=false 가 섞인 의심 실패(SUSPICION) 원인 줄: "꼬리 제자리 실패 N박(멈춘 채 틀린 자세)", 고칠 것은 정지 박', () => {
    const p = stuckPlan();
    const full = simulate(MAIN, p);
    const f = full.outcome.failures.find((x) => x.reason === 'SUSPICION')!;
    const lines = diagnoseFailure(MAIN, f, { reports: full.reports, struct: simulate(MAIN, p, { judge: false }), plan: p, issues: planIssues(MAIN, p) });
    const err = lines.find((l) => l.kind === 'cause' && /오차 \+4/.test(l.text))!;
    expect(err.text).toMatch(/꼬리 제자리 실패 \d+박\(멈춘 채 틀린 자세\)/);
    expect(err.text).not.toContain('빈 박에 움직임');
    const fx = lines.find((l) => l.kind === 'fix' && /정지/.test(l.text))!;
    expect(fx).toMatchObject({ beat: 30, actorId: 'dul' });
  });

  it('moved=true(main-double-yawn 46박): 예전 문구 유지 — "엉뚱한 박에 움직임" + 3박 막내 바퀴 주기', () => {
    const p = solPlan('main-double-yawn');
    const full = simulate(MAIN, p);
    const f = full.outcome.failures.find((x) => x.reason === 'POST_EXIT_CUE')!;
    const cc = full.reports[f.beat - 1]!.cueChecks.find((c) => c.kind === 'hold' && !c.ok)!;
    expect(cc.moved).toBe(true);
    const lines = diagnoseFailure(MAIN, f, { reports: full.reports, struct: simulate(MAIN, p, { judge: false }), plan: p, issues: planIssues(MAIN, p) });
    expect(lines[0]!.text).toContain('엉뚱한 박에 움직임');
    expect(lines[0]!.text).not.toContain('멈춰 있음');
    expect(lines.some((l) => l.kind === 'cause' && l.beat === 3 && l.actorId === 'maknae' && /턱 바퀴 주기 2·위상 0/.test(l.text))).toBe(true);
    expect(errorCauses(MAIN, full.reports[f.beat - 1]!).some((w) => w.endsWith(': 빈 박에 움직임'))).toBe(true);
  });

  it('stuckDevicePointers: 정지가 없으면 마지막 조정(과 그 뒤) — main-A 에 40박 꼬리 바퀴 주기 조정만 넣은 경우', () => {
    const items = editItems(MAIN_A_ITEMS, [], []);
    const p = planOf('main', items);
    const struct = simulate(MAIN, p, { judge: false });
    const ptr = stuckDevicePointers(MAIN, 'tail', { struct, plan: p }, 44);
    // A 의 꼬리 바퀴 예약 중 가장 최근 조정/가동(정지 없음) — 박·배우가 붙고 글에 바퀴 이름이 있다
    expect(ptr.length).toBeGreaterThan(0);
    expect(ptr.every((x) => x.beat < 44 && /꼬리 바퀴/.test(x.text))).toBe(true);
    expect(ptr[0]!.kind === 'tune' || ptr[0]!.kind === 'start').toBe(true);
  });
});

describe('5단계 O-8·L-11: 미리보기 문장은 경고(◉ 노출·△ 오차)를 맨 앞에', () => {
  it('합성 보고서: ◉ → △ → 윤곽 → 노출 최대 순서', () => {
    const t = previewInfo(getLevel('rehearsal2'), {
      minIoU: 0.99,
      maxExposure: 0.37,
      exposureAdded: 10,
      errorAdded: 4,
      exposedActors: ['maknae'],
      cueChecks: [],
    });
    expect(t.startsWith('◉ +10 노출 예상(막내)')).toBe(true);
    expect(t.indexOf('◉')).toBeLessThan(t.indexOf('△ +4 오차 예상'));
    expect(t.indexOf('△ +4 오차 예상')).toBeLessThan(t.indexOf('윤곽 IoU 최소 0.99'));
    expect(t.indexOf('윤곽')).toBeLessThan(t.indexOf('노출 최대 37%'));
    expect(previewInfo(getLevel('rehearsal2'), { minIoU: 0.99, maxExposure: 0.01, exposureAdded: 0, errorAdded: 0, exposedActors: [], cueChecks: [] })).toBe(
      '윤곽 IoU 최소 0.99 · 노출 최대 1%',
    );
  });

  it('리허설 2 4박 통로 진입(엔진 미리보기): "◉ +10 노출 예상(막내) · 윤곽 IoU 최소 … · 노출 최대 37%" — e2e 정규식(노출 최대 N% · ◉ +10 노출 예상(막내))도 그대로 맞음', () => {
    const lv = getLevel('rehearsal2');
    const s = new Session(lv, { levelId: 'rehearsal2', entries: [] });
    const pv = s.preview('maknae', { type: 'move', path: [{ r: 1, c: 2 }], gait: 'walk' }, 4)!;
    const t = previewInfo(lv, pv.report);
    expect(t).toMatch(/^◉ \+10 노출 예상\(막내\) · 윤곽 IoU 최소 [0-9.]+ · 노출 최대 37%$/);
    expect(previewParts(lv, pv.report).warn).toBe('◉ +10 노출 예상(막내)');
    expect(t.match(/노출 최대 (\d+)%/)?.[1]).toBe('37');
  });
});

describe('5단계 키보드: 타임라인 로빙 이동·창 Tab 가두기·다음 단계 초점 (순수 함수)', () => {
  it('gridMove: 화살표·Home/End·PageUp/Down, 가장자리에서 멈춤, 다른 키는 null', () => {
    expect(gridMove('ArrowRight', 0, 1, 4, 110)).toEqual({ row: 0, beat: 2 });
    expect(gridMove('ArrowLeft', 0, 1, 4, 110)).toEqual({ row: 0, beat: 1 });
    expect(gridMove('ArrowDown', 3, 5, 4, 110)).toEqual({ row: 3, beat: 5 });
    expect(gridMove('ArrowUp', 1, 5, 4, 110)).toEqual({ row: 0, beat: 5 });
    expect(gridMove('End', 2, 5, 4, 110)).toEqual({ row: 2, beat: 110 });
    expect(gridMove('Home', 2, 50, 4, 110)).toEqual({ row: 2, beat: 1 });
    expect(gridMove('PageDown', 1, 105, 4, 110)).toEqual({ row: 1, beat: 110 });
    expect(gridMove('PageUp', 1, 5, 4, 110)).toEqual({ row: 1, beat: 1 });
    expect(gridMove('Enter', 1, 5, 4, 110)).toBeNull();
    expect(gridMove('Tab', 1, 5, 4, 110)).toBeNull();
  });

  it('trapTarget: 끝에서 처음으로, 처음에서 끝으로(Shift), 창 밖이면 처음/끝, 가운데는 기본 이동', () => {
    expect(trapTarget(3, 2, false)).toBe(0);
    expect(trapTarget(3, 0, true)).toBe(2);
    expect(trapTarget(3, -1, false)).toBe(0);
    expect(trapTarget(3, -1, true)).toBe(2);
    expect(trapTarget(3, 1, false)).toBeNull();
    expect(trapTarget(3, 1, true)).toBeNull();
    expect(trapTarget(1, 0, false)).toBe(0);
    expect(trapTarget(0, -1, false)).toBe(-1);
  });

  it('intentSelectors: 배우 → 분류, 분류(설치) → 도구, 도구·걸음 → 후보, 예약 → 다음 박 분류', () => {
    expect(intentSelectors('cats', false, null)[0]).toContain('.btn.cat.on');
    expect(intentSelectors('afterCat', false, 'install')[0]).toContain('.chip.tool');
    expect(intentSelectors('afterCat', false, 'move')[0]).toContain('.cand');
    expect(intentSelectors('afterCat', true, 'install')[0]).toContain('.cand');
    expect(intentSelectors('afterSub', true, 'install')[0]).toContain('.cand');
    expect(intentSelectors('afterCand', false, null)[0]).toContain('.btn.cat.on');
  });
});

describe('5단계 보완: 초점을 가진 조작 버튼이 막히거나 사라질 때 옮겨 갈 곳(B1~B3)', () => {
  const T = MAIN.totalBeats;
  const st = (cursor: number, playing = false, loading = false) => controlDisabled({ cursor, total: T, playing, loading });

  it('controlDisabled = renderControls 규칙: 재생 중 한 박, 0박 되감기, 끝 박 한 박·재생, 불러오는 중 셋 다', () => {
    expect(st(0)).toEqual({ rewind: true, step: false, play: false });
    expect(st(5, true)).toEqual({ rewind: false, step: true, play: false });
    expect(st(T)).toEqual({ rewind: false, step: true, play: true });
    expect(st(T, true)).toEqual({ rewind: false, step: true, play: false });
    expect(st(5, false, true)).toEqual({ rewind: true, step: true, play: true });
  });

  it('B1 한 박에 초점 + P: 재생 중 한 박이 막히면 재생/정지 버튼으로(0박에서 재생 시작해도 같음)', () => {
    expect(controlFallback(st(0, true))).toBe('btn-play');
    expect(controlFallback(st(40, true))).toBe('btn-play');
    expect(rescueOrder('controls')).toEqual(['group', 'controls']);
  });

  it('B2 되감기로 0박: 되감기가 막히면 한 박으로', () => {
    expect(controlFallback(st(0))).toBe('btn-step');
  });

  it('B3 실패 다시 보기 → 직전 박: 세부 자세 막대가 닫혀 "실패 원인" 버튼이 사라지면 같은 testid → 같은 칸 → 조작 버튼(한 박)', () => {
    const s = new Session(MAIN, { levelId: 'main', entries: [] });
    let fail: number | null = null;
    while (fail === null && s.cursor < s.total) {
      const r = s.step();
      if (r && r.failures.length) fail = r.beat;
    }
    expect(fail).toBe(20); // 빈 계획: 20박 막내 막차 놓침(접근성 보고 재현 조건)
    s.rewind();
    expect(s.cursor).toBe(19);
    expect(rescueOrder('inspect')).toEqual(['same', 'zone', 'controls']);
    expect(controlFallback(controlDisabled({ cursor: s.cursor, total: s.total, playing: false, loading: false }))).toBe('btn-step');
  });

  it('끝 박(결과 창 뒤): 한 박·재생이 막히면 되감기, 불러오는 중이면 메뉴(늘 쓸 수 있음)', () => {
    expect(controlFallback(st(T))).toBe('btn-rewind');
    expect(controlFallback(st(5, false, true))).toBe('btn-menu');
  });

  it('행동 바·초상·그 밖은 예전처럼 초상으로 — 조작 버튼으로 끌어가지 않는다', () => {
    expect(rescueOrder('action')).toEqual(['same', 'zone', 'portrait']);
    expect(rescueOrder('portraits')).toEqual(['same', 'zone', 'portrait']);
    expect(rescueOrder('other')).toEqual(['same', 'portrait']);
    for (const z of ['action', 'portraits', 'other'] as const) expect(rescueOrder(z)).not.toContain('controls');
  });
});
