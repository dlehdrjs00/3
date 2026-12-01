/**
 * 《악마의 편집》 기기 점검 E2E 전용 도우미 (tests/e2e/device-checks.mjs)
 *
 *  - 연결 끊김 흉내: 기기마다 TCP 중계(127.0.0.1:<기기 포트> → 서버 포트)를 둔다.
 *    Chromium의 context.setOffline(true)는 이미 열린 WebSocket을 끊지 않으므로(탐색 실험으로 확인),
 *    실제 망 끊김은 이 중계에서 만든다.
 *      pass      : 그대로 전달
 *      refuse    : 새 연결을 바로 끊는다(망이 없음 → 재연결 시도 실패)
 *      cut()     : 지금 연결을 양쪽 모두 끊는다(와이파이 끊김·OS가 소켓을 닫음 → 양 끝이 close를 받음)
 *      blackhole(): 지금 연결을 열린 채로 두고 데이터만 버린다(반쯤 열린 '좀비' 소켓 — iOS 백그라운드 복귀,
 *                   와이파이↔LTE 전환 뒤 흔한 상태). 한 번 막힌 연결은 다시 통하지 않는다.
 *    서버가 보는 Host 헤더는 브라우저가 연 주소 그대로라 Origin 검사도 통과한다.
 *  - 화면 잠금·앱 전환 흉내: document.visibilityState를 덮어쓰고 visibilitychange를 디스패치,
 *    CDP Page.setWebLifecycleState frozen/active로 타이머·이벤트 처리를 멈췄다 재개.
 *  - 클라이언트 빌드: 공용 apps/client/dist를 건드리지 않게 별도 폴더로 vite build.
 *
 * 모든 결과는 Chromium 기기 에뮬레이션이다(실기기 아님).
 */
import net from 'node:net';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from './lib.mjs';

/* ───────────── 클라이언트 별도 빌드 ───────────── */

