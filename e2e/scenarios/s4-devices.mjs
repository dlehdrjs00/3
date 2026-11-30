/**
 * S4 기기 매트릭스 — Chromium 에뮬레이션(실기기 아님).
 *  Pixel 7 세로·가로 (Android Chrome UA), iPad (gen 7) 세로·가로 (iPad Safari UA 이지만 엔진은 Chromium → Safari 엔진 미검증)
 * 화면마다(로비 / 과거 탐색 / 과거 시험 / 미래 심사 / 도록):
 *  (a) 가로 넘침 없음  (b) 보이는 조작 요소 터치 목표 ≥ 44×44(예외 목록화)  (c) hasTouch 로 tap() 조작이 실제 명령을 보냄  (d) 콘솔·페이지 오류 0
 *  (e) [E2E-5] 버튼 글자가 낱말 중간에서 줄바꿈되지 않음
 * 화면 전환: [E2E-1] 과거 탐색·도록은 맨 위(scrollY 0)에서 시작. [E2E-7] 높이 ≤480 이면 상단 막대 고정 해제, 넓고 높으면 sticky+scroll-padding.
 * 새 배치: 과거 탐색 화면의 첫 행동 버튼 위치(연습 — 위쪽 연습 안내 포함, 관찰).
 * [LAND-1](4차): 가로 화면 연습 첫 행동 버튼 top/화면 높이 — 휴대폰 가로 ≤1.2화면, iPad 가로 ≤1.0화면.
 * [LAND-FIT](5차, 결정 7): 휴대폰 가로(863×360, 같은 컨텍스트에서 뷰포트만 바꾼 844×390)에서 그 버튼이 첫 화면 안에 완전히
 *   (bottom ≤ 화면 높이) — 4차까지 '[새 배치]' 관찰(warn)이던 것을 회귀 점검(error)으로 올렸다. 다른 프로필의 '[새 배치]'는 관찰 그대로.
 * 회전(세로 프로필만): 미래 논문 작성(원문·제목·인용·같은 DOM·초점)과 과거 되감기 확인 대화가 세로→가로→세로 회전 뒤에도 남는가.
 *   [R3-CLIENT-ROTATE-MOVE-FOCUS](4차): 과거 이동 버튼에 초점 → 가로 → 세로 뒤 초점 요소가 같은 data-testid.
 *   [D7-ROTATE-REVEAL](6차, 결정 D7): 같은 단계에서 그 이동 버튼이 회전 전·가로·세로 복귀 모두 화면 안(스크롤이 멈춘 뒤 잰다).
 *   [JUMP-ROTATE](5차, 결정 9 — R4-CLIENT-JUMPNAV-ROTATE-FOCUS 회귀 점검): 좁은 배치 전용 빠른 이동(JumpNav) 첫 링크에 초점 →
 *   가로(넓은 배치라 빠른 이동이 사라짐) → 세로. 과거·미래 화면 모두, Pixel 7 세로 프로필에서 두 쌍(412×839 ↔ 863×360,
 *   뷰포트만 바꾼 390×844 ↔ 844×390).
 * [FAV-1](4차): 로비 <head> 의 아이콘 링크(data: SVG)가 있고 그려진다.
 * 덧붙여(경고): 입력 글꼴 16px 미만(iOS Safari 는 초점 때 확대).
 * 조작은 1인 연습 방에서 전부 tap() 으로 한다(좌석 교대 막대 포함).
 */
import {
  Scenario,
  activeKey,
  auditMidWordBreaks,
  auditOverflow,
  auditTouchTargets,
  consoleErrorsCheck,
  deviceProfile,
  faviconLinkInfo,
  firstActionInfo,
  monitor,
  scrollTop,
  sentCommands,
  topbarInfo,
} from '../lib/helpers.mjs';
import { mineChapter, seat, startPractice } from '../lib/flows.mjs';

/**
 * [LAND-1] 가로 화면 연습 과거 탐색의 첫 행동 버튼 목표(화면 수 = 버튼 top / 화면 높이).
 * 3차 관측: Pixel 7 가로 2.29, iPad 가로 1.22. 4차 목표(팀장 지시): 휴대폰 가로 ≤1.2, iPad 가로 ≤1.0.
 * 결과에 맞춰 느슨하게 바꾸지 않는다 — 목표를 못 지키면 이 점검을 warn 으로 두고 보고한다.
 */
