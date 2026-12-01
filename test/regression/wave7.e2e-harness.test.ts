/**
 * 7차 — E2E 하네스 집계 회귀(R7-SKIP-HIDDEN-IN-SCENARIO-PASS). [담당: 7차 최종 수정 작업자 fix7]
 *
 * review7 지적: 건너뜀(skip) 점검은 그 점검 자체로는 통과로 세지 않지만 시나리오 status·종료 코드에는 반영되지 않았다.
 * 핵심 흐름 점검(F5 의 [D7-NO-DRAG])이 전제 불성립으로 건너뛰어져도 S4 는 'pass', 종료 코드 0, 첫머리 요약은 'n/n 통과'였다.
 * WebKit 실행에서는 [FAV-1] 이 늘 건너뜀이다.
 *
 * 고정하는 규칙
 *  - 건너뜀이 있는 시나리오는 'pass' 가 아니라 'pass-skip'(실패가 있으면 'fail').
 *  - 요약의 passed 는 건너뜀 없는 통과만 센다. 건너뜀 있는 통과는 passedWithSkips 로 따로.
 *  - 요약 줄 첫머리에 건너뛴 점검의 태그를 나열한다('n/n 통과' 로 시작하지 않는다).
 *  - 핵심 흐름 태그([F1-…]~[F6-…]·[D7-…]) 점검이 건너뜀이면 실패가 없어도 종료 코드 4. 실패가 있으면 1 이 앞선다.
 *    핵심 흐름이 아닌 건너뜀(예: WebKit 의 [FAV-1])만 있으면 종료 코드 0 이지만 상태·요약에는 드러난다.
 *
 * e2e 하네스는 tsx 없이 node 로 도는 .mjs 라 선언 파일이 없다 — 변수 경로 동적 import 로 받는다.
 */
import { describe, expect, it } from 'vitest';

/* eslint-disable @typescript-eslint/no-explicit-any */
const load = (rel: string): Promise<any> => import(new URL(rel, import.meta.url).href);

const ctx = { quiet: true, outDir: '/tmp', root: '/tmp' };
const NO_DRAG = 'M-ipad-portrait [D7-NO-DRAG] 회전 전 화면 밖이던 초점 조작 쪽으로 끌려가지 않음 (810×1080 → 1080×810 → 810×1080)';
const FAV = '[FAV-1] /favicon.ico 404 없음 (콘솔·HTTP 404 0건)';

async function mods() {
  const helpers = await load('../../e2e/lib/helpers.mjs');
  const summary = await load('../../e2e/lib/summary.mjs');
  return { Scenario: helpers.Scenario, ...summary };
}

/** 시나리오 하나를 만들어 끝낸 결과(+ counts) */
async function scenario(id: string, build: (sc: any) => void, error: unknown = null) {
  const { Scenario, countChecks } = await mods();
  const sc = new Scenario(id, id, ctx);
  build(sc);
  const res = sc.finish(error);
  res.counts = countChecks(res);
  return res;
}

describe('R7-SKIP-HIDDEN-IN-SCENARIO-PASS — 시나리오 상태', () => {
  it('핵심 흐름 점검([D7-NO-DRAG])을 건너뛴 시나리오는 pass 가 아니다', async () => {
    const res = await scenario('S4', (sc) => {
      sc.check('a', true);
      sc.skip(NO_DRAG, '전제 불성립');
    });
    expect(res.status).toBe('pass-skip');
    expect(res.skipped).toHaveLength(1);
    expect(res.skipped[0]).toMatchObject({ check: NO_DRAG, reason: '전제 불성립', core: true, tags: ['[D7-NO-DRAG]'] });
  });

  it('핵심 흐름이 아닌 건너뜀([FAV-1])도 상태에 드러난다', async () => {
    const res = await scenario('S1', (sc) => {
      sc.check('a', true);
      sc.skip(FAV, 'webkit: 감지 방법 미확인');
    });
    expect(res.status).toBe('pass-skip');
    expect(res.skipped[0]).toMatchObject({ core: false, tags: ['[FAV-1]'] });
  });

  it('실패가 있으면 건너뜀이 있어도 fail, 건너뜀이 없으면 pass', async () => {
    const failed = await scenario('S4', (sc) => {
      sc.check('a', false);
      sc.skip(NO_DRAG, '전제 불성립');
    });
    expect(failed.status).toBe('fail');
    const thrown = await scenario('S4', (sc) => sc.skip(FAV, 'x'), new Error('멈춤'));
    expect(thrown.status).toBe('fail');
    const clean = await scenario('S2', (sc) => {
      sc.check('a', true);
      sc.check('관찰', false, null, 'warn');
    });
    expect(clean.status).toBe('pass');
    expect(clean.skipped).toEqual([]);
  });

  it('태그 없는 점검도 skip(…, { core: true }) 로 핵심 흐름임을 밝힐 수 있다', async () => {
    const res = await scenario('S4', (sc) => sc.skip('회전: 미래 원문·제목·인용 보존', '전제 불성립', null, { core: true }));
    expect(res.skipped[0]).toMatchObject({ core: true, tags: [] });
  });
});