/** apps/client를 outDir로 빌드한다(공용 apps/client/dist는 건드리지 않음). 마지막 몇 줄을 돌려준다. */
export function buildClientTo(outDir) {
  const out = execSync(`npx vite build apps/client --outDir ${JSON.stringify(outDir)} --emptyOutDir`, {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return out.trim().split('\n').slice(-2).join(' | ');
}

/** 서버가 내려 주는 index.html이 이 빌드의 것인지(자산 해시 비교) */
export async function verifyServedBuild(base, distDir) {
  const local = readFileSync(path.join(distDir, 'index.html'), 'utf8');
  const res = await fetch(`${base}/`);
  const served = await res.text();
  const assets = (s) => [...s.matchAll(/assets\/[\w.-]+\.(?:js|css)/g)].map((m) => m[0]).sort();
  const a = assets(local);
  const b = assets(served);
  return { ok: a.length > 0 && JSON.stringify(a) === JSON.stringify(b), local: a, served: b };
}

/* ───────────── TCP 중계 (망 끊김 흉내) ───────────── */

export async function createLinkProxy({ listenPort, targetPort, host = '127.0.0.1', label = 'link' }) {
  const pairs = new Set();
  let mode = 'pass';
  const stats = { accepted: 0, refused: 0, cut: 0, holed: 0 };
  const events = [];
  const note = (what) => events.push({ at: Date.now(), what });
  const server = net.createServer((client) => {
    client.on('error', () => {});
    if (mode === 'refuse') {
      stats.refused++;
      client.resetAndDestroy?.() ?? client.destroy();
      return;
    }
    stats.accepted++;
    const upstream = net.connect(targetPort, host);
    upstream.on('error', () => {});
    const pair = { client, upstream, holed: false, openedAt: Date.now() };
    pairs.add(pair);
    client.on('data', (d) => {
      if (!pair.holed && !upstream.destroyed) upstream.write(d);
    });
    upstream.on('data', (d) => {
      if (!pair.holed && !client.destroyed) client.write(d);
    });
    client.on('close', () => {
      pairs.delete(pair);
      upstream.destroy();
    });
    upstream.on('close', () => {
      // 막힌(좀비) 연결은 서버 쪽이 닫혀도 브라우저 쪽에 알리지 않는다 — 반쯤 열린 상태 유지
      if (pair.holed) return;
      pairs.delete(pair);
      client.destroy();
    });
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(listenPort, host, resolve);
  });
  return {
    label,
    port: listenPort,
    base: `http://${host}:${listenPort}`,
    stats,
    events,
    get mode() {
      return mode;
    },
    /** 'pass' | 'refuse' */
    setMode(m) {
      mode = m;
      note(`mode=${m}`);
    },
    /** 지금 연결을 모두 양쪽에서 끊는다. 끊은 연결 수 */
    cut() {
      let n = 0;
      for (const p of [...pairs]) {
        n++;
        p.holed = false;
        p.client.destroy();
        p.upstream.destroy();
      }
      pairs.clear();
      stats.cut += n;
      note(`cut ${n}`);
      return n;
    },
    /** 지금 연결을 열어 둔 채 데이터만 버린다(좀비). 막은 연결 수 */
    blackhole() {
      let n = 0;
      for (const p of pairs) {
        if (!p.holed) {
          p.holed = true;
          n++;
        }
      }
      stats.holed += n;
      note(`blackhole ${n}`);
      return n;
    },
    openCount() {
      return [...pairs].filter((p) => !p.holed).length;
    },
    async close() {
      for (const p of [...pairs]) {
        p.client.destroy();
        p.upstream.destroy();
      }
      pairs.clear();
      await new Promise((r) => server.close(() => r()));
    },
  };
}

/* ───────────── 화면 잠금·앱 전환 흉내 ───────────── */

/** document.visibilityState/hidden을 덮어쓰고 visibilitychange를 디스패치한다 */
export function setPageVisibility(page, state) {
  return page.evaluate((s) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => s });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => s === 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    if (s === 'hidden') window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    else window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    return document.visibilityState;
  }, state);
}

/** CDP로 페이지 생명주기 상태(frozen/active)를 바꾼다. 실패하면 오류 문자열 */
export async function setLifecycle(cdp, state) {
  try {
    await cdp.send('Page.setWebLifecycleState', { state });
    return null;
  } catch (e) {
    return String(e?.message ?? e);
  }
}

/* ───────────── 회전 흉내 ───────────── */

/** 같은 페이지의 뷰포트를 바꾸고 orientationchange를 디스패치한다(실제 방향 센서·주소창 변화는 없음) */
export async function rotate(page, viewport) {
  await page.setViewportSize(viewport);
  await page.evaluate(() => {
    window.dispatchEvent(new Event('orientationchange'));
  });
  await page.waitForTimeout(350);
}

/* ───────────── 화면 안 보임 측정 ───────────── */

/**
 * 요소들이 지금 보이는 영역(visualViewport) 안에 온전히 있고 다른 요소에 가려지지 않는지.
 * sels: {이름: 선택자}. 각 항목: {top,bottom,left,right, inViewport, occludedBy}
 */