export const LAND1_TARGET = { 'M-android-landscape': 1.2, 'M-ipad-landscape': 1.0 };

/**
 * [LAND-FIT](5차, 결정 7): 연습 과거 탐색의 첫 행동 버튼이 첫 화면 안에 완전히 들어와야(bottom ≤ 화면 높이) 하는 휴대폰 가로 뷰포트.
 * 첫 값은 프로필 자신의 뷰포트(Pixel 7 가로), 나머지는 같은 컨텍스트에서 setViewportSize 로 크기만 바꿔 잰다(844×390 = iPhone 13 가로 크기).
 * 4차 관측: 둘 다 top 399·bottom 443px(밖). 5차 client5 수정 뒤 목표를 맞췄으므로 error 로 둔다 —
 * 다시 밖으로 밀리면 이 값을 느슨하게 바꾸지 말고 보고한다.
 */
export const LAND_FIT_VIEWPORTS = {
  'M-android-landscape': [
    { width: 863, height: 360 },
    { width: 844, height: 390 },
  ],
};

/** 세로 프로필의 회전 대상(같은 기기의 가로 프로필 뷰포트) */
const ROTATE_TO = {
  'M-android-portrait': { width: 863, height: 360 },
  'M-ipad-portrait': { width: 1080, height: 810 },
};

/**
 * [JUMP-ROTATE](5차, 결정 9): 빠른 이동 회전 초점을 잴 (세로, 가로) 뷰포트 쌍. 좁은 배치(<768px)에서 시작하는 세로 프로필만
 * (iPad 세로 810px 는 넓은 배치라 빠른 이동을 그리지 않는다). 첫 쌍은 Pixel 7 자신의 회전, 둘째 쌍은 뷰포트만 바꾼 390×844 ↔ 844×390.
 */
export const JUMP_ROTATE = {
  'M-android-portrait': [
    [
      { width: 412, height: 839 },
      { width: 863, height: 360 },
    ],
    [
      { width: 390, height: 844 },
      { width: 844, height: 390 },
    ],
  ],
};

/**
 * 화면별 빠른 이동 testid 와 기대 복귀 대상(화면 제목 h1 의 id — JumpNav 의 data-focus-fallback).
 * 소스: apps/client/src/screens/PastScreen.tsx `fallback="past-chapter-title"`, FutureScreen.tsx `fallback="fx-chapter-title"`.
 * 일부러 글자로 적어 둔다 — 제목 id 나 대체 초점 규칙이 바뀌면 E2E 가 알린다.
 */
export const JUMP_NAV = {
  past: { label: '과거', nav: 'past-jump', title: 'past-chapter-title' },
  future: { label: '미래', nav: 'future-jump', title: 'fx-chapter-title' },
};

async function settle(page, ms = 400) {
  await page.waitForTimeout(ms);
}

/**
 * [D7-ROTATE-REVEAL](6차, 결정 D7): 초점 요소의 화면 위치. 부드러운 스크롤이 끝나도록 같은 값이 세 번 이어질 때까지(120ms 간격, 최대 3초) 기다린다.
 * 호출 전 settle(400) 에 더해 400ms 를 먼저 기다린다(창 크기 변화 뒤 800ms 부터 잰다).
 * inView: 위·아래가 창 안(1px 여유).
 */
async function focusSight(page) {
  // 배치 값이 그대로인 회전은 창 크기 변화가 가라앉은 뒤(keepFocus SIGHT_SETTLE_MS 500 + 50ms) 보이게 하므로 그 뒤부터 잰다
  await page.waitForTimeout(400);
  let last = null;
  let same = 0;
  for (let i = 0; i < 25; i++) {
    const cur = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const r = el.getBoundingClientRect();
      return { top: Math.round(r.top), bottom: Math.round(r.bottom), vh: window.innerHeight, scrollY: Math.round(window.scrollY) };
    });
    if (!cur) return { found: false, inView: false };
    if (last && cur.top === last.top && cur.scrollY === last.scrollY) same++;
    else same = 0;
    last = cur;
    if (same >= 2) break;
    await page.waitForTimeout(120);
  }
  return { found: true, ...last, inView: last.top >= -1 && last.bottom <= last.vh + 1 };
}