describe('R7-SKIP-HIDDEN-IN-SCENARIO-PASS — 핵심 흐름 태그', () => {
  it('[F1-…]~[F6-…]·[D7-…] 은 핵심 흐름, 나머지 태그는 아니다', async () => {
    const { isCoreCheck, tagsOf } = await mods();
    for (const n of ['A [F1-CTX] x', 'B [F2-TILES] x', 'A [F3-RESET] x', 'A [F3-RESET-FOCUS] x', 'A [F3-RESET-FOCUS-APP] x', '[F6-SAVE-HTML] x', '[F6-PRINT] x', NO_DRAG, 'M [D7-ROTATE-REVEAL] x'])
      expect(isCoreCheck(n), n).toBe(true);
    for (const n of [FAV, '[LAND-FIT] x', '[E2E-5] x', '[R3-CLIENT-ROTATE-MOVE-FOCUS] x', '[JUMP-ROTATE] x', '[SA-R51] x', '[RR-13] x', '태그 없음'])
      expect(isCoreCheck(n), n).toBe(false);
    expect(tagsOf('A [F3-RESET-FOCUS-APP] b [FAV-1] c')).toEqual(['[F3-RESET-FOCUS-APP]', '[FAV-1]']);
  });
});

describe('R7-SKIP-HIDDEN-IN-SCENARIO-PASS — 실행 요약·종료 코드', () => {
  async function seven(skipIn: Record<string, string[]>, failIn: string[] = []) {
    const out = [];
    for (const id of ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7'])
      out.push(
        await scenario(id, (sc) => {
          sc.check('a', !failIn.includes(id));
          for (const n of skipIn[id] ?? []) sc.skip(n, '전제 불성립');
        }),
      );
    return out;
  }

  it('건너뜀이 없으면 7/7 통과·종료 코드 0', async () => {
    const { summarize, exitCodeFor, summaryLine } = await mods();
    const sum = summarize(await seven({}));
    expect(sum).toMatchObject({ total: 7, passed: 7, passedWithSkips: [], failed: [], coreSkipped: [], skippedTags: [] });
    expect(exitCodeFor(sum)).toBe(0);
    expect(summaryLine(sum, 'chromium')).toMatch(/^7\/7 통과/);
  });

  it('핵심 흐름 건너뜀(S4 [D7-NO-DRAG])은 n/n 통과로 보이지 않고 종료 코드 4, 요약 첫머리에 태그', async () => {
    const { summarize, exitCodeFor, summaryLine } = await mods();
    const sum = summarize(await seven({ S4: [NO_DRAG] }));
    expect(sum.passed).toBe(6);
    expect(sum.passedWithSkips).toEqual(['S4']);
    expect(sum.failed).toEqual([]);
    expect(sum.skippedTags).toEqual(['[D7-NO-DRAG]']);
    expect(sum.coreSkipped).toEqual([{ scenario: 'S4', check: NO_DRAG, reason: '전제 불성립', tags: ['[D7-NO-DRAG]'] }]);
    expect(exitCodeFor(sum)).toBe(4);
    const line = summaryLine(sum, 'chromium');
    expect(line).not.toMatch(/7\/7 통과/);
    // 첫머리(첫 '·' 앞)에 건너뛴 태그와 '핵심 흐름' 이 보인다
    const head = line.split(' · ')[0];
    expect(head).toContain('[D7-NO-DRAG]');
    expect(head).toContain('핵심 흐름');
    expect(line).toContain('6/7 통과');
  });

  it('핵심 흐름이 아닌 건너뜀(WebKit [FAV-1])만 있으면 종료 코드 0 이지만 요약 첫머리에 태그', async () => {
    const { summarize, exitCodeFor, summaryLine } = await mods();
    const sum = summarize(await seven({ S1: [FAV], S4: [FAV] }));
    expect(sum.passed).toBe(5);
    expect(sum.passedWithSkips).toEqual(['S1', 'S4']);
    expect(sum.coreSkipped).toEqual([]);
    expect(sum.skippedTags).toEqual(['[FAV-1]']);
    expect(exitCodeFor(sum)).toBe(0);
    const line = summaryLine(sum, 'webkit');
    expect(line.split(' · ')[0]).toContain('[FAV-1]');
    expect(line).not.toMatch(/7\/7 통과/);
  });

  it('실패가 있으면 핵심 흐름 건너뜀이 있어도 종료 코드 1', async () => {
    const { summarize, exitCodeFor } = await mods();
    const sum = summarize(await seven({ S4: [NO_DRAG] }, ['S2']));
    expect(sum.failed).toEqual(['S2']);
    expect(exitCodeFor(sum)).toBe(1);
  });
});
