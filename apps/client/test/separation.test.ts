/**
 * 정보 분리 — 2인 본편에서 클라이언트가 다른 좌석의 뷰를 참조하지 않는지. [담당: ux-tutorial]
 *  1) 선택자: activeView 는 활성 좌석 뷰만, practiceViews 는 연습에서만 두 뷰를 낸다.
 *  2) 소스 검사: 세션의 좌석별 뷰(views.past / views.future / views[…])를 읽는 곳은 선택자·세션 저장소·연습 안내뿐이고,
 *     연습 안내(tutorial/)는 App 만 가져다 쓰며 App 은 practiceViews 가 있을 때만 그린다.
 *  3) 알림 문장(announce)은 좌석이 다른 두 뷰를 섞어 비교하지 않는다.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createInitialState, projectView, type FutureView, type GameView, type PastView, type Role, type ViewMeta } from '@cage/game';
import { activeView, practiceViews, withLivePresence } from '../src/state/selectors.ts';
import type { SessionState } from '../src/state/session.ts';
import { viewAnnouncement, presenceAnnouncement } from '../src/ui/announce.ts';

const SRC = fileURLToPath(new URL('../src', import.meta.url));

function meta(role: Role, version = 1): ViewMeta {
  return { roomId: 'r1', roomCode: 'ABCDE', version, seatId: role, presence: {} };
}
function viewsOf(practice: boolean): { past: PastView; future: FutureView } {
  const s = createInitialState({ seed: 4, practice });
  return { past: projectView(s, 'past', meta('past')) as PastView, future: projectView(s, 'future', meta('future')) as FutureView };
}
type Sess = Pick<SessionState, 'mode' | 'activeSeat' | 'views'>;

describe('선택자 — 본편은 활성 좌석 뷰만', () => {
  it('본편(seat): 세션에 두 뷰가 있더라도 practiceViews 는 null, activeView 는 활성 좌석 뷰', () => {
    const v = viewsOf(false);
    // 본편 세션에는 원래 한 좌석만 있지만, 일부러 두 뷰를 넣어도 다른 좌석으로 새지 않아야 한다
    const s: Sess = { mode: 'seat', activeSeat: 'past', views: { past: v.past, future: v.future } };
    expect(practiceViews(s)).toBeNull();
    expect(activeView(s)).toBe(v.past);
    expect(activeView({ ...s, activeSeat: 'future' })).toBe(v.future);
  });

  it('본편 방 뷰(practice=false)는 연습 모드라고 해도 두 뷰를 함께 내주지 않는다', () => {
    const v = viewsOf(false);
    expect(practiceViews({ mode: 'practice', activeSeat: 'past', views: { past: v.past, future: v.future } })).toBeNull();
  });

  it('연습(practice): 두 좌석 뷰를 함께 낸다(공개 튜토리얼)', () => {
    const v = viewsOf(true);
    const pv = practiceViews({ mode: 'practice', activeSeat: 'future', views: { past: v.past, future: v.future } });
    expect(pv).not.toBeNull();
    expect(pv!.past).toBe(v.past);
    expect(pv!.future).toBe(v.future);
  });

  it('좌석이 어긋난 뷰(과거 자리에 미래 뷰)는 쓰지 않는다', () => {
    const v = viewsOf(false);
    const s = { mode: 'seat', activeSeat: 'past', views: { past: v.future as unknown as GameView } } as Sess;
    expect(activeView(s)).toBeUndefined();
  });

  it('최신 접속 현황(presence)은 활성 좌석 뷰의 공개 메타데이터만 덮고, 게임 내용은 그대로 둔다', () => {
    const v = viewsOf(false);
    const live = { past: { claimed: true, connected: true }, future: { claimed: true, connected: false } };
    const out = withLivePresence(v.past, live);
    expect(out.common.presence).toEqual(live);
    expect(out.role).toBe('past');
    const { common: _a, ...restOut } = out;
    const { common: _b, ...restIn } = v.past;
    expect(restOut).toEqual(restIn);
    // 비어 있으면(아직 못 받음) 원래 뷰 그대로, 같으면 같은 객체
    expect(withLivePresence(v.past, {})).toBe(v.past);
    expect(withLivePresence(out, live)).toBe(out);
  });

  it('로비: 활성 좌석이 없으면 아무 뷰도 없다', () => {
    expect(activeView({ mode: 'lobby', activeSeat: null, views: {} })).toBeUndefined();
    expect(practiceViews({ mode: 'lobby', activeSeat: null, views: {} })).toBeNull();
  });
});

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

describe('소스 검사 — 다른 좌석 뷰를 읽는 길은 연습 안내 하나', () => {
  const files = walk(SRC)
    .map((f) => relative(SRC, f).split('\\').join('/'))
    .filter((f) => !f.startsWith('dev/')); // 개발 하네스는 앱 번들에 들어가지 않는다
  const read = (f: string) => readFileSync(join(SRC, f), 'utf8');

  it('세션의 좌석별 뷰(views.past · views.future · views[…])는 선택자·세션·연습 안내에서만 읽는다', () => {
    const allowed = new Set(['state/selectors.ts', 'state/session.ts']);
    const offenders: string[] = [];
    for (const f of files) {
      if (allowed.has(f) || f.startsWith('tutorial/')) continue;
      const src = read(f);
      if (/\bviews\s*(\.\s*(past|future)\b|\[)/.test(src) || /\.views\b/.test(src)) offenders.push(f);
    }
    expect(offenders).toEqual([]);
  });

  it('연습 안내(tutorial/)는 App 만 가져다 쓰고, App 은 practiceViews 결과가 있을 때만 그린다', () => {
    const importers = files.filter((f) => !f.startsWith('tutorial/') && /from '\.\/tutorial\/|from '\.\.\/tutorial\//.test(read(f)));
    expect(importers).toEqual(['App.tsx']);
    const app = read('App.tsx');
    expect(app).toMatch(/const pv = practiceViews\(s\)/);
    expect(app).toMatch(/\{practice && pv \? \(/);
    expect(app).toMatch(/<PracticeGuide views=\{pv\}/);
  });

  it('좌석 화면(과거·미래·도록)은 세션 저장소를 직접 읽지 않는다 — 받은 view 한 개로만 그린다', () => {
    const screens = files.filter((f) => /^screens\/(PastScreen|FutureScreen|CatalogScreen)\.tsx$|^screens\/(past|future|catalog)\//.test(f));
    expect(screens.length).toBeGreaterThan(10);
    const offenders = screens.filter((f) => /state\/session/.test(read(f)) && !f.endsWith('Lobby.tsx'));
    // 로비 미술(LobbyArt)·로비 도우미는 과거 폴더에 있지만 세션을 읽지 않는다
    expect(offenders).toEqual([]);
  });
});

describe('알림 문장 — 좌석이 다른 뷰를 섞지 않는다', () => {
  it('과거 뷰 → 미래 뷰 비교는 아무 문장도 만들지 않는다(연습 좌석 교대)', () => {
    const v = viewsOf(true);
    expect(viewAnnouncement(v.past, v.future)).toBeNull();
    expect(viewAnnouncement(v.future, v.past)).toBeNull();
    expect(presenceAnnouncement(v.past, v.future)).toBeNull();
  });
});
