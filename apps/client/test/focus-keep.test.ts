/**
 * 회전·배치 전환 때 초점 지키기 (R3-CLIENT-ROTATE-MOVE-FOCUS). [담당: 클라이언트·UX]
 *
 * 좁은 배치는 이동 목록을 행동 패널 안에, 넓은 배치는 지도 카드 안에 그린다(팀장 결정 — DOM 순서 유지).
 * 부모가 달라 회전하면 이동 버튼이 새로 만들어지고 초점이 BODY 로 빠졌다. 일반 장치로 고친다:
 *  - 배치가 바뀌기 직전 초점 요소의 열쇠(data-testid, 없으면 id · data-payload · 같은 열쇠 안의 순번)를 적어 두고
 *  - 바뀐 뒤 그 요소가 DOM 에서 빠졌으면 같은 열쇠를 가진 새 요소로 초점을 옮긴다.
 * 1) 순수 함수(focusKeyOf · pickReplacement)를 가짜 요소로 검사한다(테스트 환경에 DOM 이 없다).
 * 2) 소스 검사: 다시 그려질 수 있는 조작 요소에 안정된 data-testid 가 있고, 화면이 장치를 쓴다.
 * 실제 브라우저 회전(390×844 ↔ 844×390)은 Playwright 스크래치 스크립트로 확인했다(보고서 qaRecords).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { focusKeyOf, isOutOfView, pickReplacement, revealOptions, scrollPaddingPx, type FocusKey, type FocusLike } from '../src/ui/keepFocus.ts';

class Fake implements FocusLike {
  constructor(
    readonly name: string,
    private readonly attrs: Record<string, string> = {},
  ) {}
  get id(): string {
    return this.attrs.id ?? '';
  }
  getAttribute(n: string): string | null {
    return n in this.attrs ? this.attrs[n]! : null;
  }
}

/** 문서 순서대로 놓인 가짜 요소 목록에서 속성 값이 같은 것을 찾는 query */
function queryOf(list: Fake[]) {
  return (attr: FocusKey['attr'], value: string) => list.filter((e) => e.getAttribute(attr) === value);
}

describe('초점 열쇠 (focusKeyOf)', () => {
  it('data-testid 가 있으면 그것을 쓴다', () => {
    const a = new Fake('old', { 'data-testid': 'past-move-tunnel', id: 'x' });
    expect(focusKeyOf(a, queryOf([a]))).toEqual({ attr: 'data-testid', value: 'past-move-tunnel', payload: null, ordinal: 0 });
  });
  it('data-testid 가 없으면 id', () => {
    const a = new Fake('old', { id: 'fx-raw' });
    expect(focusKeyOf(a, queryOf([a]))).toEqual({ attr: 'id', value: 'fx-raw', payload: null, ordinal: 0 });
  });
  it('둘 다 없으면 열쇠 없음(되돌리지 않는다)', () => {
    expect(focusKeyOf(new Fake('old'), queryOf([]))).toBeNull();
  });
  it('같은 testid 가 여럿이면 data-payload 와 그 안의 순번을 함께 적는다', () => {
    const a = new Fake('a', { 'data-testid': 'past-action-makeTrace', 'data-payload': '{"actionId":"rubWickInner"}' });
    const b = new Fake('b', { 'data-testid': 'past-action-makeTrace', 'data-payload': '{"actionId":"rubWickOuter"}' });
    const c = new Fake('c', { 'data-testid': 'past-action-makeTrace', 'data-payload': '{"actionId":"rubWickOuter"}' });
    const q = queryOf([a, b, c]);
    expect(focusKeyOf(b, q)).toEqual({ attr: 'data-testid', value: 'past-action-makeTrace', payload: '{"actionId":"rubWickOuter"}', ordinal: 0 });
    expect(focusKeyOf(c, q)?.ordinal).toBe(1);
  });
});

