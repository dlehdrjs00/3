/**
 * S4 기기 매트릭스 — 브라우저 에뮬레이션(실기기 아님). 기본 Chromium, --engine webkit 이면 WebKit.
 *  Pixel 7 세로·가로 (Android Chrome UA), iPad (gen 7) 세로·가로 (iPad Safari UA — 기본 실행의 엔진은 Chromium 이라 Safari 엔진은 --engine webkit 실행에서만 본다)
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
 *   [D7-NO-DRAG](7차, R6-D7-STALE-FOCUS-SCROLL-JUMP 회귀 점검): 이동 버튼에 초점 → 문서 끝으로 스크롤해 그 버튼을 화면 밖으로 →
 *   (전제: 회전 전에 정말 화면 밖(NO_DRAG_MARGIN_PX 이상)·초점 그대로인지 먼저 단언. 이동 버튼으로 못 만들면 행동 버튼 → 지도 칸 →
 *   그 밖의 testid 조작 순으로 바꿔 보고,
 *   그래도 못 만들면 건너뜀으로 사유 기록) → 가로 → 세로. 각 회전이 가라앉은 뒤 scrollIntoView 호출 0(addInitScript 로
 *   Element.prototype.scrollIntoView 호출을 센다)·초점이 같은 조작(testid+payload)·scrollY 가 초점 없는 대조 회전과 같음
 *   (대조 무효면 그 조작이 여전히 화면 밖 — 아래 8차 d7anchor).
 *   배치가 바뀌는 회전(Pixel 7 412×839 ↔ 863×360)과 배치가 그대로인 회전(iPad 810×1080 ↔ 1080×810) 둘 다.
 *   8차(webkit8): '여전히 화면 밖'은 '초점 때문에 끌려가지 않았다'의 대리 지표일 뿐이다. Playwright WebKit 26.6 은 초점이 있든 없든
 *   회전 뒤 같은 scrollY 로 가서(탐침: 초점 있음·없음 모두 863×360 1363 → 412×839 884) 그 조작이 배치 때문에 화면에 들어온다.
 *   8차 d7anchor(R8-D7-NODRAG-ASYMMETRIC-CHROMIUM-SHIFT): 거꾸로 Chromium 158 은 '화면 밖'인데도 끌려갔다 — Pixel 7 과거 탐색
 *   past-move-furnace 초점, 문서 끝 scrollY 2212·버튼 top -1252 에서 초점 회전 2212 → 986 → 1290(scrollIntoView 0회·문서 높이 같음),
 *   초점 없는 대조 2212 → 1370 → 2212. 읽던 자리가 922px 버튼 쪽으로 옮겨졌지만 버튼 top -330(아직 밖)이라 엄격 조건이 놓쳤다.
 *   원인: 회전 한 번에 넓은·낮은 미디어 쿼리 change 가 따로 와 사건 사이에 중간 배치(넓지만 낮지 않음) 렌더가 끼었고, 그 렌더에서
 *   keepFocus 가 다시 만든 버튼에 focus() 를 불러 Chromium 이 레이아웃을 강제로 계산 → 스크롤 앵커링이 중간 배치 기준으로 옮김
 *   (초점이 없으면 이 강제 계산이 없다. 초점 없이도 DOM 변경 직후 강제 레이아웃을 넣으면 똑같이 986 → 1296 으로 옮겨진다).
 *   앱 수정(apps/client/src/screens/past/useMedia.ts MediaHub: 어느 쿼리가 바뀌든 모두 다시 읽어 한 렌더로) 뒤 두 엔진 모두 초점·대조가 같다.
 *   그래서 판정은 대칭이다: 초점 회전마다 같은 출발점(같은 scrollY·문서 높이·뷰포트)에서 초점 없이 같은 회전을 한 번 더 해(대조 회전)
 *   **모든 단계**의 scrollY 가 대조와 ±1px 안일 때만 통과(noDragVerdict). scrollIntoView 0·같은 조작 초점 조건은 그대로 필수.
 *   8차 d7ctl(R8B-D7-INVALID-CONTROL-STRICT-PASS): 대조가 출발점을 못 맞추거나 초점이 남거나 scrollIntoView 가 불리면(무효) 같은 출발
 *   scrollY 로 다시 맞춰 대조를 다시 한다(최대 NO_DRAG_CONTROL_ATTEMPTS 회, 시도마다 대기 시간은 같다). 그래도 무효면 '통과'로 닫지 않는다 —
 *   엄격 조건(두 단계 모두 화면 밖)이 깨졌으면 실패, 엄격 조건만 맞으면 '판정 불가'로 핵심 흐름 건너뜀(종료 코드 4). 엄격 조건은 화면 밖에
 *   머무는 끌림을 놓친다(review8b 변이 dist-dragdoc: 끌림 + resize 마다 문서 끝 1px — 대조가 늘 무효라 예전엔 두 프로필 모두 헛통과).
 *   8차 patch8c(R8C-D7-STALE-MEMORY-CONTROL-HOLLOW-PASS): 같은 페이지 대조는 blur 만 한다 — 끌림 원인이 blur 뒤에도 남으면(마지막 초점
 *   조작의 열쇠를 기억했다가 resize 때 그쪽으로 scrollBy) 대조도 똑같이 끌려 '대조와 같음'이 헛통과였다(review8c 변이 dist-stale).
 *   그래서 같은 화면을 새 컨텍스트에서 새로 열어(과거 조작에 초점 이력 없음 — focusin 기록으로 확인) 같은 출발점에서 대조를 한 번 더 하고
 *   (noDragFreshControl), 두 대조 모두 유효하고 모든 단계에서 둘 다와 같을 때만 통과다. 하나라도 무효면 위 d7ctl 규칙(실패 또는 판정 불가).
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
  nextFrames,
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
 * [D7-NO-DRAG] 회전 뒤 가라앉기를 기다리는 시간(ms). 클라이언트는 창 크기 변화가 가라앉은 뒤(keepFocus SIGHT_SETTLE_MS 500 + 50ms)
 * 두 프레임 뒤에 보이게 스크롤할지 정한다 — 그 뒤에 부드러운 스크롤이 시작될 여유까지 넉넉히 둔다.
 */
