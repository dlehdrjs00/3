/**
 * UX 2단계 단위 테스트(화면 없이): 무대 뒤 도식 배치·라벨 충돌 회피·탭 스냅, 할 일 점검표, 실패 원인 추적.
 */
import { describe, expect, it } from 'vitest';
import { simulate, planIssues } from '../core';
import type { Plan, SimState } from '../core/types';
import { getLevel, SOLUTIONS } from '../levels';
import { BackstageLayout, backstageLabels, describeCell, hitTest, snapCandidate } from './backstage';
import { cueLabel, diagnoseFailure, handoverBeatFor, stillBoundText, worstCueSubpose } from './diagnose';
import { miniHit, miniWindow } from './miniTimeline';
import { planGoals } from './goals';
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