describe('새 요소 고르기 (pickReplacement)', () => {
  it('이동 버튼이 다른 부모에서 새로 만들어져도 같은 testid 의 새 버튼을 고른다', () => {
    const old = new Fake('old', { 'data-testid': 'past-move-tunnel' });
    const key = focusKeyOf(old, queryOf([new Fake('furnace', { 'data-testid': 'past-move-furnace' }), old]))!;
    const fresh = [new Fake('new-furnace', { 'data-testid': 'past-move-furnace' }), new Fake('new-tunnel', { 'data-testid': 'past-move-tunnel' })];
    expect(pickReplacement(key, queryOf(fresh))?.name).toBe('new-tunnel');
  });
  it('payload 가 같은 것을 먼저, 그 안에서 순번으로 고른다', () => {
    const key: FocusKey = { attr: 'data-testid', value: 'past-action-useFunction', payload: '{"op":"release","target":"b"}', ordinal: 0 };
    const list = [
      new Fake('a', { 'data-testid': 'past-action-useFunction', 'data-payload': '{"op":"release","target":"a"}' }),
      new Fake('b', { 'data-testid': 'past-action-useFunction', 'data-payload': '{"op":"release","target":"b"}' }),
    ];
    expect(pickReplacement(key, queryOf(list))?.name).toBe('b');
  });
  it('payload 가 맞는 것이 없으면 같은 testid 안의 순번(넘치면 마지막)', () => {
    const list = [new Fake('a', { 'data-testid': 'future-submit' }), new Fake('b', { 'data-testid': 'future-submit' })];
    expect(pickReplacement({ attr: 'data-testid', value: 'future-submit', payload: 'zzz', ordinal: 1 }, queryOf(list))?.name).toBe('b');
    expect(pickReplacement({ attr: 'data-testid', value: 'future-submit', payload: null, ordinal: 5 }, queryOf(list))?.name).toBe('b');
  });
  it('id 열쇠', () => {
    expect(pickReplacement({ attr: 'id', value: 'fx-raw', payload: null, ordinal: 0 }, queryOf([new Fake('t', { id: 'fx-raw' })]))?.name).toBe('t');
  });
  it('같은 열쇠가 없으면 null(사라진 조작 요소 — 억지로 다른 곳에 두지 않는다)', () => {
    expect(pickReplacement({ attr: 'data-testid', value: 'past-move-tunnel', payload: null, ordinal: 0 }, queryOf([]))).toBeNull();
  });
});

const read = (rel: string) => readFileSync(fileURLToPath(new URL(`../src/${rel}`, import.meta.url)), 'utf8');

