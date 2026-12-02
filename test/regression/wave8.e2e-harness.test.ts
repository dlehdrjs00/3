/**
 * 8차 — E2E 하네스 판정 회귀. [담당: 8차 d7anchor]
 *
 * R8-NODRAG-VERDICT-UNTESTED: S4 [D7-NO-DRAG] 의 판정 함수 noDragVerdict(e2e/scenarios/s4-devices.mjs)는 저장소 테스트가 없었다.
 * R8-D7-NODRAG-ASYMMETRIC-CHROMIUM-SHIFT 로 판정을 대칭으로 바꿨다 — 초점 없는 대조 회전을 늘 돌리고, 대조가 유효하면 **모든 단계**에서
 * 초점 회전 scrollY 가 대조와 ±NO_DRAG_CONTROL_TOLERANCE_PX(1px) 안이어야 통과다(그 조작이 화면 밖이어도 대조와 다르면 실패).
 * scrollIntoView 0회·같은 조작 초점은 늘 필수.
 * 경우표의 숫자는 실측에서 가져왔다(Chromium 158 Pixel 7: 초점 2212→986→1290, 대조 2212→1370→2212 / WebKit 26.6: 1363→884 둘 다).
 *
 * R8B-D7-INVALID-CONTROL-STRICT-PASS(8차 d7ctl): d7anchor 판정은 대조가 무효면 예전 엄격 조건(두 단계 모두 화면 밖)으로 '통과'시켰다.
 * 엄격 조건은 화면 밖에 머무는 끌림을 놓친다 — review8b 변이 dist-dragdoc(끌림 + resize 마다 문서 끝 1px div)에서 대조가 늘 무효라
 * 두 프로필 모두 'strict' ✓ 헛통과(Chromium Pixel 초점 1067/1317 대 무효 대조 1381/2224, iPad 726/725 대 797/853).
 * 이제: 대조가 무효면 같은 출발 scrollY 로 다시 맞춰 NO_DRAG_CONTROL_ATTEMPTS(3)회까지 다시 하고, 그래도 무효면
 * 엄격 조건이 깨졌으면 'fail', 엄격 조건만 맞으면 'undecidable'(통과 아님 — S4 가 핵심 흐름 건너뜀으로 세어 종료 코드 4).
 * 'strict' 통과는 없어졌다. 아래에서 예전 기대(ok: true, verdict 'strict')를 바꾼 곳은 모두 이 헛통과를 없애는 쪽이다(판정이 더 엄격해짐).
 *
 * R8C-D7-STALE-MEMORY-CONTROL-HOLLOW-PASS(8차 patch8c): 같은 페이지 대조는 blur 만 하므로 blur 뒤에도 남는 끌림(review8c 변이 dist-stale)을
 * 똑같이 겪어 '대조와 같음 → control ✓' 헛통과였다. 이제 새 브라우저 컨텍스트에서 같은 화면을 새로 연 대조(noDragFreshControl — 과거 조작
 * 초점 이력 없음, 부드러운 스크롤 이력은 본 페이지와 맞춤)도 늘 하고, 두 대조 모두 유효·같을 때만 'control'. 예전 기대 중 대조 하나만 넘겨
 * 'control' 을 기대하던 곳은 새 컨텍스트 대조도 넘기게 바꿨다(새 대조가 없으면 통과가 없다 — 더 엄격해짐).
 *
 * R8-FAV1-CHROMIUM-HOLLOW-PASS: '[FAV-1] /favicon.ico 404 없음' 은 Playwright 기본 헤드리스 셸·WebKit 에서 /favicon.ico 를 아예 요청하지
 * 않아(탐침) 0건이 헛통과였다. 판정 가능한 실행(전체 Chrome 실행 파일)에서만 점검하고, 그 밖에는 비핵심 건너뜀(사유 명시).
 * 8차 favcap 뒤: 판정 가능 여부는 run.mjs 시작 탐침(probeFaviconCapability → faviconProbeMode, wave8.e2e-fav.test.ts)으로 정한다.
 * 아래 faviconCheckMode 경우표는 이제 참고용 경로 이름 추정(report env.faviconCheck.pathGuess)의 경우표다.
 *
 * e2e 하네스는 tsx 없이 node 로 도는 .mjs 라 선언 파일이 없다 — wave7 과 같이 변수 경로 동적 import 로 받는다.
 */
import { describe, expect, it } from 'vitest';

/* eslint-disable @typescript-eslint/no-explicit-any */
const load = (rel: string): Promise<any> => import(new URL(rel, import.meta.url).href);

const s4 = () => load('../../e2e/scenarios/s4-devices.mjs');
const helpers = () => load('../../e2e/lib/helpers.mjs');
const summary = () => load('../../e2e/lib/summary.mjs');

/** noDragState 모양의 단계 값 */
function st(o: { scrollY: number; off: boolean; siv?: number; testid?: string; payload?: string | null }) {
  return { testid: o.testid ?? 'past-move-furnace', payload: o.payload ?? null, scrollY: o.scrollY, off: o.off, siv: Array.from({ length: o.siv ?? 0 }, () => ({})), top: 0, bottom: 0, vh: 839 };
}
const same = (x: { testid: string; payload: string | null }) => x.testid === 'past-move-furnace' && x.payload === null;
/** noDragControl 모양의 대조 결과 */
const ctl = (mid: number, after: number, valid = true) => ({ valid, start: { scrollY: 2212 }, mid: { scrollY: mid }, after: { scrollY: after } });