export const NO_DRAG_SETTLE_MS = 1300;

/**
 * [D7-NO-DRAG] 전제의 여유(px): 회전 전에 초점 조작이 화면 밖으로 이만큼 이상 떨어져 있어야 한다. 몇 px 만 밖이면 회전에 따른
 * 자연스러운 재배치(스크롤 위치 고정·문서 높이 변화)만으로 다시 걸쳐 보여 '끌려감'과 가를 수 없다(첫 시도: iPad 7px 밖 → 회전 뒤 14px 걸침, scrollIntoView 0회).
 */
export const NO_DRAG_MARGIN_PX = 120;

/**
 * [D7-NO-DRAG] 컨텍스트마다 Element.prototype.scrollIntoView 호출을 센다(원래 함수는 그대로 부른다).
 * 8차 patch8c: 부드러운(behavior 'smooth') 호출은 비우지 않는 누계 window.__e2eSmoothSiv 에도 센다 — Playwright WebKit 26.6 은 부드러운
 * 스크롤을 한 번이라도 한 문서에서는 그 뒤 창 크기 변화 때 스크롤 앵커링 보정을 하지 않는다(탐침: iPad 871 → 가로 871, 한 번도 안 한
 * 새 문서는 871 → 794 — 지도 높이 490→413 만큼). 새 컨텍스트 대조는 이 이력을 본 페이지와 같게 맞춘다(noDragFreshControl).
 */
function countScrollIntoView() {
  const proto = Element.prototype;
  if (proto.__e2eSivWrapped) return;
  const orig = proto.scrollIntoView;
  window.__e2eSiv = [];
  window.__e2eSmoothSiv = 0;
  proto.scrollIntoView = function (...args) {
    try {
      const smooth = !!args[0] && typeof args[0] === 'object' && args[0].behavior === 'smooth';
      if (smooth) window.__e2eSmoothSiv++;
      window.__e2eSiv.push({ at: Math.round(performance.now()), testid: this.getAttribute?.('data-testid') ?? null, id: this.id || null, tag: this.tagName?.toLowerCase?.() ?? null, smooth });
    } catch {
      /* 기록 실패는 무시 */
    }
    return orig.apply(this, args);
  };
  proto.__e2eSivWrapped = true;
}

/**
 * [D7-NO-DRAG] 새 컨텍스트 대조용(8차 patch8c): 컨텍스트의 모든 focusin 을 적는다(최대 60건). 대조 페이지가 정말 초점 이력이 없는지
 * (과거 조작 past-* 에 초점이 간 적이 없는지) 확인하는 데 쓴다.
 */
function recordFocusIn() {
  if (window.__e2eFocusLog) return;
  window.__e2eFocusLog = [];
  document.addEventListener(
    'focusin',
    (e) => {
      try {
        const t = e.target;
        if (window.__e2eFocusLog.length < 60)
          window.__e2eFocusLog.push({ at: Math.round(performance.now()), testid: t?.getAttribute?.('data-testid') ?? null, payload: t?.getAttribute?.('data-payload') ?? null, id: t?.id || null, tag: t?.tagName?.toLowerCase?.() ?? null });
      } catch {
        /* 기록 실패는 무시 */
      }
    },
    true,
  );
}

/**
 * [D7-NO-DRAG] 새 컨텍스트 대조 준비(8차 patch8c): 초점 없이 부드러운 스크롤을 한 번 한다 — 문서를 조금 내린 뒤 body 를 맨 위로
 * scrollIntoView({ behavior: 'smooth' }). 맨 위(scrollY 0)에서 멈출 때까지(50ms 간격, 상한 3000ms) 기다린다 — 시간 초과는 기록만 하고
 * 판정은 noDragFreshControl 의 이력 비교·출발점 확인이 한다. 반환: { from, to, ms, timedOut }.
 */
async function smoothScrollWarmup(page) {
  const from = await page.evaluate(() => {
    const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    window.scrollTo({ top: Math.min(300, max), behavior: 'instant' });
    const y = Math.round(window.scrollY);
    document.body.scrollIntoView({ block: 'start', behavior: 'smooth' });
    return y;
  });
  const t0 = Date.now();
  let to = null;
  let still = 0;
  for (;;) {
    await page.waitForTimeout(50);
    const y = await page.evaluate(() => Math.round(window.scrollY));
    still = y === to ? still + 1 : 0;
    to = y;
    if (to === 0 && still >= 2) return { from, to, ms: Date.now() - t0, timedOut: false };
    if (Date.now() - t0 >= 3000) return { from, to, ms: Date.now() - t0, timedOut: true };
  }
}

/** [D7-NO-DRAG] 초점 요소·화면 위치·scrollIntoView 호출 수 */
async function noDragState(page) {
  return page.evaluate(() => {
    const a = document.activeElement;
    const real = a && a !== document.body && a !== document.documentElement ? a : null;
    const r = real?.getBoundingClientRect();
    const vh = window.innerHeight;
    return {
      testid: real?.getAttribute('data-testid') ?? null,
      payload: real?.getAttribute('data-payload') ?? null,
      tag: real ? real.tagName.toLowerCase() : 'body',
      top: r ? Math.round(r.top) : null,
      bottom: r ? Math.round(r.bottom) : null,
      vh,
      vw: window.innerWidth,
      scrollY: Math.round(window.scrollY),
      docH: document.documentElement.scrollHeight,
      off: !!r && (r.bottom <= 0 || r.top >= vh),
      siv: (window.__e2eSiv ?? []).slice(),
      layout: [...(document.querySelector('.past-grid')?.classList ?? [])].filter((c) => c.startsWith('is-')).join(' ') || 'narrow',
    };
  });
}