describe('소스 검사 — 다시 그려질 수 있는 조작 요소의 안정된 testid', () => {
  it('이동 버튼(past-move-<칸>)·지도 칸(past-node-<칸>)', () => {
    const map = read('screens/past/PastMap.tsx');
    expect(map).toMatch(/data-testid=\{`past-move-\$\{to\}`\}/);
    expect(map).toMatch(/data-testid=\{`past-node-\$\{l\.id\}`\}/);
  });
  it('행동 버튼은 testid + data-payload 로 가른다', () => {
    const panel = read('screens/past/ActionPanel.tsx');
    expect(panel).toMatch(/data-testid=\{`past-action-\$\{a\.type\}`\}/);
    expect(panel).toMatch(/data-payload=\{JSON\.stringify\(a\.payload\)\}/);
  });
  it('면 바로 가기(future-face-<면>)·부위 버튼(future-part-<부위>)·유물 탭(id)', () => {
    const v = read('screens/future/ArtifactViewer.tsx');
    expect(v).toMatch(/data-testid=\{`future-face-\$\{f\.id\}`\}/);
    expect(v).toMatch(/data-testid=\{`future-part-\$\{p\.name\}`\}/);
    expect(v).toMatch(/id=\{`fx-tab-\$\{a\.id\}`\}/);
  });
  it('과거·미래 화면이 배치 전환 때 초점 지키기 장치를 쓴다', () => {
    const past = read('screens/PastScreen.tsx');
    const fut = read('screens/FutureScreen.tsx');
    for (const src of [past, fut]) {
      expect(src).toMatch(/import \{ useKeepFocusAcross \} from '\.\.\/ui\/keepFocus\.ts'/);
      expect(src).toMatch(/useKeepFocusAcross\(/);
    }
    // 과거 화면은 좁은/넓은/낮고 넓은 배치 세 가지를 한 값으로 넘긴다
    expect(past).toMatch(/useKeepFocusAcross\(layout\)/);
  });
});

// ─────────────────────────────────────────────────────────────
// 6차 D7: 회전 뒤 초점을 지킨 요소가 화면 밖이면 보이게 스크롤
// 999cbce 에서 dev-past.html 390×844 → 863×360·844×390 회전 실측(Playwright Chromium, isMobile, DPR 2):
// 지도 칸 trial [-715,-641]·start [-226,-151], 소개 요약 trial [-667,-623], 이동 버튼 start [782,843] — 높이 360 화면 밖.
// trial 이동 버튼 [170,231] 은 화면 안이라 스크롤하지 않아야 한다.
// ─────────────────────────────────────────────────────────────

const box = (top: number, bottom: number, left = 16, right = 374) => ({ top, bottom, left, right });
const LAND = { width: 863, height: 360 };

describe('화면 밖 판정 (isOutOfView)', () => {
  it('999cbce 회전 실측: 화면 위·아래로 밀려난 지도 칸·소개 요약·이동 버튼은 밖', () => {
    expect(isOutOfView(box(-715, -641), LAND)).toBe(true);
    expect(isOutOfView(box(-226, -151), LAND)).toBe(true);
    expect(isOutOfView(box(-667, -623), LAND)).toBe(true);
    expect(isOutOfView(box(782, 843), LAND)).toBe(true);
    expect(isOutOfView(box(801, 862), { width: 844, height: 390 })).toBe(true);
  });
  it('다 보이는 요소는 밖이 아니다(스크롤하지 않음)', () => {
    expect(isOutOfView(box(170, 231), LAND)).toBe(false);
    expect(isOutOfView(box(0, 360), LAND)).toBe(false);
  });
  it('일부만 잘려도 밖(위·아래·왼쪽·오른쪽)', () => {
    expect(isOutOfView(box(330, 374), LAND)).toBe(true);
    expect(isOutOfView(box(-20, 24), LAND)).toBe(true);
    expect(isOutOfView(box(100, 144, -12, 80), LAND)).toBe(true);
    expect(isOutOfView(box(100, 144, 800, 880), LAND)).toBe(true);
  });
  it('1px 이하 어긋남(소수점 좌표)은 무시한다', () => {
    expect(isOutOfView(box(758.4, 844.4), { width: 390, height: 844 })).toBe(false);
    expect(isOutOfView(box(-0.6, 43.4), LAND)).toBe(false);
    expect(isOutOfView(box(758, 846), { width: 390, height: 844 })).toBe(true);
  });
  it('위쪽 가림(scroll-padding-top — 따라 내려오는 막대)·아래쪽 가림 밑에 있으면 밖', () => {
    const v = { width: 1080, height: 810, insetTop: 76 };
    expect(isOutOfView(box(40, 84), v)).toBe(true);
    expect(isOutOfView(box(80, 124), v)).toBe(false);
    expect(isOutOfView(box(760, 804), { width: 1080, height: 810, insetBottom: 24 })).toBe(true);
  });
  it('화면보다 큰 요소는 화면과 겹치면 안(어디로 스크롤해도 다 못 보인다), 안 겹치면 밖', () => {
    expect(isOutOfView(box(-200, 500), LAND)).toBe(false);
    expect(isOutOfView(box(-900, -10), LAND)).toBe(true);
    expect(isOutOfView(box(400, 1200), LAND)).toBe(true);
  });
  it('크기 없는 상자(그려지지 않은 요소)는 밖으로 보지 않는다', () => {
    expect(isOutOfView({ top: -500, bottom: -500, left: 0, right: 0 }, LAND)).toBe(false);
  });
});

describe('스크롤 옵션·가림 값', () => {
  it('필요한 만큼만(nearest) — 동작 줄이기면 즉시(auto), 아니면 부드럽게', () => {
    expect(revealOptions(true)).toEqual({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
    expect(revealOptions(false)).toEqual({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  });
  it('계산된 scroll-padding 은 px 값만 숫자로, 나머지는 0', () => {
    expect(scrollPaddingPx('76px')).toBe(76);
    expect(scrollPaddingPx('12.5px')).toBe(12.5);
    expect(scrollPaddingPx('auto')).toBe(0);
    expect(scrollPaddingPx('10%')).toBe(0);
    expect(scrollPaddingPx('0px')).toBe(0);
    expect(scrollPaddingPx('-4px')).toBe(0);
    expect(scrollPaddingPx('')).toBe(0);
    expect(scrollPaddingPx(null)).toBe(0);
  });
});

describe('소스 검사 — 초점을 지킨 경우에만 스크롤', () => {
  const kf = read('ui/keepFocus.ts');
  const hook = kf.slice(kf.indexOf('export function useKeepFocusAcross'));
  it('기억한 초점이 없거나(body) 다른 곳에 초점이 있으면 스크롤 전에 돌아간다', () => {
    const first = hook.indexOf('revealSoon(');
    expect(first).toBeGreaterThan(0);
    expect(hook.indexOf('if (!k) return;')).toBeGreaterThan(0);
    expect(hook.indexOf('if (!k) return;')).toBeLessThan(first);
    expect(hook.indexOf('now !== k.el) return;')).toBeLessThan(first);
  });
  it('초점을 되살린 세 갈래(같은 요소·같은 열쇠의 새 요소·대체 초점) 모두 그 요소를 스크롤 대상으로 넘긴다 — 배치가 바뀌기 전 보였을 때만(6차 최종)', () => {
    expect(hook).toMatch(/if \(now !== k\.el\) k\.el\.focus\(\{ preventScroll: true \}\);\s+if \(k\.wasInView\) revealSoon\(k\.el\);/);
    expect(hook).toMatch(/next\.focus\(\{ preventScroll: true \}\);\s+if \(k\.wasInView\) revealSoon\(next\);/);
    expect(hook).toMatch(/f\.focus\(\{ preventScroll: true \}\);\s+if \(k\.wasInView\) revealSoon\(f\);/);
    expect(hook.match(/revealSoon\(/g)).toHaveLength(3);
  });
  it('스크롤 직전에 초점이 아직 그 요소인지·화면 밖인지 보고, 동작 줄이기 설정을 읽는다', () => {
    const fn = kf.slice(kf.indexOf('function revealSoon'), kf.indexOf('function domQuery'));
    expect(fn).toMatch(/document\.activeElement !== el/);
    expect(fn).toMatch(/isOutOfView\(el\.getBoundingClientRect\(\), currentView\(\)\)/);
    expect(fn).toMatch(/el\.scrollIntoView\(revealOptions\(prefersReducedMotion\(\)\)\)/);
    expect(kf).toMatch(/matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches/);
  });
  it('두 프레임 뒤에 잰다(지도 ResizeObserver 가 높이를 고친 뒤 — 한 프레임 뒤면 지도 칸이 화면 밖에 남았다)', () => {
    const fn = kf.slice(kf.indexOf('function revealSoon'), kf.indexOf('function domQuery'));
    expect(fn).toMatch(/nextFrame\(\(\) =>\s+nextFrame\(\(\) => \{/);
  });
});
