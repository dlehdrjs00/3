/**
 * 중요한 상태 변화 알림(aria-live) 문장 — 실제 엔진 뷰로 승인·기각·관문·되감기·연결 끊김. [담당: ux-tutorial]
 */
import { describe, expect, it } from 'vitest';
import {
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
import { connAnnouncement, presenceAnnouncement, viewAnnouncement } from '../src/ui/announce.ts';

class Room {
  state: GameState;
  version = 1;
  constructor(practice = false) {
    this.state = createInitialState({ seed: 8, practice });
  }
  meta(role: Role, presence: ViewMeta['presence'] = {}): ViewMeta {
    return { roomId: 'r', roomCode: 'ABCDE', version: this.version, seatId: role, presence };
  }
  past(): PastView {
    return projectView(this.state, 'past', this.meta('past')) as PastView;
  }
  future(): FutureView {
    return projectView(this.state, 'future', this.meta('future')) as FutureView;
  }
  act(role: Role, type: string, payload: Record<string, unknown> = {}) {
    const r = applyCommand(this.state, role, { type, payload } as GameCommand);
    if (!r.ok) throw new Error(`${type}: ${r.code} ${r.message}`);
    this.state = r.state;
    this.version++;
  }
  id(key: string): string {
    return this.future().evidence.find((e) => e.key === key)!.id;
  }
}

function toTrial(r: Room, keys = ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads']) {
  r.act('past', 'makeTrace', { actionId: 'rubWickInner' });
  r.act('past', 'move', { to: 'tunnel' });
  r.act('past', 'move', { to: 'crossroads' });
  r.act('past', 'placeOnStand');
  for (const partId of ['latch', 'inner', 'site']) r.act('future', 'investigate', { artifactId: 'cage', partId });
  r.act('future', 'draftPaper', {
    artifactId: 'cage',
    rawText: '광부들은 이 새장에 어둠을 잡아두었다',
    title: '',
    meaning: null,
    citedEvidenceIds: keys.map((k) => r.id(k)),
  });
  return r.state.chapter.papers[r.state.chapter.papers.length - 1]!.id;
}

describe('알림 문장', () => {
  it('미래: 심사 승인 / 기각(제의용 도구, 재검토 대기)', () => {
    const r = new Room();
    const pid = toTrial(r);
    const f0 = r.future();
    r.act('future', 'reviewPaper', { paperId: pid });
    expect(viewAnnouncement(f0, r.future())).toMatch(/^심사 승인 · 정설/);

    const r2 = new Room();
    const bad = toTrial(r2, ['ctx.mine.crossroads']);
    const g0 = r2.future();
    r2.act('future', 'reviewPaper', { paperId: bad });
    const msg = viewAnnouncement(g0, r2.future())!;
    expect(msg).toContain('심사 기각 — 제의용 도구, 재검토 대기');
    expect(msg).toContain('부족한 근거');
  });

  it('과거: 기각 신호, 승인(기능 부여·시험 시작), 되감기, 표식 드러남, 관문 통과', () => {
    const r = new Room();
    const bad = toTrial(r, ['ctx.mine.crossroads']);
    let p0 = r.past();
    r.act('future', 'reviewPaper', { paperId: bad });
    expect(viewAnnouncement(p0, r.past())).toContain('기각되었다 — 제의용 도구, 재검토 대기');

    r.act('future', 'draftPaper', {
      paperId: bad,
      artifactId: 'cage',
      rawText: '광부들은 이 새장에 어둠을 잡아두었다',
      title: '',
      meaning: null,
      citedEvidenceIds: [r.id('cage.form.latched_hollow'), r.id('soot@inner')],
    });
    r.act('future', 'reviewPaper', { paperId: bad });
    p0 = r.past();
    r.act('future', 'submitPaper', { paperId: bad });
    expect(viewAnnouncement(p0, r.past())).toMatch(/학설 승인 — 기능 ◐ 어둠 담기이\(가\) 부여되었다/);

    p0 = r.past();
    r.act('past', 'useFunction', { op: 'capture', target: 'tunnel' });
    r.act('past', 'resetTrial');
    expect(viewAnnouncement(p0, r.past())).toContain('시험 되감기');

    p0 = r.past();
    r.act('past', 'useFunction', { op: 'capture', target: 'crossroads' });
    expect(viewAnnouncement(p0, r.past())).toMatch(/드러남: (세모|동그라미|네모)/);

    const mark = r.past().revealed[0]!.symbol;
    const plat = r.past().map.nodes.find((n) => n.features.some((f) => f.symbol === mark && f.tag.startsWith('platform:')))!.id;
    r.act('past', 'move', { to: plat });
    p0 = r.past();
    r.act('past', 'pressGate', {});
    expect(viewAnnouncement(p0, r.past())).toMatch(/^관문 통과 — 1장 · 갱도 지층이 고착되었다/);

    // 다음 장 시작
    p0 = r.past();
    r.act('past', 'advance');
    expect(viewAnnouncement(p0, r.past())).toMatch(/^2장 · 종루 시작/);
  });

  it('미래: 제출 → 기능 부여, 가설 수정 요청 → 되돌아감, 새 흔적 → 낡은 심사서', () => {
    const r = new Room();
    const pid = toTrial(r);
    r.act('future', 'reviewPaper', { paperId: pid });
    let f0 = r.future();
    r.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    expect(viewAnnouncement(f0, r.future())).toContain('심사서가 낡았다');

    r.act('future', 'reviewPaper', { paperId: pid });
    f0 = r.future();
    r.act('future', 'submitPaper', { paperId: pid });
    expect(viewAnnouncement(f0, r.future())).toContain('제출 완료 — 과거에게 ◐ 어둠 담기 기능이 부여되었다');

    f0 = r.future();
    r.act('future', 'requestRevision');
    expect(viewAnnouncement(f0, r.future())).toContain('가설 수정 요청');
  });

  it('버전이 같거나 방·좌석이 다르면 알리지 않는다', () => {
    const r = new Room();
    expect(viewAnnouncement(r.past(), r.past())).toBeNull();
    expect(viewAnnouncement(undefined, r.past())).toBeNull();
    expect(viewAnnouncement(r.past(), r.future())).toBeNull();
  });

  it('연결: 끊김은 즉시(assertive), 복구는 차분히(polite)', () => {
    expect(connAnnouncement('open', 'reconnecting')).toMatchObject({ urgent: true });
    expect(connAnnouncement('open', 'reconnecting')!.text).toContain('연결이 끊겼다');
    expect(connAnnouncement('reconnecting', 'closed')).toMatchObject({ urgent: true });
    expect(connAnnouncement('reconnecting', 'open')).toMatchObject({ urgent: false, text: expect.stringContaining('다시 연결') });
    expect(connAnnouncement('connecting', 'open')).toBeNull();
    expect(connAnnouncement('open', 'open')).toBeNull();
  });

  it('상대 좌석 접속(본편만): 들어옴·끊김·복귀', () => {
    const r = new Room();
    const v = (presence: ViewMeta['presence']) => projectView(r.state, 'past', r.meta('past', presence)) as PastView;
    const none = v({ past: { claimed: true, connected: true } });
    const joined = v({ past: { claimed: true, connected: true }, future: { claimed: true, connected: true } });
    const lost = v({ past: { claimed: true, connected: true }, future: { claimed: true, connected: false } });
    expect(presenceAnnouncement(none, joined)).toBe('미래 좌석에 상대가 들어왔다.');
    expect(presenceAnnouncement(joined, lost)).toBe('미래 좌석 연결이 끊겼다.');
    expect(presenceAnnouncement(lost, joined)).toBe('미래 좌석이 다시 연결되었다.');
    const rp = new Room(true);
    const pv = (presence: ViewMeta['presence']) => projectView(rp.state, 'past', rp.meta('past', presence)) as PastView;
    expect(presenceAnnouncement(pv({}), pv({ future: { claimed: true, connected: true } }))).toBeNull();
  });
});
