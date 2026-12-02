/**
 * 8차 — E2E 하네스 측정 시점(R8-WK-MEASURE-BEFORE-FRAME). [담당: 8차 flaky8]
 *
 * WebKit 26.6 간헐 실패 2건(S5 '초점이 간 요소가 화면 안으로 스크롤됨', S4 M-android-portrait [JUMP-ROTATE] 미래 세로 복귀)은
 * 부하 때 하네스가 렌더링 갱신 전에 DOM 을 잰 탓이었다(탐침: 실패한 측정은 모두 다음 프레임에서 기대 상태).
 * 고친 것: 그 측정만 nextFrames(rAF 2회 — 사용자가 보는 프레임) 뒤로 옮겼다. 조건·고정 대기(settle 400ms)는 그대로다.
 * 이 테스트는 (1) nextFrames 가 프레임을 받으면 끝나고 상한을 넘으면 실패하는지, (2) 측정이 프레임 뒤에 있는지,
 * (3) 판정 조건과 고정 대기가 바뀌지 않았는지를 소스로 지킨다.
 *
 * e2e 하네스는 tsx 없이 node 로 도는 .mjs 라 선언 파일이 없다 — wave7·wave8 하네스 테스트와 같이 변수 경로 동적 import 로 받는다.
 */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';

/* eslint-disable @typescript-eslint/no-explicit-any */
const load = (rel: string): Promise<any> => import(new URL(rel, import.meta.url).href);
const helpers = () => load('../../e2e/lib/helpers.mjs');
const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

/** page.evaluate(fn, arg) 를 이 프로세스에서 그대로 부르는 가짜 page */
const fakePage = { evaluate: (fn: (a: unknown) => unknown, arg: unknown) => Promise.resolve(fn(arg)) };

const g = globalThis as any;
const hadRaf = 'requestAnimationFrame' in g;
const origRaf = g.requestAnimationFrame;
afterEach(() => {
  if (hadRaf) g.requestAnimationFrame = origRaf;
  else delete g.requestAnimationFrame;
});

/** 함수 본문(이름부터 같은 들여쓰기의 닫는 중괄호까지) */
function fnBody(text: string, head: string): string {
  const i = text.indexOf(head);
  if (i < 0) throw new Error(`${head} 없음`);
  const j = text.indexOf('\n}\n', i);
  return text.slice(i, j + 2);
}

describe('R8-WK-MEASURE-BEFORE-FRAME — nextFrames(사용자가 보는 프레임까지 조건 대기)', () => {
  it('rAF 콜백을 frames 번 받으면 끝난다(기본 2)', async () => {
    let calls = 0;
    g.requestAnimationFrame = (cb: (t: number) => void) => {
      calls++;
      return setTimeout(() => cb(performance.now()), 5);
    };
    const { nextFrames } = await helpers();
    const r = await nextFrames(fakePage);
    expect(r.frames).toBe(2);
    expect(calls).toBe(2);
    const r3 = await nextFrames(fakePage, { frames: 3 });
    expect(r3.frames).toBe(3);
  });

  it('상한 안에 프레임이 오지 않으면 그대로 실패한다(재시도·통과 처리 없음)', async () => {
    g.requestAnimationFrame = () => 0; // 렌더링 갱신이 오지 않는 페이지
    const { nextFrames } = await helpers();
    await expect(nextFrames(fakePage, { capMs: 30 })).rejects.toThrow(/렌더링 프레임 2개를 30ms 안에 받지 못했다\(0개\)/);
  });

  it('한 프레임만 오고 멈추면 받은 수를 적고 실패한다', async () => {
    let n = 0;
    g.requestAnimationFrame = (cb: (t: number) => void) => (n++ === 0 ? setTimeout(() => cb(performance.now()), 1) : 0);
    const { nextFrames } = await helpers();
    await expect(nextFrames(fakePage, { capMs: 40 })).rejects.toThrow(/\(1개\)/);
  });

  it('기본 상한은 5000ms — 이 값을 넓히면 이 테스트가 먼저 알린다', async () => {
    const { NEXT_FRAMES_CAP_MS } = await helpers();
    expect(NEXT_FRAMES_CAP_MS).toBe(5000);
  });
});

