/**
 * 1인 연습(공개 튜토리얼) 단계 판정 — 실제 엔진으로 연습 방을 진행하며 각 단계에서 deriveTutorial 을 확인한다.
 * [담당: ux-tutorial]
 *
 * 입력은 연습에서 서버가 두 좌석에 보내는 것과 같은 투영 뷰(projectView)뿐이다.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  CHAPTERS,
  applyCommand,
  createInitialState,
  projectView,
  type FutureView,
  type GameCommand,
  type GameState,
  type PastView,
  type Role,
  type ViewMeta,
} from '@cage/game';
import { STANDARD_SENTENCES, deriveTutorial, type StepId, type TutorialState } from '../src/tutorial/steps.ts';
import { GUIDE_FULL_QUERY, GUIDE_ROOMY_QUERY, guideMode } from '../src/tutorial/guideLayout.ts';

class Practice {
  state: GameState;
  version = 1;
  constructor(seed: number) {
    this.state = createInitialState({ seed, practice: true });
  }
  meta(role: Role): ViewMeta {
    return { roomId: 'room-tut', roomCode: 'TUTOR', version: this.version, seatId: role, presence: {} };
  }
  past(): PastView {
    return projectView(this.state, 'past', this.meta('past')) as PastView;
  }
  future(): FutureView {
    return projectView(this.state, 'future', this.meta('future')) as FutureView;
  }
  tut(): TutorialState {
    return deriveTutorial({ past: this.past(), future: this.future() });
  }
  act(role: Role, type: string, payload: Record<string, unknown> = {}) {
    const r = applyCommand(this.state, role, { type, payload } as GameCommand);
    if (!r.ok) throw new Error(`${role}.${type}(${JSON.stringify(payload)}) 실패: ${r.code} ${r.message}`);
    this.state = r.state;
    this.version++;
  }
  walkTo(to: string) {
    const def = CHAPTERS[this.state.chapter.id];
    const from = this.state.chapter.world.position;
    if (from === to) return;
    const prev = new Map<string, string>();
    const q = [from];
    const seen = new Set([from]);
    while (q.length) {
      const cur = q.shift()!;
      for (const nb of def.nodes.find((n) => n.id === cur)?.neighbors ?? []) {
        if (seen.has(nb)) continue;
        seen.add(nb);
        prev.set(nb, cur);
        q.push(nb);
      }
    }
    const path: string[] = [];
    for (let c: string | undefined = to; c && c !== from; c = prev.get(c)) path.unshift(c);
    for (const id of path) this.act('past', 'move', { to: id });
  }
  investigate(...parts: string[]) {
    for (const partId of parts) this.act('future', 'investigate', { artifactId: 'cage', partId });
  }
  /** 미래가 보는 증거 중 key 로 ID 찾기(미래 뷰만 쓴다) */
  ids(...keys: string[]): string[] {
    const ev = this.future().evidence;
    return keys.map((k) => {
      const e = ev.find((x) => x.key === k && x.present);
      if (!e) throw new Error(`미래가 조사한 증거에 ${k} 없음`);
      return e.id;
    });
  }
  draft(rawText: string, keys: string[]): string {
    this.act('future', 'draftPaper', { artifactId: 'cage', rawText, title: '', meaning: null, citedEvidenceIds: this.ids(...keys) });
    return this.state.chapter.papers[this.state.chapter.papers.length - 1]!.id;
  }
  platformOfMark(): string {
    const pv = this.past();
    const rev = pv.revealed.find((r) => r.kind === 'mark');
    if (!rev) throw new Error('표식이 아직 없다');
    return pv.map.nodes.find((n) => n.features.some((f) => f.tag.startsWith('platform:') && f.symbol === rev.symbol))!.id;
  }
}

function nowId(t: TutorialState): StepId | 'complete' {
  return t.now?.id ?? 'complete';
}
function statusOf(t: TutorialState, id: StepId) {
  return t.steps.find((s) => s.id === id)!.status;
}
const tipText = (t: TutorialState) => (t.now?.tips ?? []).map((x) => `${x.tone}:${x.text}`).join('\n');