/**
 * [D7-NO-DRAG] 대조 회전 시도 상한(8차 d7ctl, R8B-D7-INVALID-CONTROL-STRICT-PASS). 대조가 무효면 같은 출발 scrollY 로 다시 맞추고
 * 대조를 다시 한다 — 이 횟수까지. 시도마다 기다리는 시간은 첫 시도와 똑같다(고정 대기를 늘려 차이를 가리지 않는다).
 * 그래도 무효면 판정은 '대조 없음'이다(noDragVerdict: 엄격 조건이 깨졌으면 실패, 맞으면 판정 불가 — 핵심 흐름 건너뜀).
 */
export const NO_DRAG_CONTROL_ATTEMPTS = 3;

/**
 * [D7-NO-DRAG] 대조 회전(8차 엔진 차이 처리, 8차 d7anchor 부터 늘 돈다): 초점 회전과 같은 출발점(같은 뷰포트·scrollY·문서 높이)에서
 * 초점을 뺀 채 같은 회전을 하고 단계마다 scrollY 를 잰다. 초점 회전의 scrollY 가 이것과 같으면 그 단계의 스크롤 위치는 초점과
 * 상관없다(끌려가지 않았다). valid 가 false(출발점을 못 맞춤·초점이 남음·scrollIntoView 호출)면 비교에 쓰지 않는다.
 * 8차 d7ctl: 시도마다 (프로필 뷰포트 → 초점 풀기 → 초점 회전의 출발 scrollY 로 스크롤 → 출발점 확인). 출발점이 다르면 회전하지 않고
 * 다음 시도에서 다시 맞춘다(마지막 시도만은 기록을 위해 회전한다 — 무효라 판정에는 쓰지 않음). 출발점이 맞았는데 회전 중 초점이 생기거나
 * scrollIntoView 가 불리면 그 시도도 무효 — 다음 시도에서 대조를 처음부터 다시 한다. 시도 기록은 tries(시도마다 출발점·단계·무효 사유).
 * 반환: { valid, start, mid, after, attempts, tries } — start·mid·after 는 마지막 시도의 값.
 */
export async function noDragControl(page, pre, baseViewport, rotated) {
  const pick = (st) => ({ scrollY: st.scrollY, docH: st.docH, vh: st.vh, vw: st.vw, focus: st.tag, siv: st.siv.length, layout: st.layout });
  const want = pre.state;
  const tries = [];
  for (let n = 1; n <= NO_DRAG_CONTROL_ATTEMPTS; n++) {
    await page.setViewportSize(baseViewport);
    await settle(page);
    await page.evaluate((top) => {
      document.activeElement?.blur?.();
      window.scrollTo({ top, behavior: 'instant' });
    }, want.scrollY);
    await page.waitForTimeout(250);
    const s0 = await noDragState(page);
    const why = [];
    if (s0.tag !== 'body') why.push(`출발점 초점 남음(${s0.testid ?? s0.tag})`);
    if (s0.scrollY !== want.scrollY) why.push(`출발 scrollY ${s0.scrollY}≠${want.scrollY}`);
    if (s0.docH !== want.docH) why.push(`출발 문서 높이 ${s0.docH}≠${want.docH}`);
    if (s0.vh !== want.vh || s0.vw !== want.vw) why.push(`출발 뷰포트 ${s0.vw}×${s0.vh}≠${want.vw}×${want.vh}`);
    const t = { n, start: pick(s0), startOk: why.length === 0, rotated: false, mid: null, after: null, valid: false, why };
    tries.push(t);
    if (!t.startOk && n < NO_DRAG_CONTROL_ATTEMPTS) continue;
    await page.evaluate(() => {
      window.__e2eSiv = [];
    });
    await page.setViewportSize(rotated);
    await page.waitForTimeout(NO_DRAG_SETTLE_MS);
    const mid = await noDragState(page);
    await page.setViewportSize(baseViewport);
    await page.waitForTimeout(NO_DRAG_SETTLE_MS);
    const after = await noDragState(page);
    t.rotated = true;
    t.mid = pick(mid);
    t.after = pick(after);
    if (mid.tag !== 'body') why.push(`가로에서 초점 생김(${mid.testid ?? mid.tag})`);
    if (after.tag !== 'body') why.push(`세로 복귀에서 초점 생김(${after.testid ?? after.tag})`);
    if (mid.siv.length !== 0) why.push(`가로 scrollIntoView ${mid.siv.length}회`);
    if (after.siv.length !== 0) why.push(`세로 복귀 scrollIntoView ${after.siv.length}회`);
    t.valid =
      t.startOk &&
      mid.tag === 'body' &&
      after.tag === 'body' &&
      mid.siv.length === 0 &&
      after.siv.length === 0;
    if (t.valid) break;
  }
  const last = tries.at(-1);
  return { valid: last.valid, start: last.start, mid: last.mid, after: last.after, attempts: tries.length, tries };
}

/** [D7-NO-DRAG] 새 컨텍스트 대조 페이지에서 초점을 받으면 '초점 이력 있음'으로 보는 조작 — 과거 화면 조작의 testid 머리 */
export const NO_DRAG_FRESH_FOCUS_RE = /^past-/;