describe('R8-WK-MEASURE-BEFORE-FRAME — S4 [JUMP-ROTATE] 는 settle 뒤 프레임을 받고 잰다', () => {
  const s4 = src('../../e2e/scenarios/s4-devices.mjs');
  const jr = fnBody(s4, 'async function jumpRotate(');
  const stepBody = jr.slice(jr.indexOf('await sc.step('), jr.indexOf('} finally {'));

  it('세 측정(시작 링크·가로·세로 복귀) 모두: setViewportSize → settle → nextFrames → 측정', () => {
    const legs = stepBody.split('await page.setViewportSize(').slice(1);
    expect(legs).toHaveLength(3);
    for (const leg of legs) {
      const iSettle = leg.indexOf('await settle(page);');
      const iFrames = leg.indexOf('await nextFrames(page)');
      const iMeasure = Math.min(...['jumpFocusState(', 'link.count()'].map((k) => leg.indexOf(k)).filter((x) => x >= 0));
      expect(iSettle).toBeGreaterThanOrEqual(0);
      expect(iFrames).toBeGreaterThan(iSettle);
      expect(iMeasure).toBeGreaterThan(iFrames);
    }
  });

  it('고정 대기는 늘리지 않았다(settle 기본 400ms)·판정 조건은 그대로', () => {
    expect(s4).toMatch(/async function settle\(page, ms = 400\) \{\n {2}await page\.waitForTimeout\(ms\);\n\}/);
    expect(jr).toContain('before.inNav && before.tag === \'a\' && !mid.navPresent && mid.id === title && after.navPresent && after.id === title');
    expect(jr).toContain('if (!(await link.count())) throw new Error(');
  });
});

describe('R8-WK-MEASURE-BEFORE-FRAME — S5 초점 정지는 프레임 뒤 값으로 점검한다', () => {
  const s5 = src('../../e2e/scenarios/s5-keyboard.mjs');
  const tab = s5.slice(s5.indexOf('const tabTo = async'), s5.indexOf('/** 키를 누르고 영수증 확인'));

  it('목표에 닿으면 nextFrames 뒤 다시 재서(focusInfo) 그 값으로 점검·기록, 그 사이 초점이 옮겨 가면 실패', () => {
    const iPress = tab.indexOf("await kb.press(shift ? 'Shift+Tab' : 'Tab');");
    const iFrames = tab.indexOf('await nextFrames(page);');
    const iRe = tab.indexOf('const f = await focusInfo(page);');
    const iStop = tab.indexOf('sc.extra.focusStops.push(');
    expect(iPress).toBeGreaterThanOrEqual(0);
    expect(iFrames).toBeGreaterThan(iPress);
    expect(iRe).toBeGreaterThan(iFrames);
    expect(iStop).toBeGreaterThan(iRe);
    expect(tab).toMatch(/if \(!pred\(f\)\) throw new Error\(/);
    // 기록·점검은 프레임 뒤 값(f) — 키 직후 값(f0)은 목표 판별과 차이 기록에만
    expect(tab).toContain('inViewport: f.inViewport, obscuredBy: f.obscuredBy');
    expect(tab).toContain("sc.check(`초점 링 보임: ${what}`, ringOk, f);");
  });

  it('판정은 그대로: 화면 밖 정지가 하나라도 있으면 error 실패, 화면 안 = 위·아래 경계로 잰다', () => {
    expect(s5).toContain('const hiddenStops = sc.extra.focusStops.filter((s) => s.inViewport === false);');
    expect(s5).toMatch(/sc\.check\(`초점이 간 요소가 화면 안으로 스크롤됨 \(초점 정지 \$\{sc\.extra\.focusStops\.length\}곳\)`, hiddenStops\.length === 0, hiddenStops\);/);
    expect(src('../../e2e/lib/helpers.mjs')).toContain('inViewport: r.bottom > 0 && r.top < window.innerHeight,');
  });
});