describe('R8-NODRAG-VERDICT-UNTESTED — noDragVerdict 경우표', () => {
  it('허용 차는 1px(반올림 차이만) — 이 값을 넓히면 이 테스트가 먼저 알린다', async () => {
    const { NO_DRAG_CONTROL_TOLERANCE_PX } = await s4();
    expect(NO_DRAG_CONTROL_TOLERANCE_PX).toBe(1);
  });

  it('control: 대조가 유효하고 두 단계 모두 같은 scrollY → 통과(초점이 문서를 움직이지 않음)', async () => {
    const { noDragVerdict } = await s4();
    const v = noDragVerdict({ mid: st({ scrollY: 1370, off: true }), after: st({ scrollY: 2212, off: true }), same, control: ctl(1370, 2212), fresh: ctl(1370, 2212) });
    expect(v).toMatchObject({
      ok: true,
      verdict: 'control',
      base: true,
      controlValid: true,
      freshValid: true,
      phases: { mid: 'same-as-control', after: 'same-as-control' },
      freshPhases: { mid: 'same-as-control', after: 'same-as-control' },
      diffs: { mid: 0, after: 0 },
      freshDiffs: { mid: 0, after: 0 },
    });
  });

  it('control: 그 조작이 화면 안이어도 대조와 같으면 통과(WebKit 26.6 — 초점 있음·없음 모두 1363 → 884)', async () => {
    const { noDragVerdict } = await s4();
    const v = noDragVerdict({ mid: st({ scrollY: 1363, off: true }), after: st({ scrollY: 884, off: false }), same, control: ctl(1363, 884), fresh: ctl(1363, 884) });
    expect(v).toMatchObject({ ok: true, verdict: 'control', phases: { mid: 'same-as-control', after: 'same-as-control' } });
  });

  it('fail: 화면 밖이어도 대조와 다르면 실패 — R8-D7-NODRAG-ASYMMETRIC-CHROMIUM-SHIFT(Chromium 2212→986→1290 대 대조 1370/2212)', async () => {
    const { noDragVerdict } = await s4();
    const v = noDragVerdict({ mid: st({ scrollY: 986, off: true }), after: st({ scrollY: 1290, off: true }), same, control: ctl(1370, 2212) });
    expect(v).toMatchObject({ ok: false, verdict: 'fail', base: true, phases: { mid: 'differs-from-control', after: 'differs-from-control' }, diffs: { mid: -384, after: -922 } });
    // 같은 값을 대조 없이(예전 판정처럼) 보면 두 단계 모두 화면 밖이다 — d7anchor 까지는 'strict' 통과(ok: true)였다.
    // 8차 d7ctl(R8B-D7-INVALID-CONTROL-STRICT-PASS): 기대를 바꿨다 — 이 숫자가 바로 엄격 조건이 놓치는 끌림이므로 대조 없이는 통과가 아니라 판정 불가다(헛통과 제거).
    expect(noDragVerdict({ mid: st({ scrollY: 986, off: true }), after: st({ scrollY: 1290, off: true }), same, control: null })).toMatchObject({ ok: false, verdict: 'undecidable', strict: true });
  });

  it('fail: 한 단계만 대조와 달라도 실패(가로는 같고 세로 복귀만 끌려감)', async () => {
    const { noDragVerdict } = await s4();
    const v = noDragVerdict({ mid: st({ scrollY: 1370, off: true }), after: st({ scrollY: 1290, off: true }), same, control: ctl(1370, 2212) });
    expect(v).toMatchObject({ ok: false, verdict: 'fail', phases: { mid: 'same-as-control', after: 'differs-from-control' } });
  });

  it('허용 차 경계: ±1px 은 같음, ±2px 은 다름(두 방향 모두)', async () => {
    const { noDragVerdict } = await s4();
    const at = (dMid: number, dAfter: number) =>
      noDragVerdict({ mid: st({ scrollY: 1370 + dMid, off: true }), after: st({ scrollY: 2212 + dAfter, off: true }), same, control: ctl(1370, 2212), fresh: ctl(1370, 2212) });
    expect(at(1, -1)).toMatchObject({ ok: true, verdict: 'control', diffs: { mid: 1, after: -1 } });
    expect(at(-1, 1).ok).toBe(true);
    expect(at(2, 0)).toMatchObject({ ok: false, phases: { mid: 'differs-from-control', after: 'same-as-control' } });
    expect(at(0, -2)).toMatchObject({ ok: false, phases: { mid: 'same-as-control', after: 'differs-from-control' } });
  });

  // 8차 d7ctl(R8B-D7-INVALID-CONTROL-STRICT-PASS): 예전 이름 'strict: 대조가 없거나 무효면 예전 엄격 조건 — 두 단계 모두 화면 밖일 때만 통과'.
  // 기대를 ok: true·verdict 'strict' 에서 ok: false·verdict 'undecidable' 로 바꿨다 — 엄격 조건은 화면 밖에 머무는 끌림을 놓치므로
  // 대조 없이 '화면 밖'만으로 통과시키면 헛통과다(review8b dist-dragdoc). 판정이 더 엄격해지는 쪽만 바꿨다.
  it('undecidable: 대조가 없거나 무효면 두 단계 모두 화면 밖이어도 통과가 아니다(판정 불가)', async () => {
    const { noDragVerdict } = await s4();
    const off = { mid: st({ scrollY: 795, off: true }), after: st({ scrollY: 851, off: true }), same };
    expect(noDragVerdict({ ...off, control: null })).toMatchObject({ ok: false, verdict: 'undecidable', strict: true, base: true, controlValid: false, diffs: null, phases: { mid: 'off', after: 'off' } });
    // 무효한 대조는 숫자가 맞아도 쓰지 않는다 — 맞는 숫자로도 통과로 바뀌지 않는다
    expect(noDragVerdict({ ...off, control: ctl(795, 851, false) })).toMatchObject({ ok: false, verdict: 'undecidable', controlValid: false, diffs: null });
    expect(noDragVerdict({ ...off, control: ctl(100, 200, false) })).toMatchObject({ ok: false, verdict: 'undecidable' });
  });

  it('undecidable: review8b dist-dragdoc 실측 — 끌림이 화면 밖에 머물고 대조가 무효(출발 문서 높이 차)면 예전 strict ✓ 가 판정 불가로', async () => {
    const { noDragVerdict } = await s4();
    // Chromium 158 Pixel 7 past-move-furnace: 초점 2220 → 1067 → 1317(둘 다 화면 밖), 무효 대조 1381/2224(차 -314/-907)
    const pixel = noDragVerdict({ mid: st({ scrollY: 1067, off: true }), after: st({ scrollY: 1317, off: true }), same, control: ctl(1381, 2224, false) });
    expect(pixel).toMatchObject({ ok: false, verdict: 'undecidable', strict: true, controlValid: false });
    // iPad past-node-entrance: 초점 874 → 726 → 725, 무효 대조 797/853(차 -71/-128)
    const ipad = noDragVerdict({
      mid: st({ scrollY: 726, off: true, testid: 'past-node-entrance' }),
      after: st({ scrollY: 725, off: true, testid: 'past-node-entrance' }),
      same: (x: { testid: string }) => x.testid === 'past-node-entrance',
      control: ctl(797, 853, false),
    });
    expect(ipad).toMatchObject({ ok: false, verdict: 'undecidable' });
    // 같은 숫자로 대조가 유효했다면 실패다(대조와 다름) — 판정 불가는 '대조를 못 맞춤'일 때만
    expect(noDragVerdict({ mid: st({ scrollY: 1067, off: true }), after: st({ scrollY: 1317, off: true }), same, control: ctl(1381, 2224) })).toMatchObject({
      ok: false,
      verdict: 'fail',
      diffs: { mid: -314, after: -907 },
    });
  });

  // 8차 patch8c(R8C-D7-STALE-MEMORY-CONTROL-HOLLOW-PASS): 결정표에 새 컨텍스트 대조(fresh) 축을 더했다(80 → 400 경우).
  // 예전 기대('valid-same' 대조면 control)는 이제 새 컨텍스트 대조도 유효·같을 때만 control 이다 — 판정이 더 엄격해지는 쪽만 바꿨다.
  it('결정표 전수: ok 는 verdict control 일 때만, control 은 두 대조(같은 페이지·새 컨텍스트) 모두 유효하고 모든 단계 ±1px 일 때만, 유효한 대조와 다르면 fail, undecidable 은 필수·엄격 조건이 맞고 다른 데 없이 대조 하나라도 무효일 때만', async () => {
    const { noDragVerdict } = await s4();
    const bools = [true, false];
    const kinds = ['none', 'invalid', 'valid-same', 'valid-mid-diff', 'valid-after-diff'] as const;
    const mk = (k: (typeof kinds)[number]) =>
      k === 'none' ? null : k === 'invalid' ? ctl(1370, 2212, false) : k === 'valid-same' ? ctl(1370, 2212) : k === 'valid-mid-diff' ? ctl(1372, 2212) : ctl(1370, 2210);
    let n = 0;
    for (const midOff of bools)
      for (const afterOff of bools)
        for (const siv of [0, 1])
          for (const focusSame of bools)
            for (const ctlKind of kinds)
              for (const freshKind of kinds) {
                const v = noDragVerdict({
                  mid: st({ scrollY: 1370, off: midOff, siv }),
                  after: st({ scrollY: 2212, off: afterOff, testid: focusSame ? 'past-move-furnace' : 'past-chapter-title' }),
                  same,
                  control: mk(ctlKind),
                  fresh: mk(freshKind),
                });
                const base = siv === 0 && focusSame;
                const differs = [ctlKind, freshKind].some((k) => k === 'valid-mid-diff' || k === 'valid-after-diff');
                const bothSame = ctlKind === 'valid-same' && freshKind === 'valid-same';
                const expected = !base ? 'fail' : differs ? 'fail' : bothSame ? 'control' : midOff && afterOff ? 'undecidable' : 'fail';
                expect({ ctlKind, freshKind, midOff, afterOff, siv, focusSame, verdict: v.verdict }).toEqual({ ctlKind, freshKind, midOff, afterOff, siv, focusSame, verdict: expected });
                expect(v.ok).toBe(expected === 'control');
                expect(['control', 'undecidable', 'fail']).toContain(v.verdict);
                n++;
              }
    expect(n).toBe(400);
  });

  it('대조 무효 + 화면 안 단계가 있으면 가를 수 없으므로 실패', async () => {
    const { noDragVerdict } = await s4();
    const v = noDragVerdict({ mid: st({ scrollY: 1363, off: true }), after: st({ scrollY: 884, off: false }), same, control: ctl(1363, 884, false) });
    expect(v).toMatchObject({ ok: false, verdict: 'fail', strict: false, phases: { mid: 'off', after: 'on-screen-no-control' } });
    expect(noDragVerdict({ mid: st({ scrollY: 1363, off: false }), after: st({ scrollY: 884, off: true }), same, control: null })).toMatchObject({ ok: false, verdict: 'fail' });
  });

  it('scrollIntoView 가 한 번이라도 불리면 대조와 같아도 실패(어느 단계든)', async () => {
    const { noDragVerdict } = await s4();
    const a = noDragVerdict({ mid: st({ scrollY: 1370, off: true, siv: 1 }), after: st({ scrollY: 2212, off: true }), same, control: ctl(1370, 2212) });
    expect(a).toMatchObject({ ok: false, verdict: 'fail', base: false });
    const b = noDragVerdict({ mid: st({ scrollY: 795, off: true }), after: st({ scrollY: 851, off: true, siv: 1 }), same, control: null });
    // 대조가 없고 엄격 조건이 맞아도 필수 조건이 깨졌으면 판정 불가가 아니라 실패
    expect(b).toMatchObject({ ok: false, verdict: 'fail', base: false, strict: true });
  });

  it('초점이 다른 요소(다른 testid 또는 payload)로 가면 대조와 같아도 실패', async () => {
    const { noDragVerdict } = await s4();
    const other = noDragVerdict({ mid: st({ scrollY: 1370, off: true, testid: 'past-chapter-title' }), after: st({ scrollY: 2212, off: true }), same, control: ctl(1370, 2212) });
    expect(other).toMatchObject({ ok: false, base: false });
    const payload = noDragVerdict({ mid: st({ scrollY: 1370, off: true }), after: st({ scrollY: 2212, off: true, payload: 'x' }), same, control: ctl(1370, 2212) });
    expect(payload).toMatchObject({ ok: false, base: false });
    const strict = noDragVerdict({ mid: st({ scrollY: 795, off: true, testid: 'past-node-tunnel' }), after: st({ scrollY: 851, off: true }), same, control: null });
    expect(strict).toMatchObject({ ok: false, verdict: 'fail', base: false });
  });

  it('valid 이지만 단계 값이 빠진 대조는 무효로 본다(엄격 조건으로)', async () => {
    const { noDragVerdict } = await s4();
    const v = noDragVerdict({ mid: st({ scrollY: 1363, off: false }), after: st({ scrollY: 884, off: true }), same, control: { valid: true, mid: { scrollY: 1363 } } });
    expect(v).toMatchObject({ ok: false, verdict: 'fail', controlValid: false, phases: { mid: 'on-screen-no-control', after: 'off' } });
    // 두 단계 모두 화면 밖이면 판정 불가(통과 아님)
    const w = noDragVerdict({ mid: st({ scrollY: 1363, off: true }), after: st({ scrollY: 884, off: true }), same, control: { valid: true, mid: { scrollY: 1363 } } });
    expect(w).toMatchObject({ ok: false, verdict: 'undecidable', controlValid: false });
  });

  it('소스: 대조 회전을 늘 돈다(엄격 조건이 깨졌을 때만 도는 비대칭 분기가 없다)·판정은 error 점검', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('../../e2e/scenarios/s4-devices.mjs', import.meta.url), 'utf8');
    const fn = src.slice(src.indexOf('async function noDragRotate'), src.indexOf('async function focusSight'));
    // 8차 patch8c: 같은 페이지 대조 다음에 새 컨텍스트 대조를 늘 돌리고, 판정에 둘 다 넘긴다(예전 기대는 control 하나만 넘김 — 더 엄격해짐)
    expect(fn).toMatch(
      /out\.control = await noDragControl\(page, pre, baseViewport, rotated\);\s+(?:\/\/[^\n]*\n\s+)*out\.fresh = await noDragFreshControl\(openFresh, pre, baseViewport, rotated, \{ mainSmooth: out\.mainSmooth \}\);\s+const v = noDragVerdict\(\{ mid, after, same, control: out\.control, fresh: out\.fresh \}\);/,
    );
    expect(fn).not.toMatch(/if \(!v\.ok && v\.base\)/);
    // sc.check 의 넷째 인자(수준)를 주지 않는다 = error
    expect(fn).toMatch(/sc\.check\(\s+`\$\{name\}: [^]*?,\s+v\.ok,\s+out,\s+\);/);
    // 대조가 유효하려면 대조 회전 중 scrollIntoView 도 0회여야 한다
    const ctlFn = src.slice(src.indexOf('async function noDragControl'), src.indexOf('export const NO_DRAG_CONTROL_TOLERANCE_PX'));
    expect(ctlFn).toMatch(/mid\.siv\.length === 0 &&\s+after\.siv\.length === 0/);
    // 8차 d7ctl: 출발점은 scrollY·문서 높이·뷰포트(세로·가로)·초점 풀림 모두 맞아야 한다
    expect(ctlFn).toMatch(/s0\.docH !== want\.docH/);
    expect(ctlFn).toMatch(/s0\.scrollY !== want\.scrollY/);
    expect(ctlFn).toMatch(/s0\.vh !== want\.vh \|\| s0\.vw !== want\.vw/);
    expect(ctlFn).toMatch(/s0\.tag !== 'body'/);
  });

  it('소스(8차 d7ctl): 판정 불가는 핵심 흐름 건너뜀(core: true)으로 — sc.check 통과로 닫지 않는다·strict 통과 분기 없음', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('../../e2e/scenarios/s4-devices.mjs', import.meta.url), 'utf8');
    const fn = src.slice(src.indexOf('async function noDragRotate'), src.indexOf('async function focusSight'));
    const und = fn.indexOf("if (v.verdict === 'undecidable') {");
    expect(und).toBeGreaterThan(0);
    const branch = fn.slice(und, fn.indexOf('sc.check(', und));
    expect(branch).toMatch(/sc\.skip\(\s+`\$\{name\}: \$\{desc\}`,[^]*?out,\s+\{ core: true \},\s+\);\s+return /);
    // 판정 불가 분기가 sc.check 보다 먼저 끝난다(return) — 같은 점검을 통과로도 세지 않는다
    expect(fn.indexOf('sc.check(', und)).toBeGreaterThan(und + branch.length - 1);
    expect(fn).not.toMatch(/verdict === 'strict'/);
    const verdictFn = src.slice(src.indexOf('export function noDragVerdict'), src.indexOf('async function noDragRotate'));
    expect(verdictFn).not.toMatch(/'strict'/);
    expect(verdictFn).toMatch(/ok: verdict === 'control'/);
  });

  it('요약: [D7-NO-DRAG] 판정 불가(핵심 흐름 건너뜀)만 있어도 S4 는 통과가 아니고 종료 코드 4', async () => {
    const { Scenario } = await helpers();
    const { countChecks, summarize, exitCodeFor, EXIT } = await summary();
    const sc = new Scenario('S4', 'S4', { quiet: true, outDir: '/tmp', root: '/tmp', engine: 'chromium' });
    sc.check('M-android-portrait (a) 가로 넘침 없음', true);
    sc.skip('M-android-portrait [D7-NO-DRAG] 회전 전 화면 밖이던 초점 조작 쪽으로 끌려가지 않음 (412×839 → 863×360 → 412×839): …', '판정 불가 — 대조 시도 3/3회 모두 무효', null, { core: true });
    const res = sc.finish(null);
    res.counts = countChecks(res);
    expect(res.status).toBe('pass-skip');
    const sum = summarize([res]);
    expect(sum.passed).toBe(0);
    expect(sum.coreSkipped).toHaveLength(1);
    expect(sum.coreSkipped[0].tags).toContain('[D7-NO-DRAG]');
    expect(exitCodeFor(sum)).toBe(EXIT.coreSkipped);
    expect(EXIT.coreSkipped).toBe(4);
  });
});

/**
 * noDragControl 의 다시 맞추기(8차 d7ctl)를 가짜 page 로 돌린다. page.evaluate 는 넘어온 함수의 소스로 무엇인지 가린다
 * (스크롤 맞추기 = scrollTo, 상태 재기 = docH, 호출 수 비우기 = __e2eSiv = []). 문서 높이·초점·scrollIntoView 는 모형이 정한다.
 */
function fakePage(model: {
  docH: number;
  /** 뷰포트가 실제로 바뀔 때마다 문서 높이에 더할 값(dist-dragdoc: 1px) */
  growOnResize?: number;
  /** n 번째(1부터) 상태 읽기에서 문서 높이에 잠깐 더할 값(가라앉기 전 배치) */
  transientDocH?: Record<number, number>;
  /** n 번째 상태 읽기에서 초점 요소(없으면 body) */
  focusAt?: Record<number, string>;
  /** 새 컨텍스트 대조(8차 patch8c): recordFocusIn 의 기록(window.__e2eFocusLog) — undefined 면 기록 없음(null 을 돌려줌) */
  focusLog?: { testid: string | null; payload?: string | null; id?: string | null; tag?: string }[];
  /** 새 컨텍스트 대조(8차 patch8c): 부드러운 scrollIntoView 누계(window.__e2eSmoothSiv) — undefined 면 기록 없음(null) */
  smoothSiv?: number;
}) {
  let vp = { width: 412, height: 839 };
  let scrollY = 0;
  let docH = model.docH;
  let reads = 0;
  const waits: number[] = [];
  const viewports: string[] = [];
  return {
    waits,
    viewports,
    async setViewportSize(v: { width: number; height: number }) {
      if (v.width !== vp.width || v.height !== vp.height) {
        vp = v;
        docH += model.growOnResize ?? 0;
        viewports.push(`${v.width}×${v.height}`);
      }
    },
    async waitForTimeout(ms: number) {
      waits.push(ms);
    },
    async evaluate(fn: unknown, arg?: unknown) {
      const src = String(fn);
      if (src.includes('__e2eFocusLog')) return model.focusLog ?? null;
      if (src.includes('__e2eSmoothSiv')) return model.smoothSiv ?? null;
      if (src.includes('scrollTo')) {
        scrollY = arg as number;
        return undefined;
      }
      if (src.includes('docH')) {
        reads++;
        const focus = model.focusAt?.[reads];
        return {
          testid: focus ?? null,
          payload: null,
          tag: focus ? 'button' : 'body',
          top: null,
          bottom: null,
          vh: vp.height,
          vw: vp.width,
          scrollY,
          docH: docH + (model.transientDocH?.[reads] ?? 0),
          off: false,
          siv: [],
          layout: 'narrow',
        };
      }
      return undefined;
    },
  };
}

describe('R8B-D7-INVALID-CONTROL-STRICT-PASS — 대조 다시 맞추기(noDragControl)', () => {
  const base = { width: 412, height: 839 };
  const rot = { width: 863, height: 360 };
  const pre = { state: { scrollY: 2220, docH: 3059, vh: 839, vw: 412 } };

  it('시도 상한은 3회 — 이 값을 바꾸면 이 테스트가 먼저 알린다', async () => {
    const { NO_DRAG_CONTROL_ATTEMPTS } = await s4();
    expect(NO_DRAG_CONTROL_ATTEMPTS).toBe(3);
  });

  it('출발점이 맞으면 한 번에 유효(회전 1회)', async () => {
    const { noDragControl } = await s4();
    const page = fakePage({ docH: 3059 });
    const c = await noDragControl(page, pre, base, rot);
    expect(c).toMatchObject({ valid: true, attempts: 1 });
    expect(c.tries[0]).toMatchObject({ n: 1, startOk: true, rotated: true, valid: true, why: [] });
    expect(page.viewports).toEqual(['863×360', '412×839']);
  });

  it('dist-dragdoc 모형(창 크기 바뀔 때마다 문서 +1px): 3회 모두 출발 문서 높이 차로 무효 — 앞 두 번은 회전하지 않고 다시 맞추기만, 마지막만 기록용 회전', async () => {
    const { noDragControl, NO_DRAG_CONTROL_ATTEMPTS } = await s4();
    // 초점 회전 두 번의 창 크기 변화로 문서가 2px 늘어난 상태에서 대조를 시작한다
    const page = fakePage({ docH: 3061, growOnResize: 1 });
    const c = await noDragControl(page, pre, base, rot);
    expect(c).toMatchObject({ valid: false, attempts: NO_DRAG_CONTROL_ATTEMPTS });
    expect(c.tries.map((t: any) => [t.n, t.startOk, t.rotated, t.valid])).toEqual([
      [1, false, false, false],
      [2, false, false, false],
      [3, false, true, false],
    ]);
    expect(c.tries[0].why).toEqual(['출발 문서 높이 3061≠3059']);
    // 마지막 시도의 회전 값은 남기지만 무효라 판정에 쓰지 않는다
    expect(c.mid).toMatchObject({ vw: 863, vh: 360 });
    expect(page.viewports).toEqual(['863×360', '412×839']);
  });

  it('가라앉기 전 배치로 첫 출발점만 어긋나면 두 번째 시도에서 다시 맞춰 유효', async () => {
    const { noDragControl } = await s4();
    const page = fakePage({ docH: 3059, transientDocH: { 1: 7 } });
    const c = await noDragControl(page, pre, base, rot);
    expect(c).toMatchObject({ valid: true, attempts: 2 });
    expect(c.tries[0]).toMatchObject({ startOk: false, rotated: false, why: ['출발 문서 높이 3066≠3059'] });
    expect(c.tries[1]).toMatchObject({ startOk: true, rotated: true, valid: true });
  });

  it('회전 중 초점이 생기면 그 시도는 무효 — 대조를 처음부터 다시 하고, 끝내 생기면 3회 뒤 무효', async () => {
    const { noDragControl } = await s4();
    // 상태 읽기 순서: 시도1 출발(1)·가로(2)·세로(3), 시도2 출발(4)·가로(5)·세로(6) …
    const once = fakePage({ docH: 3059, focusAt: { 2: 'past-move-furnace' } });
    const a = await noDragControl(once, pre, base, rot);
    expect(a).toMatchObject({ valid: true, attempts: 2 });
    expect(a.tries[0]).toMatchObject({ startOk: true, rotated: true, valid: false, why: ['가로에서 초점 생김(past-move-furnace)'] });
    const always = fakePage({ docH: 3059, focusAt: { 3: 'x', 6: 'x', 9: 'x' } });
    const b = await noDragControl(always, pre, base, rot);
    expect(b).toMatchObject({ valid: false, attempts: 3 });
    expect(b.tries.every((t: any) => t.rotated && !t.valid)).toBe(true);
  });

  it('시도마다 기다리는 시간이 같다 — 다시 맞출 때 고정 대기를 늘리지 않는다', async () => {
    const { noDragControl, NO_DRAG_SETTLE_MS } = await s4();
    const page = fakePage({ docH: 3061, growOnResize: 1 });
    await noDragControl(page, pre, base, rot);
    // 시도 1·2: settle 400 + 250, 시도 3: settle 400 + 250 + 회전 두 단계
    expect(page.waits).toEqual([400, 250, 400, 250, 400, 250, NO_DRAG_SETTLE_MS, NO_DRAG_SETTLE_MS]);
  });
});

/**
 * R8C-D7-STALE-MEMORY-CONTROL-HOLLOW-PASS(8차 patch8c): 같은 페이지 대조는 blur 만 하고 같은 페이지에서 돈다 — 끌림의 원인이 blur 뒤에도 남으면
 * (review8c 변이 dist-stale: focusin 때 past-* 열쇠를 기억하고 지우지 않음 → resize 60ms 뒤 그 요소가 화면 밖이면 남은 거리의 절반 scrollBy)
 * 대조도 똑같이 끌려 '대조와 같음 → control ✓' 헛통과였다. 이제 새 컨텍스트(과거 조작 초점 이력 없음)에서 같은 출발점 대조를 한 번 더 하고
 * 두 대조 모두와 같아야 통과다. 숫자는 patch8c 실측(WebKit 26.6 dist-stale S4 — 초점·같은 페이지 대조·새 컨텍스트 대조).
 */
describe('R8C-D7-STALE-MEMORY-CONTROL-HOLLOW-PASS — 새 컨텍스트 대조(noDragFreshControl)', () => {
  const base = { width: 412, height: 839 };
  const rot = { width: 863, height: 360 };
  const pre = { state: { scrollY: 2201, docH: 3040, vh: 839, vw: 412 } };

  it('dist-stale 실측(WebKit Pixel 7): 초점 1057/884 = 같은 페이지 대조 1057/884 지만 새 컨텍스트 대조 1363/884 → fail(예전에는 control ✓)', async () => {
    const { noDragVerdict } = await s4();
    const mid = st({ scrollY: 1057, off: true });
    const after = st({ scrollY: 884, off: false });
    // 예전 판정(같은 페이지 대조만)이라면 통과였다 — 이 헛통과를 없앤다
    const old = noDragVerdict({ mid, after, same, control: ctl(1057, 884), fresh: ctl(1057, 884) });
    expect(old.verdict).toBe('control');
    const v = noDragVerdict({ mid, after, same, control: ctl(1057, 884), fresh: ctl(1363, 884) });
    expect(v).toMatchObject({
      ok: false,
      verdict: 'fail',
      controlValid: true,
      freshValid: true,
      phases: { mid: 'same-as-control', after: 'same-as-control' },
      freshPhases: { mid: 'differs-from-control', after: 'same-as-control' },
      diffs: { mid: 0, after: 0 },
      freshDiffs: { mid: -306, after: 0 },
    });
  });

  it('dist-stale 실측(WebKit iPad): 초점 762/652 = 같은 페이지 대조, 새 컨텍스트 대조 871/671(부드러운 스크롤 이력 맞춤 뒤) → fail(두 단계 모두 다름)', async () => {
    const { noDragVerdict } = await s4();
    const sameEntrance = (x: { testid: string }) => x.testid === 'past-node-entrance';
    const v = noDragVerdict({
      mid: st({ scrollY: 762, off: true, testid: 'past-node-entrance' }),
      after: st({ scrollY: 652, off: false, testid: 'past-node-entrance' }),
      same: sameEntrance,
      control: ctl(762, 652),
      fresh: ctl(871, 671),
    });
    expect(v).toMatchObject({ ok: false, verdict: 'fail', freshDiffs: { mid: -109, after: -19 }, freshPhases: { mid: 'differs-from-control', after: 'differs-from-control' } });
    // 정상 빌드(같은 실행 조건): 초점 871/671 = 같은 페이지 대조 871/671 = 새 컨텍스트 대조 871/671 → control
    const ok = noDragVerdict({
      mid: st({ scrollY: 871, off: true, testid: 'past-node-entrance' }),
      after: st({ scrollY: 671, off: true, testid: 'past-node-entrance' }),
      same: sameEntrance,
      control: ctl(871, 671),
      fresh: ctl(871, 671),
    });
    expect(ok.verdict).toBe('control');
    // 부드러운 스크롤 이력을 맞추지 않은 새 문서(가로 794)와 비교했다면 정상 빌드도 실패였다 — 그래서 이력을 맞춘다(맞추지 못하면 무효 → 통과 없음)
    expect(noDragVerdict({ mid: st({ scrollY: 871, off: true, testid: 'past-node-entrance' }), after: st({ scrollY: 671, off: true, testid: 'past-node-entrance' }), same: sameEntrance, control: ctl(871, 671), fresh: ctl(794, 671) }).verdict).toBe('fail');
  });

  it('dist-stale 실측(Chromium 158 iPad): 초점 725/724 = 같은 페이지 대조 725/724(review8c 가 본 헛통과) — 새 컨텍스트 대조 795/851 → fail', async () => {
    const { noDragVerdict } = await s4();
    const sameEntrance = (x: { testid: string }) => x.testid === 'past-node-entrance';
    const mid = st({ scrollY: 725, off: true, testid: 'past-node-entrance' });
    const after = st({ scrollY: 724, off: true, testid: 'past-node-entrance' });
    const v = noDragVerdict({ mid, after, same: sameEntrance, control: ctl(725, 724), fresh: ctl(795, 851) });
    expect(v).toMatchObject({ ok: false, verdict: 'fail', diffs: { mid: 0, after: 0 }, freshDiffs: { mid: -70, after: -127 } });
    // 정상 빌드 Chromium iPad: 795/851 셋 다 같음 → control
    expect(noDragVerdict({ mid: st({ scrollY: 795, off: true, testid: 'past-node-entrance' }), after: st({ scrollY: 851, off: true, testid: 'past-node-entrance' }), same: sameEntrance, control: ctl(795, 851), fresh: ctl(795, 851) }).verdict).toBe('control');
  });

  it('새 컨텍스트 대조가 없거나 무효면 같은 페이지 대조가 같아도 통과가 없다(엄격 조건이면 판정 불가, 아니면 실패)', async () => {
    const { noDragVerdict } = await s4();
    const off = { mid: st({ scrollY: 1370, off: true }), after: st({ scrollY: 2212, off: true }), same, control: ctl(1370, 2212) };
    expect(noDragVerdict(off)).toMatchObject({ ok: false, verdict: 'undecidable', controlValid: true, freshValid: false, freshDiffs: null, freshPhases: null });
    expect(noDragVerdict({ ...off, fresh: ctl(1370, 2212, false) })).toMatchObject({ ok: false, verdict: 'undecidable', freshValid: false });
    expect(noDragVerdict({ ...off, fresh: { valid: true, mid: { scrollY: 1370 } } })).toMatchObject({ ok: false, verdict: 'undecidable', freshValid: false });
    const onScreen = { mid: st({ scrollY: 1363, off: true }), after: st({ scrollY: 884, off: false }), same, control: ctl(1363, 884) };
    expect(noDragVerdict(onScreen)).toMatchObject({ ok: false, verdict: 'fail', freshValid: false });
    // 새 컨텍스트 대조만 유효·같고 같은 페이지 대조가 무효여도 통과가 아니다
    expect(noDragVerdict({ ...off, control: ctl(1370, 2212, false), fresh: ctl(1370, 2212) })).toMatchObject({ ok: false, verdict: 'undecidable', controlValid: false, freshValid: true });
    // 유효한 새 컨텍스트 대조와 다르면 같은 페이지 대조가 무효여도 실패
    expect(noDragVerdict({ ...off, control: null, fresh: ctl(1372, 2212) })).toMatchObject({ ok: false, verdict: 'fail', freshDiffs: { mid: -2, after: 0 } });
  });

  it('허용 차는 새 컨텍스트 대조에도 같은 1px — ±2px 은 다름', async () => {
    const { noDragVerdict } = await s4();
    const at = (d: number) => noDragVerdict({ mid: st({ scrollY: 1370, off: true }), after: st({ scrollY: 2212, off: true }), same, control: ctl(1370, 2212), fresh: ctl(1370 + d, 2212) });
    expect(at(1).verdict).toBe('control');
    expect(at(-1).verdict).toBe('control');
    expect(at(2).verdict).toBe('fail');
    expect(at(-2).verdict).toBe('fail');
  });

  it('noDragFreshControl: 새 페이지에서 출발점이 맞고 과거 조작 초점 기록이 없고 부드러운 스크롤 이력이 같으면 유효 — 연 컨텍스트는 닫는다', async () => {
    const { noDragFreshControl } = await s4();
    const page = fakePage({ docH: 3040, smoothSiv: 0, focusLog: [{ testid: 'lobby-create', tag: 'button' }, { testid: null, id: 'tut-title', tag: 'h2' }] });
    let closed = 0;
    const asked: unknown[] = [];
    const c = await noDragFreshControl(async (o: unknown) => (asked.push(o), { page, close: async () => void closed++ }), pre, base, rot, { mainSmooth: 0 });
    expect(c).toMatchObject({ valid: true, fresh: true, attempts: 1, focusHistory: 0, error: null, smoothHistory: { main: 0, fresh: 0, warmup: false } });
    expect(c.focusLog).toHaveLength(2);
    expect(closed).toBe(1);
    // 본 페이지에 부드러운 스크롤 이력이 없으면 새 페이지도 데우지 않는다
    expect(asked).toEqual([{ smoothWarmup: false }]);
  });

  it('noDragFreshControl: 본 페이지에 부드러운 스크롤 이력이 있으면 새 페이지를 데워(warmup) 같은 이력으로 — 있음·없음이 다르면 무효', async () => {
    const { noDragFreshControl } = await s4();
    const asked: unknown[] = [];
    const warmed = fakePage({ docH: 3040, smoothSiv: 1, focusLog: [] });
    const ok = await noDragFreshControl(async (o: unknown) => (asked.push(o), { page: warmed, close: async () => {}, warmup: { from: 300, to: 0, ms: 400, timedOut: false } }), pre, base, rot, { mainSmooth: 2 });
    expect(asked).toEqual([{ smoothWarmup: true }]);
    expect(ok).toMatchObject({ valid: true, smoothHistory: { main: 2, fresh: 1, warmup: true, warmupResult: { to: 0, timedOut: false } } });
    // 데우기를 못 했으면(새 페이지 0회) 이력이 달라 무효 — WebKit 26.6 은 이 이력에 따라 가로 scrollY 가 갈린다(871 대 794)
    const cold = await noDragFreshControl(async () => ({ page: fakePage({ docH: 3040, smoothSiv: 0, focusLog: [] }), close: async () => {} }), pre, base, rot, { mainSmooth: 2 });
    expect(cold).toMatchObject({ valid: false });
    expect(cold.tries.at(-1).why.join(' ')).toMatch(/부드러운 스크롤 이력 다름\(본 페이지 2회·새 컨텍스트 0회\)/);
    // 거꾸로 본 페이지에 없는데 새 페이지에 있어도 무효
    const extra = await noDragFreshControl(async () => ({ page: fakePage({ docH: 3040, smoothSiv: 1, focusLog: [] }), close: async () => {} }), pre, base, rot, { mainSmooth: 0 });
    expect(extra).toMatchObject({ valid: false });
    // 어느 쪽이든 기록이 없으면 무효
    const noMain = await noDragFreshControl(async () => ({ page: fakePage({ docH: 3040, smoothSiv: 0, focusLog: [] }), close: async () => {} }), pre, base, rot);
    expect(noMain).toMatchObject({ valid: false, smoothHistory: { main: null } });
    expect(noMain.tries.at(-1).why.join(' ')).toMatch(/부드러운 스크롤 이력 기록 없음/);
    const noFresh = await noDragFreshControl(async () => ({ page: fakePage({ docH: 3040, focusLog: [] }), close: async () => {} }), pre, base, rot, { mainSmooth: 0 });
    expect(noFresh).toMatchObject({ valid: false, smoothHistory: { fresh: null } });
  });

  it('noDragFreshControl: 새 페이지에서 과거 조작(past-*)에 초점이 간 적 있으면 무효(사유 기록) — 초점 이력 없는 대조가 아니다', async () => {
    const { noDragFreshControl } = await s4();
    const page = fakePage({ docH: 3040, smoothSiv: 0, focusLog: [{ testid: 'past-move-furnace', tag: 'button' }] });
    const c = await noDragFreshControl(async () => ({ page, close: async () => {} }), pre, base, rot, { mainSmooth: 0 });
    expect(c).toMatchObject({ valid: false, focusHistory: 1 });
    expect(c.tries.at(-1).why.join(' ')).toMatch(/과거 조작에 초점이 간 적 있음\(past-move-furnace\)/);
  });

  it('noDragFreshControl: 초점 기록을 못 읽으면 무효(recordFocusIn 미적용)', async () => {
    const { noDragFreshControl } = await s4();
    const page = fakePage({ docH: 3040, smoothSiv: 0 });
    const c = await noDragFreshControl(async () => ({ page, close: async () => {} }), pre, base, rot, { mainSmooth: 0 });
    expect(c).toMatchObject({ valid: false, focusLog: null });
    expect(c.tries.at(-1).why.join(' ')).toMatch(/초점 기록 없음/);
  });

  it('noDragFreshControl: 출발점을 못 맞추면(새 페이지 문서 높이 다름) noDragControl 규칙대로 3회 뒤 무효', async () => {
    const { noDragFreshControl, NO_DRAG_CONTROL_ATTEMPTS } = await s4();
    const page = fakePage({ docH: 3100, smoothSiv: 0, focusLog: [] });
    const c = await noDragFreshControl(async () => ({ page, close: async () => {} }), pre, base, rot, { mainSmooth: 0 });
    expect(c).toMatchObject({ valid: false, attempts: NO_DRAG_CONTROL_ATTEMPTS });
    expect(c.tries[0].why).toEqual(['출발 문서 높이 3100≠3040']);
  });

  it('noDragFreshControl: 새 컨텍스트를 못 열면 던지지 않고 무효(error) — 판정은 통과로 닫지 않는다', async () => {
    const { noDragFreshControl, noDragVerdict } = await s4();
    const c = await noDragFreshControl(async () => {
      throw new Error('page.goto: net::ERR_CONNECTION_REFUSED\nmore');
    }, pre, base, rot, { mainSmooth: 0 });
    expect(c).toMatchObject({ valid: false, attempts: 0, error: 'page.goto: net::ERR_CONNECTION_REFUSED', mid: null, after: null });
    const v = noDragVerdict({ mid: st({ scrollY: 1370, off: true }), after: st({ scrollY: 2212, off: true }), same, control: ctl(1370, 2212), fresh: c });
    expect(v).toMatchObject({ ok: false, verdict: 'undecidable', freshValid: false });
  });

  it('noDragFreshControl: 대조 중 예외가 나도 연 컨텍스트는 닫는다', async () => {
    const { noDragFreshControl } = await s4();
    let closed = 0;
    const broken = { ...fakePage({ docH: 3040, smoothSiv: 0, focusLog: [] }), setViewportSize: async () => Promise.reject(new Error('Target closed')) };
    const c = await noDragFreshControl(async () => ({ page: broken, close: async () => void closed++ }), pre, base, rot, { mainSmooth: 0 });
    expect(c).toMatchObject({ valid: false, error: 'Target closed' });
    expect(closed).toBe(1);
  });

  it('과거 조작 초점 판별 머리는 past- — 이 값을 바꾸면 이 테스트가 먼저 알린다', async () => {
    const { NO_DRAG_FRESH_FOCUS_RE } = await s4();
    expect(String(NO_DRAG_FRESH_FOCUS_RE)).toBe('/^past-/');
  });

  it('소스: 새 컨텍스트는 같은 프로필 옵션의 새 BrowserContext + scrollIntoView 세기·focusin 기록, 로비 → 1인 연습(tap)으로 열고 과거 조작에 초점을 주지 않는다·감시 결과는 콘솔 점검에 넣는다', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('../../e2e/scenarios/s4-devices.mjs', import.meta.url), 'utf8');
    const open = src.slice(src.indexOf('const openFresh = async ({ smoothWarmup = false } = {}) => {'), src.indexOf('await noDragRotate(sc, page, rec, prof, baseViewport, portraitRotate, pages, openFresh);'));
    expect(open.length).toBeGreaterThan(100);
    expect(open).toMatch(/env\.browser\.newContext\(\{ \.\.\.opts, locale: 'ko-KR' \}\)/);
    expect(open).toMatch(/addInitScript\(countScrollIntoView\)/);
    expect(open).toMatch(/addInitScript\(recordFocusIn\)/);
    expect(open).toMatch(/startPractice\(fp, 'tap'\)/);
    expect(open).not.toMatch(/\.focus\(/);
    // 부드러운 스크롤 데우기는 본 페이지 이력이 있을 때만, 초점 없이(body 를 맨 위로)
    expect(open).toMatch(/const warmup = smoothWarmup \? await smoothScrollWarmup\(fp\) : null;/);
    const warm = src.slice(src.indexOf('async function smoothScrollWarmup'), src.indexOf('/** [D7-NO-DRAG] 초점 요소·화면 위치·scrollIntoView 호출 수 */'));
    expect(warm).toMatch(/document\.body\.scrollIntoView\(\{ block: 'start', behavior: 'smooth' \}\)/);
    expect(warm).not.toMatch(/\.focus\(|past-/);
    // 본 페이지의 부드러운 스크롤 누계는 초점 회전 직전에 읽어 넘긴다
    const rot8 = src.slice(src.indexOf('async function noDragRotate'), src.indexOf('async function focusSight'));
    expect(rot8.indexOf('out.mainSmooth = await page.evaluate')).toBeGreaterThan(0);
    expect(rot8.indexOf('out.mainSmooth = await page.evaluate')).toBeLessThan(rot8.indexOf('await page.setViewportSize(rotated);'));
    expect(rot8).toMatch(/noDragFreshControl\(openFresh, pre, baseViewport, rotated, \{ mainSmooth: out\.mainSmooth \}\)/);
    expect(src).toMatch(/consoleErrorsCheck\(sc, \[mon, \.\.\.freshMons\]/);
    // 새 컨텍스트 대조도 같은 noDragControl(시도 상한·대기 시간 같음)을 쓴다
    const fr = src.slice(src.indexOf('export async function noDragFreshControl'), src.indexOf('/** [D7-NO-DRAG] 대조와 같은 scrollY 로 볼 허용 차'));
    expect(fr).toMatch(/await noDragControl\(fresh\.page, pre, baseViewport, rotated\)/);
    expect(fr).toMatch(/valid: c\.valid && why\.length === 0/);
    expect(fr).toMatch(/mainSmooth > 0 !== freshSmooth > 0/);
  });
});

describe('R8-FAV1-CHROMIUM-HOLLOW-PASS — [FAV-1] 은 판정할 수 있는 실행에서만', () => {
  /** consoleErrorsCheck 에 넘길 최소 감시 결과 */
  const mon = (o: { console?: string[]; bad?: { url: string; status: number }[] } = {}) => ({ label: 'p', consoleErrors: o.console ?? [], pageErrors: [], badResponses: o.bad ?? [] });
  async function run(ctx: any, mons: any[]) {
    const { Scenario, consoleErrorsCheck } = await helpers();
    const { countChecks } = await summary();
    const sc = new Scenario('S1', 'S1', { quiet: true, outDir: '/tmp', root: '/tmp', ...ctx });
    const r = consoleErrorsCheck(sc, mons);
    const res = sc.finish(null);
    res.counts = countChecks(res);
    return { r, res, fav: res.checks.find((c: any) => c.name.startsWith('[FAV-1]') && c.level !== 'skip'), skip: res.skipped.find((s: any) => s.check.startsWith('[FAV-1]')) };
  }

  it('faviconCheckMode: 전체 Chrome 실행 파일만 판정 가능, 기본 헤드리스 셸·헤드리스 셸 경로·WebKit 은 불가', async () => {
    const { faviconCheckMode } = await helpers();
    expect(faviconCheckMode({ engine: 'chromium', executable: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' }).decidable).toBe(true);
    expect(faviconCheckMode({ engine: 'chromium', executable: null })).toMatchObject({ decidable: false });
    expect(faviconCheckMode({ engine: 'chromium', executable: null }).why).toMatch(/헤드리스 셸/);
    expect(faviconCheckMode({ engine: 'chromium', executable: '/x/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell' }).decidable).toBe(false);
    expect(faviconCheckMode({ engine: 'webkit', executable: null }).decidable).toBe(false);
    expect(faviconCheckMode({ engine: 'webkit', executable: '/x/pw_run.sh' }).decidable).toBe(false);
    expect(faviconCheckMode()).toMatchObject({ decidable: false });
  });

  it('Chromium 기본(헤드리스 셸)에서 0건은 통과가 아니라 비핵심 건너뜀(사유 명시) — 시나리오 pass-skip', async () => {
    const { faviconCheckMode } = await helpers();
    const { fav, skip, res, r } = await run({ engine: 'chromium', favicon: faviconCheckMode({ engine: 'chromium', executable: null }) }, [mon()]);
    expect(fav).toBeUndefined();
    expect(skip).toMatchObject({ core: false, tags: ['[FAV-1]'] });
    expect(skip.reason).toMatch(/요청하지 않는다/);
    expect(res.status).toBe('pass-skip');
    expect(r.favDecidable).toBe(false);
  });

  it('env.favicon 이 없는 호출(예전 ctx)도 판정 불가로 본다 — 엔진 이름만으로 통과시키지 않는다', async () => {
    const { fav, skip } = await run({ engine: 'chromium' }, [mon()]);
    expect(fav).toBeUndefined();
    expect(skip).toBeDefined();
  });

  it('전체 Chrome(판정 가능)에서 0건은 통과로 센다', async () => {
    const { faviconCheckMode } = await helpers();
    const { fav, skip, res, r } = await run({ engine: 'chromium', favicon: faviconCheckMode({ engine: 'chromium', executable: '/opt/chrome' }) }, [mon()]);
    expect(fav).toMatchObject({ ok: true, level: 'error' });
    expect(skip).toBeUndefined();
    expect(res.status).toBe('pass');
    expect(r.favDecidable).toBe(true);
  });

  it('판정할 수 없는 실행이라도 404 를 실제로 잡으면 실패(콘솔 문장·HTTP 응답 둘 다)', async () => {
    const { faviconCheckMode } = await helpers();
    const wk = faviconCheckMode({ engine: 'webkit' });
    const viaConsole = await run({ engine: 'webkit', favicon: wk }, [mon({ console: ['Failed to load resource: 404 (Not Found) http://x/favicon.ico'] })]);
    expect(viaConsole.fav).toMatchObject({ ok: false });
    expect(viaConsole.res.status).toBe('fail');
    const viaHttp = await run({ engine: 'chromium', favicon: faviconCheckMode({ engine: 'chromium' }) }, [mon({ bad: [{ url: 'http://x/favicon.ico', status: 404 }] })]);
    expect(viaHttp.fav).toMatchObject({ ok: false });
    // 파비콘 404 는 콘솔·페이지 오류 점검과 섞지 않는다
    const ce = viaHttp.res.checks.find((c: any) => c.name.startsWith('콘솔·페이지 오류 0'));
    expect(ce).toMatchObject({ ok: true });
  });

  it('요약: Chromium 기본 실행에서 일곱 시나리오가 모두 [FAV-1] 만 건너뛰면 0/7 통과·7 건너뜀 통과·종료 코드 0', async () => {
    const { Scenario } = await helpers();
    const { countChecks, summarize, exitCodeFor, summaryLine } = await summary();
    const out = [];
    for (const id of ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7']) {
      const sc = new Scenario(id, id, { quiet: true, outDir: '/tmp', root: '/tmp', engine: 'chromium' });
      sc.check('a', true);
      sc.skip('[FAV-1] /favicon.ico 404 없음 (콘솔·HTTP 404 0건)', 'chromium 기본 헤드리스 셸: 판정 불가');
      const res = sc.finish(null);
      res.counts = countChecks(res);
      out.push(res);
    }
    const sum = summarize(out);
    expect(sum).toMatchObject({ total: 7, passed: 0, failed: [], coreSkipped: [], skippedTags: ['[FAV-1]'] });
    expect(sum.passedWithSkips).toHaveLength(7);
    expect(exitCodeFor(sum)).toBe(0);
    const line = summaryLine(sum, 'chromium');
    expect(line).not.toMatch(/^7\/7 통과/);
    expect(line.split(' · ')[0]).toContain('[FAV-1]');
  });

  // 8차 d7ctl: 예전 기대(run.mjs 가 `const favicon = faviconCheckMode({ engine, executable })` — 실행 파일 이름으로 판정 가능 여부를 정함)를 바꿨다.
  // favcap(R8B-FAV1-PATH-NAME-FORGEABLE): 이름만 chrome 인 헤드리스 셸 래퍼가 decidable=true 를 받아 아이콘 링크 없는 빌드도 0건 ✓(헛통과)였다.
  // 이제 판정 가능 여부는 시작 탐침(probeFaviconCapability → faviconProbeMode)으로 정하고, faviconCheckMode 는 참고(pathGuess)로만 남는다 —
  // 더 엄격해지는 쪽이다. 배선 전체(순서·browserMode)는 wave8.e2e-fav.test.ts(favcap)가 본다.
  it('소스: run.mjs 가 판정 가능 여부를 실행 파일 이름이 아니라 시작 탐침으로 정해 env.favicon·report.env.faviconCheck 로 넘긴다', async () => {
    const { readFileSync } = await import('node:fs');
    const run = readFileSync(new URL('../../e2e/run.mjs', import.meta.url), 'utf8');
    expect(run).toMatch(/const favicon = faviconProbeMode\(favProbe\);/);
    expect(run).not.toMatch(/const favicon = faviconCheckMode/);
    expect(run).toMatch(/report\.env\.faviconCheck = \{\n\s+\.\.\.favicon,/);
    expect(run).toMatch(/usedForVerdict: false/);
    expect(run).toMatch(/\n\s+favicon,\n/);
  });
});