/**
 * [D7-NO-DRAG] 새 컨텍스트 대조(8차 patch8c, R8C-D7-STALE-MEMORY-CONTROL-HOLLOW-PASS). 같은 페이지 대조(noDragControl)는 blur 만 하고
 * 같은 페이지에서 돈다 — 끌림의 원인이 blur 뒤에도 남으면(마지막으로 초점을 받은 조작의 열쇠를 기억했다가 resize 때 그쪽으로 scrollBy)
 * 대조도 똑같이 끌려 '대조와 같음'이 헛통과다(review8c 변이 dist-stale: WebKit Pixel 초점·대조 모두 1057/884, 기준 1363/884).
 * 그래서 같은 화면을 새 브라우저 컨텍스트(저장소·메모리 공유 없음)에서 새로 열어 — 과거 조작에 초점을 한 번도 주지 않은 채 —
 * 같은 출발점(scrollY·문서 높이·뷰포트)에서 같은 회전을 한 번 더 한다(noDragControl 그대로: 시도 상한·대기 시간 같음).
 * open({ smoothWarmup }): 새 컨텍스트의 과거 화면을 연다 → { page, close }. page 에는 countScrollIntoView·recordFocusIn 이 붙어 있어야 한다.
 *  smoothWarmup 이면 초점 없이 부드러운 스크롤을 한 번 한다 — 본 페이지(mainSmooth = 초점 회전 직전 window.__e2eSmoothSiv)에 부드러운
 *  스크롤 이력이 있을 때만. Playwright WebKit 26.6 은 그 이력이 있는 문서에서 창 크기 변화 때 스크롤 앵커링 보정을 하지 않아(초점과 무관한
 *  엔진 상태 — patch8c 탐침: iPad 새 문서 871 → 794, 부드러운 스크롤 한 번 뒤 871 → 871, Chromium 은 차이 없음) 이력이 다르면 같은 출발점이어도
 *  가로 scrollY 가 갈린다. 초점 이력만 빼고 나머지 이력은 맞춘다.
 * 유효 조건: noDragControl 이 유효 + 새 페이지의 focusin 기록에 과거 조작(NO_DRAG_FRESH_FOCUS_RE) 0건(기록을 못 읽으면 무효)
 *  + 부드러운 스크롤 이력(있음·없음)이 본 페이지와 같음(어느 쪽이든 기록이 없으면 무효).
 * 여는 중 예외는 던지지 않고 무효(error)로 적는다 — 판정은 noDragVerdict 가 통과로 닫지 않는다.
 * 반환: noDragControl 결과 + { fresh: true, focusLog, focusHistory, smoothHistory: { main, fresh, warmup }, error }.
 */
export async function noDragFreshControl(open, pre, baseViewport, rotated, { mainSmooth = null } = {}) {
  let fresh = null;
  const smoothWarmup = Number.isInteger(mainSmooth) && mainSmooth > 0;
  try {
    fresh = await open({ smoothWarmup });
    const c = await noDragControl(fresh.page, pre, baseViewport, rotated);
    const focusLog = await fresh.page.evaluate(() => (Array.isArray(window.__e2eFocusLog) ? window.__e2eFocusLog.slice(0, 60) : null));
    const freshSmooth = await fresh.page.evaluate(() => (Number.isInteger(window.__e2eSmoothSiv) ? window.__e2eSmoothSiv : null));
    const touched = (focusLog ?? []).filter((f) => typeof f?.testid === 'string' && NO_DRAG_FRESH_FOCUS_RE.test(f.testid));
    const why = [];
    if (!Array.isArray(focusLog)) why.push('새 컨텍스트 초점 기록 없음(recordFocusIn 미적용)');
    if (touched.length) why.push(`새 컨텍스트에서 과거 조작에 초점이 간 적 있음(${touched.map((f) => f.testid).slice(0, 3).join('·')})`);
    // 부드러운 스크롤 이력(있음·없음)이 본 페이지와 같아야 한다 — 본 페이지 기록이 없으면(null) 맞출 수 없어 무효
    if (!Number.isInteger(mainSmooth) || !Number.isInteger(freshSmooth)) why.push(`부드러운 스크롤 이력 기록 없음(본 페이지 ${mainSmooth ?? '-'}·새 컨텍스트 ${freshSmooth ?? '-'})`);
    else if (mainSmooth > 0 !== freshSmooth > 0) why.push(`부드러운 스크롤 이력 다름(본 페이지 ${mainSmooth}회·새 컨텍스트 ${freshSmooth}회)`);
    const last = c.tries.at(-1);
    if (last && why.length) last.why = [...last.why, ...why];
    return { ...c, valid: c.valid && why.length === 0, fresh: true, focusLog, focusHistory: touched.length, smoothHistory: { main: mainSmooth, fresh: freshSmooth, warmup: smoothWarmup, warmupResult: fresh.warmup ?? null }, error: null };
  } catch (e) {
    const error = String(e?.message ?? e).split('\n')[0].slice(0, 300);
    return {
      valid: false,
      start: null,
      mid: null,
      after: null,
      attempts: 0,
      tries: [{ n: 0, startOk: false, rotated: false, mid: null, after: null, valid: false, why: [`새 컨텍스트 열기·대조 실패: ${error}`] }],
      fresh: true,
      focusLog: null,
      focusHistory: null,
      smoothHistory: { main: mainSmooth, fresh: null, warmup: smoothWarmup },
      error,
    };
  } finally {
    if (fresh?.close) await fresh.close().catch(() => {});
  }
}

/** [D7-NO-DRAG] 대조와 같은 scrollY 로 볼 허용 차(px) — 반올림 차이만 */
export const NO_DRAG_CONTROL_TOLERANCE_PX = 1;

