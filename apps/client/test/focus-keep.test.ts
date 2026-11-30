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
import { focusKeyOf, pickReplacement, type FocusKey, type FocusLike } from '../src/ui/keepFocus.ts';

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
