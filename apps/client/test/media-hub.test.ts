/**
 * 8차 d7anchor — R8-D7-NODRAG-ASYMMETRIC-CHROMIUM-SHIFT. [담당: 클라이언트·UX]
 * 한 번의 창 크기 변화 = 한 번의 배치 렌더(apps/client/src/screens/past/useMedia.ts MediaHub).
 *
 * 휴대폰 회전(412×839 → 863×360)은 넓은(≥768px)·낮은(높이 ≤480px) 쿼리를 함께 바꾸고, 브라우저는 change 사건을 쿼리마다 차례로 낸다.
 * 예전 useMedia 는 사건마다 그 쿼리만 갱신해, 사건 사이(마이크로태스크)에 '넓지만 아직 낮지 않은'(wide) 중간 배치 렌더가 끼었다.
 * 그 중간 렌더에서 keepFocus 가 다시 만든 이동 버튼에 focus() 를 부르면 Chromium 158 이 레이아웃을 강제로 계산해 스크롤 앵커링이
 * 중간 배치를 기준으로 문서를 옮겼다(탐침: 초점 2212→986→1290, 초점 없음 2212→1370→2212). 고친 뒤 두 엔진 모두 초점·대조가 같다.
 * 테스트 환경에는 브라우저가 없어 실제 스크롤은 E2E S4 [D7-NO-DRAG](대칭 판정)가 본다. 여기서는 사건 순서 모형과 소스 구조를 지킨다.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MediaHub } from '../src/screens/past/useMedia.ts';
import { pastLayout } from '../src/screens/past/layout.ts';

const read = (rel: string) => readFileSync(fileURLToPath(new URL(`../src/${rel}`, import.meta.url)), 'utf8');

/** matches 를 읽는 때 지금 창 크기로 다시 평가하는 가짜 MediaQueryList */
function fakeMql(test: (w: number, h: number) => boolean, view: { w: number; h: number }) {
  return {
    get matches() {
      return test(view.w, view.h);
    },
  };
}

/**
 * 회전 한 번의 모형: 창 크기를 바꾸고, 바뀐 쿼리마다 change 사건을 차례로 낸다. 사건 처리 뒤마다(마이크로태스크) 더러워진 상태가
 * 있으면 렌더 한 번 — 렌더마다 본 배치를 돌려준다. 상태 갱신은 Preact useState 처럼 같은 값이면 다시 그리지 않는다.
 */
function rotate(useHub: boolean) {
  const view = { w: 412, h: 839 };
  const wideQ = fakeMql((w) => w >= 768, view);
  const shortQ = fakeMql((_w, h) => h <= 480, view);
  const state = { wide: wideQ.matches, short: shortQ.matches };
  let dirty = false;
  const set = (k: 'wide' | 'short', v: boolean) => {
    if (state[k] !== v) {
      state[k] = v;
      dirty = true;
    }
  };
  const hub = new MediaHub();
  hub.add(() => set('wide', wideQ.matches));
  hub.add(() => set('short', shortQ.matches));
  const perQuery = { wide: () => set('wide', wideQ.matches), short: () => set('short', shortQ.matches) };
  const renders: string[] = [];
  const before = { wide: wideQ.matches, short: shortQ.matches };
  view.w = 863;
  view.h = 360;
  for (const k of ['wide', 'short'] as const) {
    if (before[k] === (k === 'wide' ? wideQ.matches : shortQ.matches)) continue; // 바뀐 쿼리만 사건을 낸다
    if (useHub) hub.refreshAll();
    else perQuery[k]();
    if (dirty) {
      dirty = false;
      renders.push(pastLayout(state.wide, state.short));
    }
  }
  return renders;
}

describe('MediaHub — 한 번의 창 크기 변화 = 한 번의 배치 렌더', () => {
  it('예전 방식(사건마다 그 쿼리만)은 중간 배치 wide 를 한 번 그린다 — 결함의 모형', () => {
    expect(rotate(false)).toEqual(['wide', 'wideShort']);
  });

  it('MediaHub: 첫 사건에서 구독 중인 쿼리를 모두 다시 읽어 wideShort 한 번만 그린다', () => {
    expect(rotate(true)).toEqual(['wideShort']);
  });

  it('refreshAll 은 등록된 읽기 함수를 모두 한 번씩 부르고, 해지한 것은 부르지 않는다', () => {
    const hub = new MediaHub();
    const calls: string[] = [];
    const offA = hub.add(() => calls.push('a'));
    hub.add(() => calls.push('b'));
    expect(hub.size).toBe(2);
    hub.refreshAll();
    expect(calls).toEqual(['a', 'b']);
    offA();
    expect(hub.size).toBe(1);
    hub.refreshAll();
    expect(calls).toEqual(['a', 'b', 'b']);
  });

  it('refreshAll 은 this 없이 넘겨도 된다(addEventListener 의 콜백)', () => {
    const hub = new MediaHub();
    let n = 0;
    hub.add(() => n++);
    const cb = hub.refreshAll;
    cb();
    expect(n).toBe(1);
  });
});

describe('소스 — 미디어 쿼리 구독은 모두 MediaHub 를 거친다', () => {
  const um = read('screens/past/useMedia.ts');
  it('useMedia 는 change 사건에 그 쿼리 하나가 아니라 hub.refreshAll 을 단다(옛 addListener 경로 포함)', () => {
    expect(um).toMatch(/mq\.addEventListener\('change', hub\.refreshAll\)/);
    expect(um).toMatch(/mq\.removeEventListener\('change', hub\.refreshAll\)/);
    expect(um).toMatch(/mq\.addListener\(hub\.refreshAll\)/);
    expect(um).toMatch(/mq\.removeListener\(hub\.refreshAll\)/);
    expect(um).not.toMatch(/addEventListener\('change', on\)/);
    expect(um).toMatch(/const off = hub\.add\(on\);/);
  });
  it('두 쿼리 이상을 쓰는 화면(과거·미래·연습 안내)은 useMedia 로만 구독한다(matchMedia 를 따로 듣지 않는다)', () => {
    for (const f of ['screens/PastScreen.tsx', 'screens/FutureScreen.tsx', 'tutorial/PracticeGuide.tsx']) {
      const src = read(f);
      expect(src.match(/useMedia\(/g)?.length ?? 0, f).toBeGreaterThanOrEqual(2);
      expect(src, f).not.toMatch(/matchMedia\(/);
    }
  });
  it('문서 전체의 스크롤 앵커링은 건드리지 않는다(이 수정은 overflow-anchor 를 쓰지 않는다)', () => {
    const code = um.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/overflow-anchor|overflowAnchor/);
  });
});