export function visibleInViewport(page, sels) {
  return page.evaluate((sels) => {
    const vv = window.visualViewport;
    const vTop = vv ? vv.offsetTop : 0;
    const vH = vv ? vv.height : window.innerHeight;
    const vLeft = vv ? vv.offsetLeft : 0;
    const vW = vv ? vv.width : window.innerWidth;
    const out = { viewport: { innerWidth: window.innerWidth, innerHeight: window.innerHeight, vvTop: Math.round(vTop), vvHeight: Math.round(vH), vvWidth: Math.round(vW), scrollY: Math.round(window.scrollY) }, items: {} };
    for (const [name, sel] of Object.entries(sels)) {
      const el = document.querySelector(sel);
      if (!el) {
        out.items[name] = { found: false, sel };
        continue;
      }
      const r = el.getBoundingClientRect();
      const inViewport = r.height > 0 && r.top >= vTop - 1 && r.bottom <= vTop + vH + 1 && r.left >= vLeft - 1 && r.right <= vLeft + vW + 1;
      // 가운데 점이 다른 요소(고정 막대 등)에 가려졌는지
      const cx = Math.min(Math.max(r.left + r.width / 2, 0), window.innerWidth - 1);
      const cy = Math.min(Math.max(r.top + r.height / 2, 0), window.innerHeight - 1);
      const hit = document.elementFromPoint(cx, cy);
      const covered = hit && hit !== el && !el.contains(hit) && !hit.contains(el);
      const occludedBy = covered ? `${hit.tagName.toLowerCase()}${hit.className && typeof hit.className === 'string' ? '.' + hit.className.split(' ').slice(0, 2).join('.') : ''}` : null;
      out.items[name] = { found: true, sel, top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), inViewport, occludedBy, visible: inViewport && !occludedBy };
    }
    out.kbAttr = document.documentElement.hasAttribute('data-kb');
    out.kbVar = getComputedStyle(document.documentElement).getPropertyValue('--kb').trim() || null;
    out.dockH = getComputedStyle(document.documentElement).getPropertyValue('--dock-h').trim() || null;
    out.active = document.activeElement ? document.activeElement.id || document.activeElement.tagName.toLowerCase() : null;
    return out;
  }, sels);
}

/**
 * iOS Safari 방식(레이아웃 뷰포트는 그대로, visualViewport만 줄어듦)을 JS 수준에서 흉내:
 * 지금 visualViewport 객체에 height/offsetTop을 덮어쓰고 resize를 디스패치한다. restore()로 되돌린다.
 */
export function fakeVisualViewport(page, { height, offsetTop = 0 }) {
  return page.evaluate(
    ({ height, offsetTop }) => {
      const vv = window.visualViewport;
      if (!vv) return false;
      Object.defineProperty(vv, 'height', { configurable: true, get: () => height });
      Object.defineProperty(vv, 'offsetTop', { configurable: true, get: () => offsetTop });
      vv.dispatchEvent(new Event('resize'));
      return true;
    },
    { height, offsetTop },
  );
}

export function restoreVisualViewport(page) {
  return page.evaluate(() => {
    const vv = window.visualViewport;
    if (!vv) return false;
    delete vv.height;
    delete vv.offsetTop;
    vv.dispatchEvent(new Event('resize'));
    return true;
  });
}

/* ───────────── 페이지 안 이벤트 기록 ───────────── */

/** composition·focus·visibility·online 이벤트를 window.__devlog에 쌓는다(페이지 로드마다 다시 설치) */
export async function installEventLog(ctx) {
  await ctx.addInitScript(() => {
    const log = [];
    Object.defineProperty(window, '__devlog', { value: log, configurable: true });
    const t0 = performance.timeOrigin;
    const push = (type, extra) => log.push({ type, at: Math.round(t0 + performance.now()), ...extra });
    for (const t of ['compositionstart', 'compositionupdate', 'compositionend']) {
      document.addEventListener(t, (e) => push(t, { data: e.data, target: e.target?.id ?? null }), true);
    }
    document.addEventListener('focusout', (e) => push('focusout', { target: e.target?.id || e.target?.tagName || null }), true);
    document.addEventListener('focusin', (e) => push('focusin', { target: e.target?.id || e.target?.className || e.target?.tagName || null }), true);
    document.addEventListener('visibilitychange', () => push('visibilitychange', { state: document.visibilityState }));
    window.addEventListener('online', () => push('online'));
    window.addEventListener('offline', () => push('offline'));
  });
}

export function readEventLog(page, since = 0) {
  return page.evaluate((since) => (window.__devlog ?? []).filter((e) => e.at >= since), since).catch(() => []);
}