/**
 * [D7-NO-DRAG] 판정(8차 d7anchor — 대칭, 8차 d7ctl — 무효 대조는 통과로 닫지 않음). 필수: scrollIntoView 0회(두 단계)·초점이 같은 조작(base).
 *  - 대조 회전이 유효하면(valid): **모든 단계**에서 초점 회전 scrollY 가 대조의 같은 단계와 ±NO_DRAG_CONTROL_TOLERANCE_PX 안이어야 한다.
 *    그 조작이 화면 밖이어도 대조와 다르면 실패다 — 초점 때문에 읽던 자리가 그 조작 쪽으로 옮겨졌는데 아직 화면에 닿지 않은 경우
 *    (R8-D7-NODRAG-ASYMMETRIC-CHROMIUM-SHIFT: Chromium 초점 2212→986→1290, 대조 2212→1370→2212, 버튼 top -330 '밖'이라 예전 판정이 놓쳤다).
 *    verdict 'control'(통과) 또는 'fail'.
 *  - 대조가 없거나 무효면(noDragControl 이 NO_DRAG_CONTROL_ATTEMPTS 회 다시 맞춰도): 통과가 없다.
 *    엄격 조건(두 단계 모두 화면 밖)이 깨졌으면 'fail', 엄격 조건만 맞으면 'undecidable'(판정 불가 — 호출하는 쪽이 핵심 흐름 건너뜀으로 센다).
 *    8차 d7anchor 까지는 이 경우를 'strict' 통과로 닫았다 — 엄격 조건은 화면 밖에 머무는 끌림을 놓친다(R8B-D7-INVALID-CONTROL-STRICT-PASS:
 *    review8b 변이 dist-dragdoc 에서 Chromium Pixel 차 약 -314/-907·iPad -71/-128 끌림이 대조 무효 때문에 두 프로필 모두 'strict' ✓).
 *  - 8차 patch8c(R8C-D7-STALE-MEMORY-CONTROL-HOLLOW-PASS): 같은 페이지 대조(control)만으로는 blur 뒤에도 남는 끌림을 가를 수 없다 —
 *    새 컨텍스트 대조(fresh, noDragFreshControl — 과거 조작에 초점 이력 없음)도 **둘 다** 유효하고 모든 단계에서 둘 다와 ±허용 차 안일 때만
 *    'control'. 유효한 대조 어느 하나와 한 단계라도 다르면 'fail'. 다른 데가 없는데 둘 중 하나라도 무효(또는 없음)면 통과가 없다 —
 *    엄격 조건이 깨졌으면 'fail', 맞으면 'undecidable'. (review8c dist-stale: WebKit Pixel 초점 1057/884 = 같은 페이지 대조 1057/884 → 예전 ✓,
 *    새 컨텍스트 대조는 기준과 같은 1363/884 → 'fail'.)
 * 단계 값: 'same-as-control' · 'differs-from-control' · 'off'(대조 없이 화면 밖) · 'on-screen-no-control'(대조 없이 화면 안 — 가를 수 없음).
 * phases·diffs·controlValid 는 같은 페이지 대조, freshPhases·freshDiffs·freshValid 는 새 컨텍스트 대조(무효면 null·false).
 * 반환: { ok, verdict: 'control' | 'undecidable' | 'fail', phases, base, strict, diffs: { mid, after } | null, controlValid, freshPhases, freshDiffs, freshValid }
 *  ok 는 verdict 'control' 일 때만 true. strict 는 엄격 조건(두 단계 모두 화면 밖)이 맞는지 — 기록용, 그 자체로 통과가 아니다.
 */
export function noDragVerdict({ mid, after, same, control, fresh = null }) {
  const base = mid.siv.length === 0 && after.siv.length === 0 && same(mid) && same(after);
  const usable = (c) => !!(c?.valid && c.mid && c.after);
  const controlValid = usable(control);
  const freshValid = usable(fresh);
  const cmp = (st, ctl) => (Math.abs(st.scrollY - ctl.scrollY) <= NO_DRAG_CONTROL_TOLERANCE_PX ? 'same-as-control' : 'differs-from-control');
  const phase = (st, ctl) => (controlValid ? cmp(st, ctl) : st.off ? 'off' : 'on-screen-no-control');
  const phases = { mid: phase(mid, control?.mid), after: phase(after, control?.after) };
  const freshPhases = freshValid ? { mid: cmp(mid, fresh.mid), after: cmp(after, fresh.after) } : null;
  const compared = [...(controlValid ? Object.values(phases) : []), ...(freshValid ? Object.values(freshPhases) : [])];
  const strict = !!mid.off && !!after.off;
  const diffs = controlValid ? { mid: mid.scrollY - control.mid.scrollY, after: after.scrollY - control.after.scrollY } : null;
  const freshDiffs = freshValid ? { mid: mid.scrollY - fresh.mid.scrollY, after: after.scrollY - fresh.after.scrollY } : null;
  let verdict;
  if (!base) verdict = 'fail';
  else if (compared.some((v) => v === 'differs-from-control')) verdict = 'fail';
  else if (controlValid && freshValid) verdict = 'control';
  else verdict = strict ? 'undecidable' : 'fail';
  return { ok: verdict === 'control', verdict, phases, base, strict, diffs, controlValid, freshPhases, freshDiffs, freshValid };
}

/**
 * [D7-NO-DRAG] 회전 전 화면 밖이던 초점 이동 버튼 쪽으로 회전이 문서를 끌고 가지 않는가.
 * 전제 만들기: 보이는 이동 버튼마다 (아래 끝까지 스크롤 → 버튼이 위로 사라짐) 다음 (맨 위로 → 버튼이 아래에 남음) 순서로 시도.
 * 아무것도 전제를 못 만들면 건너뜀(skip)으로 사유를 적는다 — 헛통과 금지.
 */