/** 초점 요소와 빠른 이동의 상태(회전 초점 점검용) */
async function jumpFocusState(page, nav) {
  return page.evaluate((nav) => {
    const el = document.activeElement;
    const navEl = document.querySelector(`[data-testid="${nav}"]`);
    const real = el && el !== document.body && el !== document.documentElement ? el : null;
    return {
      tag: real ? real.tagName.toLowerCase() : 'body',
      id: real?.id || null,
      inNav: !!real && !!navEl && navEl.contains(real),
      text: real ? (real.getAttribute('aria-label') || real.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30) : '',
      navPresent: !!navEl,
      fallback: navEl?.getAttribute('data-focus-fallback') ?? null,
      vw: window.innerWidth,
      vh: window.innerHeight,
    };
  }, nav);
}

/**
 * [JUMP-ROTATE] 빠른 이동 첫 링크에 초점 → 가로 → 세로. 쌍마다 단계 하나·점검 하나. 끝나면 프로필 뷰포트로 되돌린다.
 * 기대: 가로에서 빠른 이동이 사라지고 초점이 화면 제목(id)으로, 세로로 되돌리면 빠른 이동은 다시 그려지되 초점은 그 제목에 남는다
 * (빠른 이동 링크로 되돌아가지 않는다 — keepFocus 의 정의된 복귀 대상). body 로 빠지면 실패.
 */
async function jumpRotate(sc, page, rec, prof, which, baseViewport, pages) {
  const pairs = JUMP_ROTATE[prof.qa];
  if (!pairs) return;
  const { label, nav, title } = JUMP_NAV[which];
  const out = [];
  try {
    for (const [portrait, landscape] of pairs) {
      const ps = `${portrait.width}×${portrait.height}`;
      const ls = `${landscape.width}×${landscape.height}`;
      await sc.step(`${prof.qa} 회전: ${label} 빠른 이동 첫 링크에 초점 → ${ls} → ${ps} [JUMP-ROTATE]`, async () => {
        await page.setViewportSize(portrait);
        await settle(page);
        const link = page.locator(`[data-testid="${nav}"] a`).first();
        if (!(await link.count())) throw new Error(`${ps} 에 빠른 이동(${nav}) 링크가 없다`);
        await link.focus();
        const before = await jumpFocusState(page, nav);
        await page.setViewportSize(landscape);
        await settle(page);
        const mid = await jumpFocusState(page, nav);
        await page.setViewportSize(portrait);
        await settle(page);
        const after = await jumpFocusState(page, nav);
        const r = { screen: which, portrait: ps, landscape: ls, expect: title, before, mid, after };
        out.push(r);
        const desc = (s) => (s.id ? `#${s.id}` : s.inNav ? `빠른 이동 ${s.tag}` : s.tag);
        sc.check(
          `${prof.qa} [JUMP-ROTATE] ${label} 빠른 이동 '${before.text}' 초점 → ${ls}: ${desc(mid)}(빠른 이동 ${mid.navPresent ? '있음' : '없음'}) → ${ps}: ${desc(after)}(빠른 이동 ${after.navPresent ? '다시 그려짐' : '없음'}), 기대 #${title}`,
          before.inNav && before.tag === 'a' && !mid.navPresent && mid.id === title && after.navPresent && after.id === title,
          r,
        );
        return `${desc(before)} → ${desc(mid)} → ${desc(after)}`;
      }, { pages });
    }
  } finally {
    rec.rotation = { ...(rec.rotation ?? {}), [`jump-${which}`]: out };
    await page.setViewportSize(baseViewport);
    await settle(page);
  }
}