const ORDER: StepId[] = ['trace', 'stand', 'investigate', 'write', 'review', 'submit', 'use', 'platform', 'gate', 'catalog'];

describe('연습 안내 — 단계 판정 (실제 엔진, 1장 갱도)', () => {
  it('체크리스트는 명세 순서 10단계이고, 처음엔 과거의 흔적 남기기가 지금 단계', () => {
    const p = new Practice(11);
    const t = p.tut();
    expect(t.steps.map((s) => s.id)).toEqual(ORDER);
    expect(t.steps.map((s) => s.title)).toEqual([
      '흔적 남기기',
      '받침대에 올려 두기',
      '유물 조사',
      '문장 쓰기·증거 인용',
      '심사 받기',
      '제출 — 기능 부여',
      '기능 사용',
      '표식 발판으로',
      '관문 통과',
      '도록',
    ]);
    expect(nowId(t)).toBe('trace');
    expect(t.now!.seat).toBe('past');
    expect(t.now!.todo).toContain('등잔 심지를 새장 안쪽에 문지르기');
    expect(t.now!.why.length).toBeGreaterThan(10);
    expect(t.doneCount).toBe(0);
    expect(t.steps.filter((s) => s.status === 'now')).toHaveLength(1);
    // 좌석: 과거 5단계, 미래 4단계, 도록은 어느 쪽이든
    expect(t.steps.map((s) => s.seat)).toEqual(['past', 'past', 'future', 'future', 'future', 'future', 'past', 'past', 'past', null]);
  });

  it('경로 A(어둠 담기): 흔적→받침대→조사→문장·인용→심사→제출→기능→발판→관문→도록, 낭비·되감기 안내 포함', () => {
    const p = new Practice(7);

    // 바깥 흔적만 → 아직 흔적 단계 + 대조 경고
    p.act('past', 'makeTrace', { actionId: 'rubWickOuter' });
    let t = p.tut();
    expect(nowId(t)).toBe('trace');
    expect(tipText(t)).toMatch(/warn:.*바깥 흔적은 안쪽 잔여물 근거가 될 수 없다/);

    p.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    t = p.tut();
    expect(nowId(t)).toBe('stand');
    expect(statusOf(t, 'trace')).toBe('done');
    expect(t.now!.todo).toContain('받침대');
    expect(tipText(t)).toContain('정설 맥락');

    p.walkTo('crossroads');
    p.act('past', 'placeOnStand');
    t = p.tut();
    expect(nowId(t)).toBe('investigate');
    expect(t.now!.seat).toBe('future');
    expect(t.now!.todo).toMatch(/‘빗장’·‘안쪽 바닥’·‘출토 맥락’/);
    expect(tipText(t)).toContain('형태 ○');

    p.investigate('latch');
    t = p.tut();
    expect(nowId(t)).toBe('investigate');
    expect(tipText(t)).toContain('형태 ✓');
    expect(tipText(t)).toContain('흔적 ○');

    p.investigate('inner', 'outer', 'site');
    t = p.tut();
    expect(nowId(t)).toBe('write');
    expect(tipText(t)).toContain(STANDARD_SENTENCES[0]!.text);
    expect(tipText(t)).toContain(STANDARD_SENTENCES[1]!.text);

    const pid = p.draft(STANDARD_SENTENCES[0]!.text, ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads']);
    t = p.tut();
    expect(nowId(t)).toBe('review');
    expect(statusOf(t, 'write')).toBe('done');

    p.act('future', 'reviewPaper', { paperId: pid });
    t = p.tut();
    expect(nowId(t)).toBe('submit');
    expect(tipText(t)).toContain('정설');

    p.act('future', 'submitPaper', { paperId: pid });
    t = p.tut();
    expect(nowId(t)).toBe('use');
    expect(t.now!.seat).toBe('past');
    expect(t.now!.todo).toContain('어두운 갈림길');
    expect(t.now!.why).toContain('◐ 어둠 담기');
    expect(t.steps.slice(0, 6).every((s) => s.status === 'done')).toBe(true);

    // 엉뚱한 곳: 표식 없는 통로의 어둠을 담는다 → 새장이 찼다 → 되감기 안내
    p.act('past', 'useFunction', { op: 'capture', target: 'tunnel' });
    t = p.tut();
    expect(nowId(t)).toBe('use');
    expect(tipText(t)).toMatch(/warn:새장이 이미 찼다.*시험 되감기/);

    p.act('past', 'resetTrial');
    t = p.tut();
    expect(nowId(t)).toBe('use');
    expect(tipText(t)).not.toContain('새장이 이미 찼다');

    p.act('past', 'useFunction', { op: 'capture', target: 'crossroads' });
    t = p.tut();
    expect(nowId(t)).toBe('platform');
    const rev = p.past().revealed.find((r) => r.kind === 'mark')!;
    expect(t.now!.todo).toContain(rev.symbol);
    const plat = p.platformOfMark();
    const platName = CHAPTERS.mine.nodes.find((n) => n.id === plat)!.name;
    expect(t.now!.todo).toContain(platName);

    p.act('past', 'move', { to: plat });
    t = p.tut();
    expect(nowId(t)).toBe('gate');
    expect(t.now!.todo).toContain('관문 통과');

    p.act('past', 'pressGate', {});
    t = p.tut();
    expect(p.state.phase).toBe('ended');
    expect(t.complete).toBe(true);
    expect(t.now).toBeNull();
    expect(t.doneCount).toBe(10);
    expect(t.steps.every((s) => s.status === 'done')).toBe(true);
  });

  it('경로 B(불의 혼 나르기): 화로 불씨 → 갈림길 빛새, 불씨를 다 쓰면 되감기 안내', () => {
    const p = new Practice(23);
    p.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    p.walkTo('furnace');
    p.act('past', 'placeOnStand');
    p.investigate('latch', 'inner', 'site');
    const pid = p.draft(STANDARD_SENTENCES[1]!.text, ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.furnace']);
    p.act('future', 'reviewPaper', { paperId: pid });
    p.act('future', 'submitPaper', { paperId: pid });
    let t = p.tut();
    expect(nowId(t)).toBe('use');
    expect(t.now!.todo).toContain('화로에서 불씨 담기');
    expect(t.now!.todo).toContain('빛새 놓아주기');

    p.act('past', 'useFunction', { op: 'takeEmber' });
    t = p.tut();
    expect(t.now!.todo).toMatch(/빛새\(불씨\)가 있다.*어두운 갈림길/);

    // 낭비 두 번 → 불씨 바닥
    p.act('past', 'useFunction', { op: 'releaseBird' });
    p.act('past', 'useFunction', { op: 'takeEmber' });
    p.walkTo('entrance');
    p.act('past', 'useFunction', { op: 'releaseBird' });
    t = p.tut();
    expect(nowId(t)).toBe('use');
    expect(tipText(t)).toMatch(/warn:화로의 불씨를 다 썼다.*시험 되감기/);

    p.act('past', 'resetTrial');
    t = p.tut();
    expect(tipText(t)).not.toContain('불씨를 다 썼다');

    p.act('past', 'useFunction', { op: 'takeEmber' });
    p.walkTo('crossroads');
    p.act('past', 'useFunction', { op: 'releaseBird' });
    expect(nowId(p.tut())).toBe('platform');
    p.act('past', 'move', { to: p.platformOfMark() });
    expect(nowId(p.tut())).toBe('gate');
    p.act('past', 'pressGate', {});
    expect(p.tut().complete).toBe(true);
  });

  it('바깥 흔적만으로 심사 → 기각 안내, 과거가 안쪽 흔적을 더하면 다시 조사(먼지) 안내, 승인 뒤 새 흔적이면 낡은 심사서 안내', () => {
    const p = new Practice(5);
    p.act('past', 'makeTrace', { actionId: 'rubWickOuter' });
    p.walkTo('crossroads');
    p.act('past', 'placeOnStand');
    p.investigate('latch', 'outer', 'site');
    // 흔적 단계는 안쪽 흔적이 없어서 아직 '지금' — 과거 좌석에서 할 일
    let t = p.tut();
    expect(nowId(t)).toBe('trace');
    expect(statusOf(t, 'stand')).toBe('done');

    const bad = p.draft(STANDARD_SENTENCES[0]!.text, ['cage.form.latched_hollow', 'soot@outer', 'ctx.mine.crossroads']);
    p.act('future', 'reviewPaper', { paperId: bad });
    expect(p.state.chapter.papers[0]!.review!.verdict).toBe('rejected');

    // 과거가 안쪽에 문지름 → 미래 쪽 부위 먼지(⟳) → 조사 단계 + 다시 조사 안내
    p.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    t = p.tut();
    expect(nowId(t)).toBe('investigate');
    expect(tipText(t)).toContain('먼지가 흐트러진');

    p.investigate('inner');
    t = p.tut();
    // 저장된 논문은 뜻·인용이 있으므로 '문장·인용'은 끝, 심사가 지금 — 기각 + 낡음 안내
    expect(nowId(t)).toBe('review');
    expect(tipText(t)).toMatch(/warn:/);

    const good = p.draft(STANDARD_SENTENCES[0]!.text, ['cage.form.latched_hollow', 'soot@inner']);
    p.act('future', 'reviewPaper', { paperId: good });
    expect(nowId(p.tut())).toBe('submit');
    // 정설 맥락을 빼면 정설 안내도 없다(형태+흔적만으로도 승인)
    expect(p.state.chapter.papers.find((x) => x.id === good)!.review!.verdict).toBe('approved');

    // 승인 뒤 과거가 흔적을 더하면 심사서가 낡는다 → 심사 단계로 돌아가 '낡았다' 안내
    p.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    t = p.tut();
    expect(nowId(t)).toBe('review');
    expect(tipText(t)).toContain('낡았다');
  });

  it('기각된 최신 심사서 → 제의용 도구·재검토 대기 안내(수정 기회 소모 없음)', () => {
    const p = new Practice(9);
    p.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    p.walkTo('crossroads');
    p.act('past', 'placeOnStand');
    p.investigate('latch', 'inner', 'site');
    // 맥락만 인용(형태·흔적 없음) → 기각
    const pid = p.draft(STANDARD_SENTENCES[0]!.text, ['ctx.mine.crossroads']);
    p.act('future', 'reviewPaper', { paperId: pid });
    const t = p.tut();
    expect(nowId(t)).toBe('review');
    expect(tipText(t)).toContain('제의용 도구, 재검토 대기');
    expect(tipText(t)).toContain('수정 기회는 줄지 않는다');
  });

  it('뜻 미확정 논문(해석 후보 둘) 저장 → 문장 단계에 머물며 뜻 확정 안내', () => {
    const p = new Practice(3);
    p.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    p.walkTo('crossroads');
    p.act('past', 'placeOnStand');
    p.investigate('latch', 'inner', 'site');
    p.draft('광부들은 새장에 어둠과 불씨를 담아 다녔다', ['cage.form.latched_hollow', 'soot@inner']);
    const paper = p.state.chapter.papers[0]!;
    expect(paper.meaning).toBeNull();
    expect(paper.parse.candidates.length).toBeGreaterThanOrEqual(2);
    const t = p.tut();
    expect(nowId(t)).toBe('write');
    expect(tipText(t)).toMatch(/warn:.*뜻이 미확정/);
  });

  it('뷰가 하나뿐이거나 없어도(연결 중) 던지지 않고 첫 단계부터 안내', () => {
    const p = new Practice(1);
    expect(nowId(deriveTutorial({}))).toBe('trace');
    expect(nowId(deriveTutorial({ past: p.past() }))).toBe('trace');
    expect(nowId(deriveTutorial({ future: p.future() }))).toBe('trace');
  });

  it('두 소켓의 뷰가 한 명령만큼 어긋나도(제출 직후 과거 뷰가 아직 낡음) 더 최신 뷰의 단계를 따른다', () => {
    const p = new Practice(12);
    p.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    p.walkTo('crossroads');
    p.act('past', 'placeOnStand');
    p.investigate('latch', 'inner', 'site');
    const pid = p.draft(STANDARD_SENTENCES[0]!.text, ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads']);
    p.act('future', 'reviewPaper', { paperId: pid });
    const stalePast = p.past(); // 제출 전 과거 뷰(낮은 버전)
    p.act('future', 'submitPaper', { paperId: pid });
    const t = deriveTutorial({ past: stalePast, future: p.future() });
    expect(nowId(t)).toBe('use');
  });

  it('입력 뷰를 바꾸지 않는다(순수 함수)', () => {
    const p = new Practice(2);
    p.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    const past = p.past();
    const future = p.future();
    const a = JSON.stringify([past, future]);
    deriveTutorial({ past, future });
    expect(JSON.stringify([past, future])).toBe(a);
  });

  it('여러 시드에서 같은 대본이 같은 단계 열을 낸다(표식 값과 무관)', () => {
    const seqs = new Set<string>();
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const p = new Practice(seed);
      const seq: string[] = [nowId(p.tut())];
      p.act('past', 'makeTrace', { actionId: 'rubWickInner' });
      seq.push(nowId(p.tut()));
      p.walkTo('crossroads');
      p.act('past', 'placeOnStand');
      seq.push(nowId(p.tut()));
      p.investigate('latch', 'inner', 'site');
      seq.push(nowId(p.tut()));
      const pid = p.draft(STANDARD_SENTENCES[0]!.text, ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads']);
      seq.push(nowId(p.tut()));
      p.act('future', 'reviewPaper', { paperId: pid });
      seq.push(nowId(p.tut()));
      p.act('future', 'submitPaper', { paperId: pid });
      seq.push(nowId(p.tut()));
      p.act('past', 'useFunction', { op: 'capture', target: 'crossroads' });
      seq.push(nowId(p.tut()));
      p.act('past', 'move', { to: p.platformOfMark() });
      seq.push(nowId(p.tut()));
      p.act('past', 'pressGate', {});
      seq.push(nowId(p.tut()));
      seqs.add(seq.join('>'));
    }
    expect([...seqs]).toEqual(['trace>stand>investigate>write>review>submit>use>platform>gate>complete']);
  });
});

// ── 연습 안내 배치 (LAND-1) ──────────────────────────────────────
//  낮은 화면(휴대폰 가로 863×360 · iPad 가로 1080×810)에서 안내가 첫 화면을 다 차지해 첫 행동 버튼이
//  2.29·1.22화면 아래에 있었다. 넓고 높은 화면만 펼쳐 두고, 그 밖에는 머리 한 줄에 접기 단추를 둔다.
//  '지금 할 일'과 좌석 바꾸기 단추는 어느 배치에서도 접힌 목록 밖(늘 보임)에 있다.

describe('연습 안내 배치 (LAND-1)', () => {
  it('넓고 높은 화면(≥900×900)만 펼친다 — iPad 가로(1080×810)·노트북(1280×800)은 접는다', () => {
    expect(GUIDE_FULL_QUERY).toBe('(min-width: 900px) and (min-height: 900px)');
    expect(GUIDE_ROOMY_QUERY).toBe('(min-width: 641px)');
    expect(guideMode(true, true)).toBe('full');
    expect(guideMode(false, true)).toBe('bar');
    expect(guideMode(false, false)).toBe('stack');
  });
  it("'할 일'·좌석 바꾸기 단추는 접히는 목록(details) 밖에 있고, bar 배치는 접기 단추를 머리 안에 둔다", () => {
    const src = readFileSync(fileURLToPath(new URL('../src/tutorial/PracticeGuide.tsx', import.meta.url)), 'utf8');
    const listBlock = src.slice(src.indexOf('const list = ('), src.indexOf('const listInHead'));
    expect(listBlock).toMatch(/<details class="tut-list"/);
    expect(listBlock).not.toMatch(/tut-todo|tut-switch/);
    expect(src).toMatch(/class="tut-line tut-todo"/);
    expect(src).toMatch(/data-testid="tut-switch"/);
    expect(src).toMatch(/\{listInHead \? list : null\}[\s\S]*\{listInHead \? null : list\}/);
    expect(src).toMatch(/useKeepFocusAcross\(mode\)/);
  });
});