async function noDragRotate(sc, page, rec, prof, baseViewport, rotated, pages, openFresh) {
  const ps = `${baseViewport.width}×${baseViewport.height}`;
  const ls = `${rotated.width}×${rotated.height}`;
  const out = { attempts: [] };
  rec.rotation = { ...(rec.rotation ?? {}), noDrag: out };
  try {
    await sc.step(`${prof.qa} 회전: 화면 밖으로 스크롤한 초점 이동 버튼 → ${ls} → ${ps}, 끌려가지 않음 [D7-NO-DRAG]`, async () => {
      await page.setViewportSize(baseViewport);
      await settle(page);
      await scrollTop(page);
      // 직전 창 크기 변화의 표본 고정 시간(SIGHT_SETTLE_MS)이 지나야 스크롤 표본이 적힌다
      await page.waitForTimeout(700);
      // 후보: 이동 버튼 → 행동 버튼 → 그 밖의 testid 조작(따라 내려오는 막대 안의 것은 화면 밖으로 못 보내므로 뺀다)
      const cands = await page.evaluate(() => {
        const vis = (b) => {
          const r = b.getBoundingClientRect();
          return r.width > 2 && r.height > 2 && getComputedStyle(b).visibility !== 'hidden' && !b.disabled;
        };
        const pinned = (b) => {
          for (let p = b; p && p !== document.body; p = p.parentElement) {
            const pos = getComputedStyle(p).position;
            if (pos === 'fixed' || pos === 'sticky') return true;
          }
          return false;
        };
        const groups = [
          '[data-testid^="past-move-"]',
          '[data-testid^="past-action-"]',
          '[data-testid^="past-node-"]',
          'button[data-testid], a[href][data-testid], summary[data-testid], [role="button"][data-testid], [tabindex][data-testid]',
        ];
        const seen = new Set();
        const out = [];
        for (const sel of groups)
          for (const b of document.querySelectorAll(sel)) {
            if (seen.has(b) || !vis(b) || pinned(b) || b.closest('dialog')) continue;
            seen.add(b);
            const testid = b.getAttribute('data-testid');
            const payload = b.getAttribute('data-payload');
            out.push({ testid, payload, sel: `[data-testid="${CSS.escape(testid)}"]${payload !== null ? `[data-payload="${CSS.escape(payload)}"]` : ''}` });
          }
        return out.slice(0, 16);
      });
      const farOff = (x) => x.bottom <= -NO_DRAG_MARGIN_PX || x.top >= x.vh + NO_DRAG_MARGIN_PX;
      let pre = null;
      for (const cand of cands) {
        for (const dir of ['down', 'up']) {
          const a = await page.evaluate(
            ({ cand, dir }) => {
              window.scrollTo({ top: 0, behavior: 'instant' });
              const el = document.querySelector(cand.sel);
              if (!el) return { ...cand, dir, off: false, why: '요소 없음' };
              el.focus();
              const vh = window.innerHeight;
              const maxScroll = Math.max(0, document.documentElement.scrollHeight - vh);
              window.scrollTo({ top: dir === 'down' ? maxScroll : 0, behavior: 'instant' });
              const r = el.getBoundingClientRect();
              return { testid: cand.testid, payload: cand.payload, dir, maxScroll, vh, scrollY: Math.round(window.scrollY), top: Math.round(r.top), bottom: Math.round(r.bottom), focused: document.activeElement === el, off: r.bottom <= 0 || r.top >= vh };
            },
            { cand, dir },
          );
          a.farOff = farOff(a);
          if (!a.farOff || !a.focused) {
            out.attempts.push(a);
            continue;
          }
          // 스크롤 사건이 표본을 적을 시간(두 프레임 이상)을 두고 다시 잰다 — 그사이 위치가 움직였으면 전제 불성립
          await page.waitForTimeout(250);
          const st = await noDragState(page);
          a.after = { testid: st.testid, payload: st.payload, top: st.top, bottom: st.bottom, scrollY: st.scrollY, off: st.off };
          out.attempts.push(a);
          if (farOff(st) && st.testid === cand.testid && st.payload === cand.payload) {
            pre = { ...cand, dir, state: st };
            break;
          }
        }
        if (pre) break;
      }
      const name = `${prof.qa} [D7-NO-DRAG] 회전 전 화면 밖이던 초점 조작 쪽으로 끌려가지 않음 (${ps} → ${ls} → ${ps})`;
      if (!pre) {
        sc.skip(name, `전제 불성립 — 보이는 조작 ${cands.length}개(이동·행동 버튼·지도 칸 포함)를 위·아래 끝으로 스크롤해도 초점 조작을 화면 밖 ${NO_DRAG_MARGIN_PX}px 이상에 둘 수 없었다(문서 높이 부족)`, out.attempts);
        return '전제 불성립(건너뜀)';
      }
      const tag = `${pre.testid}${pre.payload !== null ? ` ${pre.payload}` : ''}`;
      out.pre = { testid: pre.testid, payload: pre.payload, dir: pre.dir, top: pre.state.top, bottom: pre.state.bottom, scrollY: pre.state.scrollY, vh: pre.state.vh, layout: pre.state.layout };
      // 8차 patch8c: 초점 회전 직전 본 페이지의 부드러운 스크롤 누계 — 새 컨텍스트 대조가 같은 이력(있음·없음)으로 맞춘다
      out.mainSmooth = await page.evaluate(() => (Number.isInteger(window.__e2eSmoothSiv) ? window.__e2eSmoothSiv : null));
      await page.evaluate(() => {
        window.__e2eSiv = [];
      });
      await page.setViewportSize(rotated);
      await page.waitForTimeout(NO_DRAG_SETTLE_MS);
      const mid = await noDragState(page);
      await page.evaluate(() => {
        window.__e2eSiv = [];
      });
      await page.setViewportSize(baseViewport);
      await page.waitForTimeout(NO_DRAG_SETTLE_MS);
      const after = await noDragState(page);
      out.mid = mid;
      out.after = after;
      const same = (st) => st.testid === pre.testid && st.payload === pre.payload;
      // 8차 d7anchor: 초점 없는 대조 회전을 늘 돌리고(대칭), 모든 단계에서 초점 회전 scrollY 와 대조의 차이를 판정에 쓴다
      // 8차 d7ctl: 대조가 무효면 NO_DRAG_CONTROL_ATTEMPTS 회까지 다시 맞춘다. 끝내 무효면 통과로 닫지 않는다(실패 또는 판정 불가)
      out.control = await noDragControl(page, pre, baseViewport, rotated);
      // 8차 patch8c(R8C-D7-STALE-MEMORY-CONTROL-HOLLOW-PASS): 같은 화면을 새 컨텍스트에서 새로 열어(과거 조작 초점 이력 없음) 같은 출발점에서 한 번 더 —
      // blur 뒤에도 남는 끌림은 같은 페이지 대조도 똑같이 끌려 가를 수 없다. 두 대조 모두와 같아야 통과
      out.fresh = await noDragFreshControl(openFresh, pre, baseViewport, rotated, { mainSmooth: out.mainSmooth });
      const v = noDragVerdict({ mid, after, same, control: out.control, fresh: out.fresh });
      out.verdict = v;
      const tries = `대조 시도 ${out.control.attempts}/${NO_DRAG_CONTROL_ATTEMPTS}회·새 컨텍스트 대조 시도 ${out.fresh.attempts}/${NO_DRAG_CONTROL_ATTEMPTS}회`;
      const lastWhy = out.control.tries.at(-1)?.why ?? [];
      const freshWhy = out.fresh.tries.at(-1)?.why ?? [];
      const diffNote = (label, st, ctl, valid) =>
        valid ? `·${label} scrollY ${ctl.scrollY}(차 ${st.scrollY - ctl.scrollY >= 0 ? '+' : ''}${st.scrollY - ctl.scrollY})` : `·${label} 무효(scrollY ${ctl?.scrollY ?? '-'}, 판정에 안 씀)`;
      const where = (st, ctl, fr) =>
        `${st.top}/${st.bottom}·화면 ${st.vh}${st.off ? ' 밖' : ' 안'}·scrollY ${st.scrollY}${diffNote('대조', st, ctl, v.controlValid)}${diffNote('새 컨텍스트 대조', st, fr, v.freshValid)}·scrollIntoView ${st.siv.length}회·배치 ${st.layout}`;
      const invalidParts = [
        ...(v.controlValid ? [] : [`같은 페이지 대조 무효(마지막 사유: ${lastWhy.join('·') || '-'})`]),
        ...(v.freshValid ? [] : [`새 컨텍스트 대조 무효(마지막 사유: ${freshWhy.join('·') || '-'})`]),
      ];
      const invalidNote = `${invalidParts.join(' · ')}(${tries})`;
      const differs = [
        ...(v.controlValid && Object.values(v.phases).includes('differs-from-control') ? ['같은 페이지 대조'] : []),
        ...(v.freshValid && Object.values(v.freshPhases).includes('differs-from-control') ? ['새 컨텍스트 대조'] : []),
      ];
      const how =
        v.verdict === 'control'
          ? ` — 두 단계 모두 초점 없는 대조·새 컨텍스트 대조(초점 이력 없음)와 같은 scrollY(±${NO_DRAG_CONTROL_TOLERANCE_PX}px, 초점이 문서를 움직이지 않음; ${tries})`
          : !v.base
            ? ` — 필수 조건 깨짐(scrollIntoView 호출 또는 초점이 다른 조작; ${invalidParts.length ? invalidNote : tries})`
            : differs.length
              ? ` — 초점 회전 scrollY 가 ${differs.join('·')}와 다름(${tries})`
              : ` — ${invalidNote} + 엄격 조건(두 단계 모두 화면 밖) 깨짐`;
      const desc = `${tag} 전 ${pre.state.top}/${pre.state.bottom} 밖(${pre.dir === 'down' ? '아래 끝' : '맨 위'}, 배치 ${pre.state.layout}) → ${ls}: ${where(mid, out.control.mid, out.fresh.mid)} → ${ps}: ${where(after, out.control.after, out.fresh.after)}`;
      if (v.verdict === 'undecidable') {
        // 8차 d7ctl(R8B-D7-INVALID-CONTROL-STRICT-PASS): 대조 없이 '두 단계 모두 화면 밖'만으로는 화면 밖에 머무는 끌림을 가를 수 없다 —
        // 통과로 세지 않고 핵심 흐름 건너뜀(종료 코드 4)으로 드러낸다. 시도 기록은 out.control.tries·out.fresh.tries.
        // 8차 patch8c: 두 대조(같은 페이지·새 컨텍스트) 중 하나라도 무효면 여기로 온다(다른 대조와 다르면 앞에서 실패).
        sc.skip(
          `${name}: ${desc}`,
          `판정 불가 — ${invalidNote}. 엄격 조건(두 단계 모두 화면 밖)만 맞음 — 화면 밖에 머무는 끌림을 가를 수 없어 통과로 세지 않는다`,
          out,
          { core: true },
        );
        return `${tag}: 판정 불가(핵심 흐름 건너뜀 — 통과로 세지 않음) · 초점 ${mid.scrollY}/${after.scrollY} · 대조 ${out.control.mid?.scrollY ?? '-'}/${out.control.after?.scrollY ?? '-'}(유효 ${v.controlValid}) · 새 컨텍스트 대조 ${out.fresh.mid?.scrollY ?? '-'}/${out.fresh.after?.scrollY ?? '-'}(유효 ${v.freshValid}) · ${tries}`;
      }
      sc.check(
        `${name}: ${desc}${how}`,
        v.ok,
        out,
      );
      return `${tag}: 가로 ${mid.off ? '밖' : '안'}·${mid.siv.length}회, 세로 ${after.off ? '밖' : '안'}·${after.siv.length}회 — 판정 ${v.verdict} (초점 ${mid.scrollY}/${after.scrollY} · 대조 ${out.control.mid?.scrollY ?? '-'}/${out.control.after?.scrollY ?? '-'}(유효 ${v.controlValid}) · 새 컨텍스트 대조 ${out.fresh.mid?.scrollY ?? '-'}/${out.fresh.after?.scrollY ?? '-'}(유효 ${v.freshValid}), ${tries})`;
    }, { pages });
  } finally {
    await page.setViewportSize(baseViewport);
    await settle(page);
    await page.evaluate(() => document.activeElement?.blur?.());
    await scrollTop(page);
  }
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
 * 8차 flaky8(R8-WK-MEASURE-BEFORE-FRAME): 세 측정(시작 링크·가로·세로 복귀) 모두 settle(400ms) 뒤 nextFrames(rAF 2회) 다음에 잰다.
 * Playwright WebKit 26.6 은 setViewportSize 뒤 resize·미디어 쿼리 change 를 다음 렌더링 갱신에서 낸다 — 부하로 그 갱신이 400ms 보다
 * 늦으면 innerWidth 만 바뀌고 배치는 그 전 그대로인 DOM(아직 그려진 적 없는 상태)을 쟀다(부하 탐침 flaky8: 실패한 측정 65건 모두 resize 사건 전,
 * 65건 모두 첫 rAF 에서 기대 상태, 1초 뒤까지 유지 — docs/QA.md §12.10.3). 기대 조건은 그대로다. 각 단계의 프레임 대기 시간은 기록값 frameMs 에 남긴다.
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
        // 8차 flaky8(R8-WK-MEASURE-BEFORE-FRAME): 창 크기를 바꾼 뒤 settle(400ms, 그대로) 다음에 사용자가 보는 프레임(nextFrames)까지 기다려 잰다.
        const frameMs = [];
        await page.setViewportSize(portrait);
        await settle(page);
        frameMs.push((await nextFrames(page)).ms);
        const link = page.locator(`[data-testid="${nav}"] a`).first();
        if (!(await link.count())) throw new Error(`${ps} 에 빠른 이동(${nav}) 링크가 없다`);
        await link.focus();
        const before = await jumpFocusState(page, nav);
        await page.setViewportSize(landscape);
        await settle(page);
        frameMs.push((await nextFrames(page)).ms);
        const mid = await jumpFocusState(page, nav);
        await page.setViewportSize(portrait);
        await settle(page);
        frameMs.push((await nextFrames(page)).ms);
        const after = await jumpFocusState(page, nav);
        const r = { screen: which, portrait: ps, landscape: ls, expect: title, before, mid, after, frameMs };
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
  const sc = new Scenario('S4', `기기 매트릭스 (${env.engineLabel ?? 'Chromium'} 에뮬레이션: Pixel 7·iPad gen 7 × 세로·가로)`, env);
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
      engineUsed: env.engine ?? 'chromium',
      screens: [],
      tap: [],
      errors: [],
      warnings: [],
    };
    sc.extra.profiles.push(rec);
    const ctx = await env.browser.newContext({ ...opts, locale: 'ko-KR' });
    // [D7-NO-DRAG] scrollIntoView 호출 세기(원래 동작 그대로 — 호출만 적는다)
    await ctx.addInitScript(countScrollIntoView);
    const page = await ctx.newPage();
    const mon = monitor(page, prof.qa);
    /** [D7-NO-DRAG] 새 컨텍스트 대조 페이지의 감시 결과(8차 patch8c) — 콘솔·페이지 오류 점검에 함께 넣는다 */
    const freshMons = [];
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
        // [D7-NO-DRAG] 회전 전 화면 밖이던 초점 요소로 끌려가지 않음(배치 바뀜: Pixel 7, 배치 그대로: iPad)
        // 8차 patch8c: 새 컨텍스트 대조 — 같은 프로필 옵션의 새 컨텍스트에서 로비 → 1인 연습(tap)으로 같은 과거 탐색 화면을 연다.
        // 과거 조작에는 초점을 주지 않는다(recordFocusIn 으로 확인). 감시 결과는 이 프로필의 콘솔·페이지 오류 점검에 함께 넣는다.
        const openFresh = async ({ smoothWarmup = false } = {}) => {
          const fctx = await env.browser.newContext({ ...opts, locale: 'ko-KR' });
          try {
            await fctx.addInitScript(countScrollIntoView);
            await fctx.addInitScript(recordFocusIn);
            const fp = await fctx.newPage();
            freshMons.push(monitor(fp, `${prof.qa}-fresh`));
            await fp.goto(env.baseUrl, { waitUntil: 'networkidle' });
            await startPractice(fp, 'tap');
            await settle(fp);
            await nextFrames(fp);
            // 본 페이지에 부드러운 스크롤 이력이 있으면 여기서도 초점 없이 한 번(문서 몸통을 맨 위로 — 과거 조작은 건드리지 않음)
            const warmup = smoothWarmup ? await smoothScrollWarmup(fp) : null;
            return { page: fp, close: () => fctx.close(), warmup };
          } catch (e) {
            await fctx.close().catch(() => {});
            throw e;
          }
        };
        await noDragRotate(sc, page, rec, prof, baseViewport, portraitRotate, pages, openFresh);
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
            if (!(await reset.count())) {
              // 7차 팀장 통합(R7-S4-SILENT-SKIP-PREEXISTING): 예전에는 점검 3개가 조용히 사라졌다 — 핵심 흐름(F3·F4) 건너뜀으로 센다(종료 코드 4)
              sc.skip(`${prof.qa} 회전: 되감기 확인 대화 연 채 회전 [F4]`, '되감기 행동(past-action-resetTrial)이 없어 전제를 만들 수 없음', null, { core: true });
              return '되감기 행동 없음(건너뜀 — 통과로 세지 않음)';
            }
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
      const ce = consoleErrorsCheck(sc, [mon, ...freshMons], `${prof.qa} (d) 콘솔·페이지 오류 0`);
      rec.errors = [...ce.errs, ...ce.bad];
      rec.faviconRequests = ce.fav.length;
      await ctx.close().catch(() => {});
    }
  }
  return sc.finish(err);
}