/** 미래 논문 작성 칸 상태(값·같은 DOM 표식·초점·인용 체크) */
async function composerState(page) {
  return page.evaluate(() => {
    const raw = document.querySelector('#fx-raw');
    const title = document.querySelector('#fx-title');
    const boxes = [...document.querySelectorAll('.fx-evidence input[type=checkbox], [aria-label*="증거 보드"] input[type=checkbox]')];
    return {
      raw: raw?.value ?? null,
      title: title?.value ?? null,
      sameNode: !!raw && raw.__e2eMark === 'rot',
      focused: document.activeElement === raw,
      selStart: raw?.selectionStart ?? null,
      cited: boxes.map((b) => b.checked),
      wide: window.matchMedia('(min-width: 768px)').matches,
      vw: window.innerWidth,
    };
  });
}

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
      const mw = await auditMidWordBreaks(page);
      const fonts = await inputFonts(page);
      const smallFonts = fonts.filter((f) => f.px < 16);
      const shot = await sc.shot(page, `${prof.qa}-${screen}`);
      const r = { screen, overflow: ov, touch: tt, midWord: mw, scrollYOnArrive: scrollY, smallInputFonts: smallFonts, screenshot: shot };
      rec.screens.push(r);
      sc.check(`${prof.qa} ${screen}: (a) 가로 넘침 없음 (scrollWidth ${ov.scrollWidth} ≤ ${ov.innerWidth})`, !ov.docOverflow && ov.offenderCount === 0, ov.offenders);
      sc.check(`${prof.qa} ${screen}: (b) 터치 목표 ≥44×44 (${tt.total}개 중 미달 ${tt.smallCount}, 예외 ${tt.exceptions.length})`, tt.smallCount === 0, tt.small, 'error');
      sc.check(`${prof.qa} ${screen}: (e) [E2E-5] 버튼 ${mw.checked}개 낱말 중간 줄바꿈 ${mw.count}곳`, mw.count === 0, mw.breaks);
      if (smallFonts.length) sc.check(`${prof.qa} ${screen}: 입력 글꼴 ≥16px(iOS 초점 확대 방지)`, false, smallFonts, 'warn');
      return r;
    };
    const portraitRotate = ROTATE_TO[prof.qa];
    const baseViewport = opts.viewport;

    try {
      await sc.step(`${prof.qa} 로비 열기`, async () => {
        await page.goto(env.baseUrl, { waitUntil: 'networkidle' });
      }, { pages });
      await audit('lobby');
      {
        const fi = await faviconLinkInfo(page);
        rec.faviconLink = fi;
        sc.check(
          `${prof.qa} [FAV-1] 로비 <head> 아이콘 링크 ${fi.count}개 (${fi.scheme ?? '-'}…, 외부 파일 ${fi.external ? '있음' : '없음'}, 그려진 크기 ${fi.w ?? 0}×${fi.h ?? 0})`,
          fi.count >= 1 && fi.external === false && /^data:image\/svg\+xml/.test(fi.scheme ?? '') && fi.w > 0 && fi.h > 0,
          fi,
        );
      }

      await sc.step(`${prof.qa} (c) tap: 1인 연습 시작`, async () => {
        const before = mon.sent.filter((f) => f.msg.t === 'create').length;
        await startPractice(page, 'tap');
        const after = mon.sent.filter((f) => f.msg.t === 'create').length;
        rec.tap.push({ what: '1인 연습 시작', sentCreate: after - before });
        if (after - before < 1) throw new Error('create 를 보내지 않았다');
      }, { pages });
      await audit('past-explore');
      {
        const r = rec.screens.at(-1);
        sc.check(`${prof.qa} [E2E-1] 로비 → 과거 화면이 맨 위에서 시작 (scrollY ${r.scrollYOnArrive})`, r.scrollYOnArrive === 0, { scrollY: r.scrollYOnArrive });
        // [E2E-7] 상단 막대: 높이 ≤480 이면 static(내리면 사라짐), 폭 ≥641·높이 ≥481 이면 sticky + scroll-padding-top
        const tb = await topbarInfo(page);
        rec.topbar = tb;
        const vp = opts.viewport;
        const expect = vp.height <= 480 ? 'static' : vp.width >= 641 ? 'sticky' : 'static';
        const ok =
          tb &&
          tb.position === expect &&
          (expect === 'sticky' ? tb.visibleAfterScroll && parseFloat(tb.scrollPaddingTop) >= tb.height : !(tb.scrolledBy > tb.height && tb.visibleAfterScroll));
        sc.check(
          `${prof.qa} [E2E-7] 상단 막대 ${tb?.position}(기대 ${expect}) 높이 ${tb?.height}px=${tb?.ratio}화면, 400px 내린 뒤 ${tb?.visibleAfterScroll ? '보임' : '사라짐'}, scroll-padding-top ${tb?.scrollPaddingTop}`,
          ok,
          tb,
        );
        // 좁은 화면 '바로 가기'(past-jump): '지도' 링크를 tap → 지도 패널이 화면 안으로 오고 초점도 옮겨진다
        const jump = page.locator('[data-testid="past-jump"]');
        if (await jump.count()) {
          await jump.getByRole('link', { name: /지도/ }).first().tap();
          // 부드러운 스크롤이 멈출 때까지(위치가 세 번 연속 같을 때까지) 기다린다
          const readJ = () =>
            page.evaluate(() => {
              const el = document.getElementById('past-mapcard');
              const r = el?.getBoundingClientRect();
              return { exists: !!el, top: r ? Math.round(r.top) : null, vh: window.innerHeight, focused: document.activeElement === el, scrollY: Math.round(window.scrollY) };
            });
          let j = await readJ();
          for (let i = 0, still = 0; i < 40 && still < 3; i++) {
            await page.waitForTimeout(100);
            const nj = await readJ();
            still = nj.top === j.top ? still + 1 : 0;
            j = nj;
          }
          rec.jumpNav = j;
          sc.check(`${prof.qa} 바로 가기 '지도' tap → 지도 패널이 화면 안(top ${j.top}px)·초점 이동`, j.exists && j.top !== null && j.top >= -2 && j.top < j.vh / 2 && j.focused, j);
        }
        // 새 배치: 연습(위쪽 연습 안내 포함)에서 첫 행동 버튼 위치 — 관찰(warn).
        // 휴대폰 가로(LAND_FIT_VIEWPORTS)는 5차 결정 7 로 회귀 점검(error) [LAND-FIT] — 프로필 뷰포트 + 크기만 바꾼 뷰포트.
        await scrollTop(page);
        const fa = await firstActionInfo(page);
        rec.firstAction = fa;
        const fit = LAND_FIT_VIEWPORTS[prof.qa];
        sc.check(
          `${prof.qa} ${fit ? '[LAND-FIT]' : '[새 배치]'} 연습 과거 탐색: 첫 행동 버튼 top ${fa.top}px·bottom ${fa.bottom}px ≤ 화면 ${fa.vh}px (${fa.screens}화면, 칸 순서 ${fa.slots?.join('→')})`,
          fa.found && fa.bottom <= fa.vh,
          fa,
          fit ? 'error' : 'warn',
        );
        if (fit) {
          rec.landFit = [{ viewport: `${fa.vw}×${fa.vh}`, top: fa.top, bottom: fa.bottom, vh: fa.vh, screens: fa.screens, label: fa.label }];
          for (const vp of fit.slice(1)) {
            await page.setViewportSize(vp);
            await settle(page);
            await scrollTop(page);
            const fb = await firstActionInfo(page);
            rec.landFit.push({ viewport: `${fb.vw}×${fb.vh}`, top: fb.top, bottom: fb.bottom, vh: fb.vh, screens: fb.screens, label: fb.label });
            const ov = await auditOverflow(page);
            sc.check(
              `${prof.qa} [LAND-FIT] 뷰포트만 ${vp.width}×${vp.height}: 첫 행동 버튼 top ${fb.top}px·bottom ${fb.bottom}px ≤ 화면 ${fb.vh}px (${fb.screens}화면, 가로 넘침 ${ov.docOverflow || ov.offenderCount ? '있음' : '없음'})`,
              fb.found && fb.bottom <= fb.vh && !ov.docOverflow && ov.offenderCount === 0,
              { ...fb, overflow: { scrollWidth: ov.scrollWidth, offenders: ov.offenders } },
            );
          }
          await page.setViewportSize(baseViewport);
          await settle(page);
          await scrollTop(page);
        }
        const land = LAND1_TARGET[prof.qa];
        if (land !== undefined) {
          sc.check(
            `${prof.qa} [LAND-1] 연습 첫 행동 버튼 ≤${land}화면 (top ${fa.top}px / ${fa.vh}px = ${fa.screens}화면, 3차 ${prof.qa === 'M-android-landscape' ? '2.29' : '1.22'})`,
            fa.found && fa.screens <= land,
            fa,
          );
        }
      }

      if (portraitRotate) {
        // R3-CLIENT-ROTATE-MOVE-FOCUS: 회전으로 배치(좁은↔넓은)가 바뀌어 이동 버튼이 다시 그려져도 같은 이동 버튼에 초점이 남는다
        await sc.step(`${prof.qa} 회전: 과거 이동 버튼에 초점 → 가로 → 세로 (R3-CLIENT-ROTATE-MOVE-FOCUS)`, async () => {
          await scrollTop(page);
          const tid = await page.evaluate(() => {
            const el = [...document.querySelectorAll('[data-testid^="past-move-"]')].find((b) => {
              const r = b.getBoundingClientRect();
              return r.width > 2 && r.height > 2 && getComputedStyle(b).visibility !== 'hidden';
            });
            if (!el) return null;
            el.focus();
            return el.getAttribute('data-testid');
          });
          if (!tid) throw new Error('보이는 이동 버튼(past-move-*)이 없다');
          const before = await activeKey(page);
          const s0 = await focusSight(page);
          const layoutOf = () => page.evaluate(() => [...(document.querySelector('.past-grid')?.classList ?? [])].filter((c) => c.startsWith('is-')).join(' ') || 'narrow');
          const l0 = await layoutOf();
          await page.setViewportSize(portraitRotate);
          await settle(page);
          const mid = await activeKey(page);
          const s1 = await focusSight(page);
          const l1 = await layoutOf();
          await page.setViewportSize(baseViewport);
          await settle(page);
          const after = await activeKey(page);
          const s2 = await focusSight(page);
          const l2 = await layoutOf();
          rec.rotation = { ...(rec.rotation ?? {}), moveFocus: { testid: tid, before, mid, after, layouts: [l0, l1, l2], sight: [s0, s1, s2] } };
          sc.check(
            `${prof.qa} [R3-CLIENT-ROTATE-MOVE-FOCUS] 회전 뒤 초점이 같은 이동 버튼 ${tid} (가로 ${mid.testid ?? mid.tag} · 세로 복귀 ${after.testid ?? after.tag}; 배치 ${l0} → ${l1} → ${l2})`,
            before.testid === tid && mid.testid === tid && after.testid === tid,
            { before, mid, after },
          );
          // [D7-ROTATE-REVEAL](6차, 결정 D7): 회전 전에 보이던 초점 요소는 회전 뒤에도 화면 안(밖이면 keepFocus 가 보이는 곳으로 스크롤)
          const where = (s) => (s.found ? `${s.top}/${s.bottom} ≤ ${s.vh}${s.inView ? '' : ' 밖'}` : '초점 없음');
          sc.check(
            `${prof.qa} [D7-ROTATE-REVEAL] 회전 뒤 초점 이동 버튼이 화면 안 (세로 ${where(s0)} → 가로 ${where(s1)} → 세로 복귀 ${where(s2)})`,
            s0.inView && s1.inView && s2.inView,
            { s0, s1, s2 },
          );
          return `${tid}: ${before.testid} → ${mid.testid ?? mid.tag} → ${after.testid ?? after.tag}`;
        }, { pages });
        // [JUMP-ROTATE] 과거 화면 빠른 이동(좁은 배치에서 시작하는 세로 프로필만)
        await jumpRotate(sc, page, rec, prof, 'past', baseViewport, pages);
        await scrollTop(page);
      }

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
        afterWrite: portraitRotate
          ? async () => {
              await sc.step(`${prof.qa} 회전: 미래 논문 작성(원문·제목·인용 1개·초점) → 가로 → 세로`, async () => {
                // 인용 하나를 미리 체크하고, 원문 칸에 초점·표식을 둔다
                const firstBox = page.locator('.fx-evidence input[type=checkbox]').first();
                if (await firstBox.count()) await firstBox.locator('xpath=ancestor::label[1]').tap();
                await page.locator('#fx-raw').evaluate((el) => {
                  el.__e2eMark = 'rot';
                  el.focus();
                  el.setSelectionRange(5, 5);
                });
                const before = await composerState(page);
                await page.setViewportSize(portraitRotate);
                await settle(page);
                const mid = await composerState(page);
                await sc.shot(page, `${prof.qa}-rotated-future`);
                await page.setViewportSize(baseViewport);
                await settle(page);
                const after = await composerState(page);
                rec.rotation = { ...(rec.rotation ?? {}), future: { before, mid, after } };
                const same = (a) => a.raw === before.raw && a.title === before.title && JSON.stringify(a.cited) === JSON.stringify(before.cited);
                sc.check(
                  `${prof.qa} 회전: 미래 원문·제목·인용(${before.cited.filter(Boolean).length}개) 보존 (가로 ${mid.vw}px wide=${mid.wide} · 세로 복귀 ${after.vw}px)`,
                  before.raw && same(mid) && same(after) && before.cited.some(Boolean),
                  { before, mid, after },
                );
                sc.check(`${prof.qa} 회전: 원문 칸이 같은 DOM(다시 만들어지지 않음)·초점 유지`, mid.sameNode && after.sameNode && mid.focused && after.focused, {
                  mid: { sameNode: mid.sameNode, focused: mid.focused, selStart: mid.selStart },
                  after: { sameNode: after.sameNode, focused: after.focused, selStart: after.selStart },
                });
                return `가로 ${portraitRotate.width}×${portraitRotate.height} 왕복`;
              }, { pages });
              // [JUMP-ROTATE] 미래 화면 빠른 이동(작성 칸 회전 뒤, 같은 미래 화면에서)
              await jumpRotate(sc, page, rec, prof, 'future', baseViewport, pages);
            }
          : undefined,
        onReview: async () => {
          await audit('future-review');
        },
        afterReveal: async () => {
          await audit('past-trial');
          if (!portraitRotate) return;
          await sc.step(`${prof.qa} 회전: 과거 되감기 확인 대화(<dialog>) 연 채 가로 → 세로 → 취소`, async () => {
            const reset = page.locator('[data-testid="past-action-resetTrial"]');
            if (!(await reset.count())) return '되감기 행동 없음(건너뜀)';
            await page.locator('#past-actions').evaluate((el) => {
              el.__e2eMark = 'rot';
            });
            const resetsBefore = sentCommands(mon, 'resetTrial').length;
            await reset.first().scrollIntoViewIfNeeded();
            await reset.first().tap();
            await page.locator('dialog[open]').first().waitFor({ state: 'visible', timeout: 4000 });
            const dlgState = () =>
              page.evaluate(() => {
                const d = document.querySelector('dialog[open]');
                const pa = document.querySelector('#past-actions');
                return {
                  open: !!d,
                  title: d?.querySelector('h2, h3, [id]')?.textContent?.trim()?.slice(0, 40) ?? null,
                  focusInside: !!d && d.contains(document.activeElement),
                  panelSameNode: !!pa && pa.__e2eMark === 'rot',
                  vw: window.innerWidth,
                };
              });
            const before = await dlgState();
            await page.setViewportSize(portraitRotate);
            await settle(page);
            const mid = await dlgState();
            await sc.shot(page, `${prof.qa}-rotated-past-dialog`);
            await page.setViewportSize(baseViewport);
            await settle(page);
            const after = await dlgState();
            rec.rotation = { ...(rec.rotation ?? {}), pastDialog: { before, mid, after } };
            sc.check(`${prof.qa} 회전: 되감기 확인 대화가 열린 채 남고 초점이 대화 안`, before.open && mid.open && after.open && mid.focusInside && after.focusInside, { before, mid, after });
            sc.check(`${prof.qa} 회전: 과거 행동 패널이 같은 DOM(다시 만들어지지 않음)`, mid.panelSameNode && after.panelSameNode, { mid: mid.panelSameNode, after: after.panelSameNode });
            await page.locator('[data-testid="confirm-cancel"]').first().tap();
            await page.waitForTimeout(200);
            const closed = (await page.locator('dialog[open]').count()) === 0;
            const resetsAfter = sentCommands(mon, 'resetTrial').length;
            sc.check(`${prof.qa} 회전 뒤 '취소': 대화 닫힘·되감기 명령 안 보냄`, closed && resetsAfter === resetsBefore, { closed, resetsBefore, resetsAfter });
            return '대화 유지 확인';
          }, { pages });
        },
      });
      sc.check(`${prof.qa} (c) tap 으로 보낸 명령이 서버에서 커밋됨(흔적 ${traceCmds}회 포함)`, traceCmds >= 1, { traceCmds });
      const committed = mon.received.filter((f) => f.msg.t === 'receipt' && f.msg.receipt?.status === 'committed').length;
      rec.tap.push({ what: '1장 전체(tap)', commandsSent: sentCommands(mon).length, committed });
      await audit('catalog');
      rec.catalogScrollY = rec.screens.at(-1).scrollYOnArrive;
      sc.check(`${prof.qa} [E2E-1] 관문 → 도록이 맨 위(표지)에서 시작 (scrollY ${rec.catalogScrollY})`, rec.catalogScrollY === 0, { scrollY: rec.catalogScrollY });
    } catch (e) {
      err = err ?? e;
      rec.failed = String(e?.message ?? e).slice(0, 300);
    } finally {
      const ce = consoleErrorsCheck(sc, [mon], `${prof.qa} (d) 콘솔·페이지 오류 0`);
      rec.errors = [...ce.errs, ...ce.bad];
      rec.faviconRequests = ce.fav.length;
      await ctx.close().catch(() => {});
    }
  }
  return sc.finish(err);
}
