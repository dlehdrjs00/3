/**
 * 8차 — E2E 하네스 판정 회귀. [담당: 8차 d7anchor]
 *
 * R8-NODRAG-VERDICT-UNTESTED: S4 [D7-NO-DRAG] 의 판정 함수 noDragVerdict(e2e/scenarios/s4-devices.mjs)는 저장소 테스트가 없었다.
 * R8-D7-NODRAG-ASYMMETRIC-CHROMIUM-SHIFT 로 판정을 대칭으로 바꿨다 — 초점 없는 대조 회전을 늘 돌리고, 대조가 유효하면 **모든 단계**에서
 * 초점 회전 scrollY 가 대조와 ±NO_DRAG_CONTROL_TOLERANCE_PX(1px) 안이어야 통과다(그 조작이 화면 밖이어도 대조와 다르면 실패).
 * 대조가 무효면 예전 엄격 조건(두 단계 모두 화면 밖). scrollIntoView 0회·같은 조작 초점은 늘 필수.
 * 경우표의 숫자는 실측에서 가져왔다(Chromium 158 Pixel 7: 초점 2212→986→1290, 대조 2212→1370→2212 / WebKit 26.6: 1363→884 둘 다).
 *
 * R8-FAV1-CHROMIUM-HOLLOW-PASS: '[FAV-1] /favicon.ico 404 없음' 은 Playwright 기본 헤드리스 셸·WebKit 에서 /favicon.ico 를 아예 요청하지
 * 않아(탐침) 0건이 헛통과였다. 판정 가능한 실행(전체 Chrome 실행 파일)에서만 점검하고, 그 밖에는 비핵심 건너뜀(사유 명시).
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
    const v = noDragVerdict({ mid: st({ scrollY: 1370, off: true }), after: st({ scrollY: 2212, off: true }), same, control: ctl(1370, 2212) });
    expect(v).toMatchObject({ ok: true, verdict: 'control', base: true, controlValid: true, phases: { mid: 'same-as-control', after: 'same-as-control' }, diffs: { mid: 0, after: 0 } });
  });

  it('control: 그 조작이 화면 안이어도 대조와 같으면 통과(WebKit 26.6 — 초점 있음·없음 모두 1363 → 884)', async () => {
    const { noDragVerdict } = await s4();
    const v = noDragVerdict({ mid: st({ scrollY: 1363, off: true }), after: st({ scrollY: 884, off: false }), same, control: ctl(1363, 884) });
    expect(v).toMatchObject({ ok: true, verdict: 'control', phases: { mid: 'same-as-control', after: 'same-as-control' } });
  });

  it('fail: 화면 밖이어도 대조와 다르면 실패 — R8-D7-NODRAG-ASYMMETRIC-CHROMIUM-SHIFT(Chromium 2212→986→1290 대 대조 1370/2212)', async () => {
    const { noDragVerdict } = await s4();
    const v = noDragVerdict({ mid: st({ scrollY: 986, off: true }), after: st({ scrollY: 1290, off: true }), same, control: ctl(1370, 2212) });
    expect(v).toMatchObject({ ok: false, verdict: 'fail', base: true, phases: { mid: 'differs-from-control', after: 'differs-from-control' }, diffs: { mid: -384, after: -922 } });
    // 같은 값을 대조 없이(예전 판정처럼) 보면 두 단계 모두 화면 밖이라 strict 통과였다 — 그래서 대조를 늘 돌린다
    expect(noDragVerdict({ mid: st({ scrollY: 986, off: true }), after: st({ scrollY: 1290, off: true }), same, control: null })).toMatchObject({ ok: true, verdict: 'strict' });
  });

  it('fail: 한 단계만 대조와 달라도 실패(가로는 같고 세로 복귀만 끌려감)', async () => {
    const { noDragVerdict } = await s4();
    const v = noDragVerdict({ mid: st({ scrollY: 1370, off: true }), after: st({ scrollY: 1290, off: true }), same, control: ctl(1370, 2212) });
    expect(v).toMatchObject({ ok: false, verdict: 'fail', phases: { mid: 'same-as-control', after: 'differs-from-control' } });
  });

  it('허용 차 경계: ±1px 은 같음, ±2px 은 다름(두 방향 모두)', async () => {
    const { noDragVerdict } = await s4();
    const at = (dMid: number, dAfter: number) =>
      noDragVerdict({ mid: st({ scrollY: 1370 + dMid, off: true }), after: st({ scrollY: 2212 + dAfter, off: true }), same, control: ctl(1370, 2212) });
    expect(at(1, -1)).toMatchObject({ ok: true, verdict: 'control', diffs: { mid: 1, after: -1 } });
    expect(at(-1, 1).ok).toBe(true);
    expect(at(2, 0)).toMatchObject({ ok: false, phases: { mid: 'differs-from-control', after: 'same-as-control' } });
    expect(at(0, -2)).toMatchObject({ ok: false, phases: { mid: 'same-as-control', after: 'differs-from-control' } });
  });

  it('strict: 대조가 없거나 무효면 예전 엄격 조건 — 두 단계 모두 화면 밖일 때만 통과', async () => {
    const { noDragVerdict } = await s4();
    const off = { mid: st({ scrollY: 795, off: true }), after: st({ scrollY: 851, off: true }), same };
    expect(noDragVerdict({ ...off, control: null })).toMatchObject({ ok: true, verdict: 'strict', controlValid: false, diffs: null, phases: { mid: 'off', after: 'off' } });
    // 무효한 대조는 숫자가 맞아도 쓰지 않는다
    expect(noDragVerdict({ ...off, control: ctl(795, 851, false) })).toMatchObject({ ok: true, verdict: 'strict', controlValid: false });
    expect(noDragVerdict({ ...off, control: ctl(100, 200, false) })).toMatchObject({ ok: true, verdict: 'strict' });
  });

  it('대조 무효 + 화면 안 단계가 있으면 가를 수 없으므로 실패', async () => {
    const { noDragVerdict } = await s4();
    const v = noDragVerdict({ mid: st({ scrollY: 1363, off: true }), after: st({ scrollY: 884, off: false }), same, control: ctl(1363, 884, false) });
    expect(v).toMatchObject({ ok: false, verdict: 'fail', phases: { mid: 'off', after: 'on-screen-no-control' } });
    expect(noDragVerdict({ mid: st({ scrollY: 1363, off: false }), after: st({ scrollY: 884, off: true }), same, control: null }).ok).toBe(false);
  });

  it('scrollIntoView 가 한 번이라도 불리면 대조와 같아도 실패(어느 단계든)', async () => {
    const { noDragVerdict } = await s4();
    const a = noDragVerdict({ mid: st({ scrollY: 1370, off: true, siv: 1 }), after: st({ scrollY: 2212, off: true }), same, control: ctl(1370, 2212) });
    expect(a).toMatchObject({ ok: false, verdict: 'fail', base: false });
    const b = noDragVerdict({ mid: st({ scrollY: 795, off: true }), after: st({ scrollY: 851, off: true, siv: 1 }), same, control: null });
    expect(b).toMatchObject({ ok: false, base: false });
  });

  it('초점이 다른 요소(다른 testid 또는 payload)로 가면 대조와 같아도 실패', async () => {
    const { noDragVerdict } = await s4();
    const other = noDragVerdict({ mid: st({ scrollY: 1370, off: true, testid: 'past-chapter-title' }), after: st({ scrollY: 2212, off: true }), same, control: ctl(1370, 2212) });
    expect(other).toMatchObject({ ok: false, base: false });
    const payload = noDragVerdict({ mid: st({ scrollY: 1370, off: true }), after: st({ scrollY: 2212, off: true, payload: 'x' }), same, control: ctl(1370, 2212) });
    expect(payload).toMatchObject({ ok: false, base: false });
    const strict = noDragVerdict({ mid: st({ scrollY: 795, off: true, testid: 'past-node-tunnel' }), after: st({ scrollY: 851, off: true }), same, control: null });
    expect(strict.ok).toBe(false);
  });

  it('valid 이지만 단계 값이 빠진 대조는 무효로 본다(엄격 조건으로)', async () => {
    const { noDragVerdict } = await s4();
    const v = noDragVerdict({ mid: st({ scrollY: 1363, off: false }), after: st({ scrollY: 884, off: true }), same, control: { valid: true, mid: { scrollY: 1363 } } });
    expect(v).toMatchObject({ ok: false, controlValid: false, phases: { mid: 'on-screen-no-control', after: 'off' } });
  });

  it('소스: 대조 회전을 늘 돈다(엄격 조건이 깨졌을 때만 도는 비대칭 분기가 없다)·판정은 error 점검', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('../../e2e/scenarios/s4-devices.mjs', import.meta.url), 'utf8');
    const fn = src.slice(src.indexOf('async function noDragRotate'), src.indexOf('async function focusSight'));
    expect(fn).toMatch(/out\.control = await noDragControl\(page, pre, baseViewport, rotated\);\s+const v = noDragVerdict\(\{ mid, after, same, control: out\.control \}\);/);
    expect(fn).not.toMatch(/if \(!v\.ok && v\.base\)/);
    // sc.check 의 넷째 인자(수준)를 주지 않는다 = error
    expect(fn).toMatch(/sc\.check\(\s+`\$\{name\}: [^]*?,\s+v\.ok,\s+out,\s+\);/);
    // 대조가 유효하려면 대조 회전 중 scrollIntoView 도 0회여야 한다
    const ctlFn = src.slice(src.indexOf('async function noDragControl'), src.indexOf('export const NO_DRAG_CONTROL_TOLERANCE_PX'));
    expect(ctlFn).toMatch(/mid\.siv\.length === 0 &&\s+after\.siv\.length === 0/);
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

  it('소스: run.mjs 가 실행 파일로 판정 가능 여부를 정해 env.favicon·report.env.faviconCheck 로 넘긴다', async () => {
    const { readFileSync } = await import('node:fs');
    const run = readFileSync(new URL('../../e2e/run.mjs', import.meta.url), 'utf8');
    expect(run).toMatch(/const favicon = faviconCheckMode\(\{ engine, executable: exe \?\? null \}\);/);
    expect(run).toMatch(/report\.env\.faviconCheck = favicon;/);
    expect(run).toMatch(/\n\s+favicon,\n/);
  });
});
