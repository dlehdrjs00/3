/**
 * S4 기기 매트릭스 — Chromium 에뮬레이션(실기기 아님).
 *  Pixel 7 세로·가로 (Android Chrome UA), iPad (gen 7) 세로·가로 (iPad Safari UA 이지만 엔진은 Chromium → Safari 엔진 미검증)
 * 화면마다(로비 / 과거 탐색 / 과거 시험 / 미래 심사 / 도록):
 *  (a) 가로 넘침 없음  (b) 보이는 조작 요소 터치 목표 ≥ 44×44(예외 목록화)  (c) hasTouch 로 tap() 조작이 실제 명령을 보냄  (d) 콘솔·페이지 오류 0
 * 덧붙여(경고): 화면 전환 때 스크롤 위치, 입력 글꼴 16px 미만(iOS Safari 는 초점 때 확대).
 * 조작은 1인 연습 방에서 전부 tap() 으로 한다(좌석 교대 막대 포함).
 */
import { Scenario, auditOverflow, auditTouchTargets, deviceProfile, monitor, sentCommands } from '../lib/helpers.mjs';
import { mineChapter, seat, startPractice } from '../lib/flows.mjs';

export const PROFILES = [
  { qa: 'M-android-portrait', device: 'Pixel 7', label: 'Android Chrome 세로' },
  { qa: 'M-android-landscape', device: 'Pixel 7 landscape', label: 'Android Chrome 가로' },
  { qa: 'M-ipad-portrait', device: 'iPad (gen 7)', label: 'iPad 세로' },
  { qa: 'M-ipad-landscape', device: 'iPad (gen 7) landscape', label: 'iPad 가로' },
];

async function inputFonts(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('input:not([type=radio]):not([type=checkbox]):not([type=hidden]), textarea, select')]
      .filter((el) => el.getBoundingClientRect().width > 1)
      .map((el) => ({ id: el.id || el.getAttribute('data-testid') || el.tagName.toLowerCase(), px: parseFloat(getComputedStyle(el).fontSize) })),
  );
}

export async function run(env) {
  const sc = new Scenario('S4', '기기 매트릭스 (Chromium 에뮬레이션: Pixel 7·iPad gen 7 × 세로·가로)', env);
  sc.extra = { profiles: [] };
  let err = null;
  for (const prof of PROFILES) {
    const d = deviceProfile(env.devices, prof.device);
    const { name: _n, engineNote, ...opts } = d;
    const rec = {
      qa: prof.qa,
      device: prof.device,
      label: prof.label,
      viewport: opts.viewport,
      dpr: opts.deviceScaleFactor,
      isMobile: opts.isMobile,
      hasTouch: opts.hasTouch,
      userAgent: opts.userAgent,
      profileDefaultEngine: engineNote,
      engineUsed: 'chromium',
      screens: [],
      tap: [],
      errors: [],
      warnings: [],
    };
    sc.extra.profiles.push(rec);
    const ctx = await env.browser.newContext({ ...opts, locale: 'ko-KR' });
    const page = await ctx.newPage();
    const mon = monitor(page, prof.qa);
    const pages = [[prof.qa, page]];

    const audit = async (screen) => {
      await page.waitForTimeout(250);
      const scrollY = await page.evaluate(() => Math.round(window.scrollY));
      const ov = await auditOverflow(page);
      const tt = await auditTouchTargets(page);
      const fonts = await inputFonts(page);
      const smallFonts = fonts.filter((f) => f.px < 16);
      const shot = await sc.shot(page, `${prof.qa}-${screen}`);
      const r = { screen, overflow: ov, touch: tt, scrollYOnArrive: scrollY, smallInputFonts: smallFonts, screenshot: shot };
      rec.screens.push(r);
      sc.check(`${prof.qa} ${screen}: (a) 가로 넘침 없음 (scrollWidth ${ov.scrollWidth} ≤ ${ov.innerWidth})`, !ov.docOverflow && ov.offenderCount === 0, ov.offenders);
      sc.check(`${prof.qa} ${screen}: (b) 터치 목표 ≥44×44 (${tt.total}개 중 미달 ${tt.smallCount}, 예외 ${tt.exceptions.length})`, tt.smallCount === 0, tt.small, 'error');
      if (smallFonts.length) sc.check(`${prof.qa} ${screen}: 입력 글꼴 ≥16px(iOS 초점 확대 방지)`, false, smallFonts, 'warn');
      return r;
    };

    try {
      await sc.step(`${prof.qa} 로비 열기`, async () => {
        await page.goto(env.baseUrl, { waitUntil: 'networkidle' });
      }, { pages });
      await audit('lobby');

      await sc.step(`${prof.qa} (c) tap: 1인 연습 시작`, async () => {
        const before = mon.sent.filter((f) => f.msg.t === 'create').length;
        await startPractice(page, 'tap');
        const after = mon.sent.filter((f) => f.msg.t === 'create').length;
        rec.tap.push({ what: '1인 연습 시작', sentCreate: after - before });
        if (after - before < 1) throw new Error('create 를 보내지 않았다');
      }, { pages });
      await audit('past-explore');

      let traceCmds = 0;
      await mineChapter(sc, {
        pp: page,
        pm: mon,
        fp: page,
        fm: mon,
        sw: (r) => seat(page, r, 'tap'),
        route: 'A',
        how: 'tap',
        shots: false,
        afterPlace: async () => {
          traceCmds = sentCommands(mon, 'makeTrace').length;
          rec.tap.push({ what: '흔적·이동·받침대(tap)', commands: sentCommands(mon).length });
        },
        onReview: async () => {
          await audit('future-review');
        },
        afterReveal: async () => {
          await audit('past-trial');
        },
      });
      sc.check(`${prof.qa} (c) tap 으로 보낸 명령이 서버에서 커밋됨(흔적 ${traceCmds}회 포함)`, traceCmds >= 1, { traceCmds });
      const committed = mon.received.filter((f) => f.msg.t === 'receipt' && f.msg.receipt?.status === 'committed').length;
      rec.tap.push({ what: '1장 전체(tap)', commandsSent: sentCommands(mon).length, committed });
      await audit('catalog');
      rec.catalogScrollY = rec.screens.at(-1).scrollYOnArrive;
    } catch (e) {
      err = err ?? e;
      rec.failed = String(e?.message ?? e).slice(0, 300);
    } finally {
      rec.errors = [...mon.consoleErrors.map((x) => `console: ${x}`), ...mon.pageErrors.map((x) => `page: ${x}`)];
      sc.check(`${prof.qa} (d) 콘솔·페이지 오류 0`, rec.errors.length === 0, rec.errors.slice(0, 10));
      const scrolled = rec.screens.filter((s) => s.screen !== 'lobby' && s.screen !== 'future-review' && s.screen !== 'past-trial' && s.scrollYOnArrive > 0);
      if (scrolled.length)
        sc.check(`${prof.qa} 화면 전환 때 맨 위에서 시작`, false, scrolled.map((s) => `${s.screen}: scrollY ${s.scrollYOnArrive}`), 'warn');
      await ctx.close().catch(() => {});
    }
  }
  return sc.finish(err);
}
