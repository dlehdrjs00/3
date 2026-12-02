/**
 * E2E 공용 도우미 — 시나리오 기록기, 페이지 감시(콘솔·페이지 오류·WebSocket 프레임), 견고한 셀렉터, 화면 점검.
 *
 * 셀렉터 원칙: data-testid 를 먼저 쓰고, 없거나 바뀌면 역할·접근성 이름(텍스트) 기반 대체로 찾는다.
 * 어떤 전략으로 찾았는지 기록해(report.json 의 selectors) testid 변경을 추적한다.
 */
import { mkdirSync } from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';
import { isCoreCheck, scenarioStatus, tagsOf } from './summary.mjs';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ─────────────────────────────────────────────────────────────
// 기록기
// ─────────────────────────────────────────────────────────────

export class Scenario {
  constructor(id, title, ctx) {
    this.id = id;
    this.title = title;
    this.ctx = ctx;
    this.steps = [];
    this.checks = [];
    this.screens = [];
    this.notes = [];
    this.status = 'pending';
    this.t0 = Date.now();
    this.failed = false;
  }

  log(msg) {
    if (!this.ctx.quiet) console.log(`  [${this.id}] ${msg}`);
  }

  /** 단계: 실패하면 예외를 다시 던져 시나리오를 멈춘다(기록·스크린숏은 남긴다) */
  async step(name, fn, { pages = [] } = {}) {
    const t = Date.now();
    this.log(`▸ ${name}`);
    try {
      const out = await fn();
      this.steps.push({ name, ok: true, ms: Date.now() - t, detail: typeof out === 'string' ? out : out?.detail });
      return out;
    } catch (e) {
      const shots = [];
      for (const [label, page] of pages) {
        try {
          shots.push(await this.shot(page, `FAIL-${label}`));
        } catch {
          /* 페이지가 이미 닫힘 */
        }
      }
      this.steps.push({ name, ok: false, ms: Date.now() - t, error: String(e?.message ?? e).slice(0, 1500), screenshots: shots });
      this.failed = true;
      this.log(`✕ ${name}: ${String(e?.message ?? e).split('\n')[0]}`);
      throw e;
    }
  }

  /**
   * 점검: ok=false 면 시나리오 실패로 집계(계속 진행).
   *  level 'warn'  — 실패로 세지 않는 관찰.
   *  level 'known' — 이미 보고한 제품 버그(bugId). 실패해도 종료 코드에 넣지 않고 'known' 으로 남긴다(고쳐지면 통과로 바뀐다).
   */
  check(name, ok, detail, level = 'error', bugId) {
    this.checks.push({ name, ok: !!ok, level, detail, ...(bugId ? { bugId } : {}) });
    if (!ok && level === 'error') this.failed = true;
    if (!ok && level === 'known') this.known = (this.known ?? 0) + 1;
    const mark = ok ? '✓' : level === 'warn' ? '△' : level === 'known' ? `◇(알려진 문제 ${bugId ?? ''})` : '✕';
    this.log(`${mark} ${name}${detail && !ok ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail).slice(0, 300)}` : ''}`);
    return !!ok;
  }

  /**
   * 건너뜀(7차): 이 엔진·이 프로필에서 뜻이 없거나 전제를 만들 수 없는 점검. 통과로 세지 않고 요약에 따로 센다(level 'skip').
   * reason 은 왜 건너뛰었는지(예: 'Chromium 전용 감지 방법', '회전 전 화면 밖 전제를 만들지 못함').
   * 건너뜀이 하나라도 있으면 시나리오 상태는 'pass' 가 아니라 'pass-skip'(R7-SKIP-HIDDEN-IN-SCENARIO-PASS — e2e/lib/summary.mjs).
   * core: 핵심 흐름 점검인가. 기본은 이름의 태그로 판정([F1-…]~[F6-…]·[D7-…]) — 핵심 흐름 건너뜀은 실행 종료 코드 4.
   */
  skip(name, reason, detail, { core } = {}) {
    const isCore = core ?? isCoreCheck(name);
    this.checks.push({ name, ok: false, level: 'skip', reason, detail, core: isCore });
    this.log(`–(건너뜀${isCore ? '·핵심 흐름' : ''}) ${name} — ${reason}`);
    return false;
  }

  note(text) {
    this.notes.push(text);
  }

  async shot(page, name, opts = {}) {
    const dir = join(this.ctx.outDir, 'screens');
    mkdirSync(dir, { recursive: true });
    const file = join(dir, `${this.id}-${name}.png`.replace(/[^\w.\-가-힣]/g, '_'));
    await page.screenshot({ path: file, fullPage: !!opts.fullPage, animations: 'disabled', timeout: 15000 });
    // --out 이 저장소 밖이면 절대 경로로 남긴다
    const r = relative(this.ctx.root, file);
    const rel = r && !r.startsWith('..') && !isAbsolute(r) ? r : file;
    this.screens.push(rel);
    return rel;
  }

  finish(errorOrNull) {
    this.ms = Date.now() - this.t0;
    if (errorOrNull) this.error = String(errorOrNull?.message ?? errorOrNull).slice(0, 2000);
    // 실패 > 건너뜀 있음('pass-skip' — 통과로 세지 않음) > 통과
    this.status = scenarioStatus({ failed: this.failed, error: errorOrNull, checks: this.checks });
    return this.toJSON();
  }

  toJSON() {
    return {
      id: this.id,
      title: this.title,
      status: this.status,
      ms: this.ms,
      error: this.error,
      steps: this.steps,
      checks: this.checks,
      notes: this.notes,
      knownIssues: this.checks.filter((c) => !c.ok && c.level === 'known').map((c) => ({ bugId: c.bugId, check: c.name })),
      skipped: this.checks.filter((c) => c.level === 'skip').map((c) => ({ check: c.name, reason: c.reason, core: !!c.core, tags: tagsOf(c.name) })),
      screenshots: this.screens,
      ...(this.extra ?? {}),
    };
  }
}

// ─────────────────────────────────────────────────────────────
// 페이지 감시: 콘솔 오류·페이지 오류·WebSocket 프레임
// ─────────────────────────────────────────────────────────────

export function monitor(page, label) {
  const m = { label, consoleErrors: [], pageErrors: [], badResponses: [], sent: [], received: [], sockets: 0 };
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    // 자원 404 등은 글자에 주소가 없다 — 위치(url)를 붙인다
    const loc = msg.location?.()?.url;
    const text = msg.text().slice(0, 500);
    m.consoleErrors.push(loc && /Failed to load resource/.test(text) ? `${text} [${loc}]` : text);
  });
  page.on('pageerror', (err) => m.pageErrors.push(String(err?.message ?? err).slice(0, 500)));
  page.on('response', (r) => {
    if (r.status() >= 400) m.badResponses.push({ url: r.url(), status: r.status() });
  });
  page.on('websocket', (ws) => {
    m.sockets++;
    ws.on('framesent', (f) => {
      const j = safeJson(f.payload);
      if (j) m.sent.push({ at: Date.now(), msg: j });
    });
    ws.on('framereceived', (f) => {
      const j = safeJson(f.payload);
      if (j) m.received.push({ at: Date.now(), msg: j });
    });
  });
  return m;
}

function safeJson(p) {
  if (typeof p !== 'string') return null;
  try {
    return JSON.parse(p);
  } catch {
    return null;
  }
}

/** 보낸 명령(t:'cmd') 중 type 이 같은 것 개수 */
export function sentCommands(m, type) {
  return m.sent.filter((f) => f.msg.t === 'cmd' && (!type || f.msg.type === type));
}

/** since(인덱스) 이후에 받은 영수증 중 type 이 맞는 첫 것을 기다린다 */
export async function waitReceipt(m, since, type, timeout = 10000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    for (let i = since; i < m.received.length; i++) {
      const msg = m.received[i].msg;
      if (msg.t === 'receipt' && (!type || msg.receipt?.type === type)) return msg.receipt;
    }
    await sleep(50);
  }
  throw new Error(`영수증(${type}) 을 ${timeout}ms 안에 받지 못했다`);
}

/** 받은 뷰(joined/receipt/view) 전부 */
export function receivedViews(m) {
  const out = [];
  for (const f of m.received) {
    const msg = f.msg;
    if (msg.t === 'joined' && msg.result?.view) out.push(msg.result.view);
    else if ((msg.t === 'receipt' || msg.t === 'view') && msg.view) out.push(msg.view);
    else if (msg.t === 'created' && Array.isArray(msg.claimed)) for (const c of msg.claimed) if (c.view) out.push(c.view);
  }
  return out;
}

/** 객체의 모든 키 경로(깊이 우선) — 정보 분리 점검용 */
export function findKeys(obj, keys, path = '$', out = [], depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 14) return out;
  for (const [k, v] of Object.entries(obj)) {
    const p = `${path}.${k}`;
    if (keys.includes(k)) out.push(p);
    if (v && typeof v === 'object') findKeys(v, keys, p, out, depth + 1);
  }
  return out;
}

// ─────────────────────────────────────────────────────────────
// 셀렉터 — testid 우선, 역할·텍스트 대체
// ─────────────────────────────────────────────────────────────

export const selectorLog = [];

/**
 * candidates: [{ how:'testid'|'role'|'text'|'css', loc: Locator }]
 * 보이는 요소가 있는 첫 후보를 timeout 안에 찾는다.
 */
export async function pick(what, candidates, { timeout = 10000, visible = true } = {}) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    for (const c of candidates) {
      const loc = c.loc;
      const n = await loc.count().catch(() => 0);
      if (n === 0) continue;
      for (let i = 0; i < Math.min(n, 12); i++) {
        const el = loc.nth(i);
        if (!visible || (await el.isVisible().catch(() => false))) {
          if (c !== candidates[0]) {
            // 7차: 경쟁 상태 — 첫 후보(testid)가 앞서 잰 순간에만 없거나 안 보였을 수 있다(같은 요소가 막 그려지는 중).
            // 첫 후보를 한 번 더 보고 지금 보이면 그것을 쓴다 — 대체 기록은 testid 가 정말 없을 때만 남긴다.
            const first = candidates[0].loc;
            const fn = await first.count().catch(() => 0);
            for (let j = 0; j < Math.min(fn, 12); j++) {
              const fe = first.nth(j);
              if (!visible || (await fe.isVisible().catch(() => false))) {
                selectorLog.push({ what, how: candidates[0].how, fallback: false, raced: true });
                return fe;
              }
            }
          }
          selectorLog.push({ what, how: c.how, fallback: c.how !== candidates[0].how });
          return el;
        }
      }
    }
    await sleep(100);
  }
  throw new Error(`찾지 못함: ${what} (시도: ${candidates.map((c) => c.how).join(', ')})`);
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 과거 행동 버튼: data-testid=past-action-<type> + data-payload, 대체: 접근성 이름 */
export function pastActionCandidates(page, type, payload, nameRe) {
  const c = [];
  if (payload !== undefined) c.push({ how: 'testid', loc: page.locator(`[data-testid="past-action-${type}"][data-payload='${JSON.stringify(payload)}']`) });
  else c.push({ how: 'testid', loc: page.locator(`[data-testid="past-action-${type}"]`) });
  if (nameRe) c.push({ how: 'role', loc: page.getByRole('button', { name: nameRe }) });
  return c;
}

export async function pastAction(page, type, payload, nameRe, opts) {
  return pick(`past-action-${type} ${payload ? JSON.stringify(payload) : ''}`, pastActionCandidates(page, type, payload, nameRe), opts);
}

/** 과거 이동: past-move-<id> → 지도 g[data-node] → '…(으)로 이동' 버튼 */
export async function pastMove(page, nodeId, nodeName, opts) {
  return pick(`past-move-${nodeId}`, [
    { how: 'testid', loc: page.locator(`[data-testid="past-move-${nodeId}"]`) },
    { how: 'role', loc: page.getByRole('navigation', { name: '이동' }).getByRole('button', { name: new RegExp(esc(nodeName)) }) },
    { how: 'css', loc: page.locator(`[data-testid="past-map"] g[data-node="${nodeId}"][role="button"]`) },
  ], opts);
}

/** aria-disabled/disabled 가 풀릴 때까지 기다린다 */
export async function waitEnabled(loc, timeout = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const st = await loc.evaluate((el) => ({ ad: el.getAttribute('aria-disabled'), d: el.disabled === true, busy: el.getAttribute('aria-busy') })).catch(() => null);
    if (st && st.ad !== 'true' && !st.d && st.busy !== 'true') return true;
    await sleep(80);
  }
  throw new Error('버튼이 활성화되지 않았다');
}

/**
 * 누르고 서버 영수증을 확인한다. how: 'click' | 'tap' | 'enter' | 'space'
 * 반환: 영수증
 */
export async function press(loc, mon, type, how = 'click') {
  await waitEnabled(loc);
  await loc.scrollIntoViewIfNeeded().catch(() => {});
  const since = mon.received.length;
  if (how === 'tap') await loc.tap();
  else if (how === 'enter') {
    await loc.focus();
    await loc.page().keyboard.press('Enter');
  } else if (how === 'space') {
    await loc.focus();
    await loc.page().keyboard.press('Space');
  } else await loc.click();
  const r = await waitReceipt(mon, since, type);
  if (r.status !== 'committed') throw new Error(`${type} 영수증 ${r.status}: ${r.error?.code ?? ''} ${r.error?.message ?? ''}`);
  return r;
}

/** 로케이터 텍스트가 정규식과 맞을 때까지 */
export async function waitTextIn(loc, re, timeout = 10000) {
  const t0 = Date.now();
  let last = '';
  while (Date.now() - t0 < timeout) {
    last = (await loc.innerText({ timeout: Math.max(200, timeout - (Date.now() - t0)) }).catch(() => '')) || '';
    if (re.test(last)) return last;
    await sleep(100);
  }
  throw new Error(`글자 대기 실패 ${re} — 마지막: ${last.slice(0, 200)}`);
}

// ─────────────────────────────────────────────────────────────
// 화면 점검
// ─────────────────────────────────────────────────────────────

/** (a) 가로 넘침: 문서 scrollWidth 와, SVG 내부를 뺀 보이는 요소의 right 가 innerWidth 를 넘는지 */
export async function auditOverflow(page) {
  return page.evaluate(() => {
    const iw = window.innerWidth;
    const doc = document.documentElement;
    const offenders = [];
    const all = document.body.querySelectorAll('*');
    for (const el of all) {
      if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      // 화면 밖으로 의도적으로 숨긴 요소(sr-only 등: 1px 클립) 제외
      if (r.width <= 1 && r.height <= 1) continue;
      // 가로 스크롤 컨테이너 안의 요소는 그 컨테이너 기준
      let p = el.parentElement;
      let inScroller = false;
      while (p && p !== document.body) {
        const pcs = getComputedStyle(p);
        if ((pcs.overflowX === 'auto' || pcs.overflowX === 'scroll' || pcs.overflowX === 'hidden' || pcs.overflowX === 'clip') && p.getBoundingClientRect().right <= iw + 1) {
          inScroller = true;
          break;
        }
        p = p.parentElement;
      }
      if (inScroller) continue;
      if (r.right > iw + 1 || r.left < -1) {
        const id = el.id ? `#${el.id}` : '';
        const cls = typeof el.className === 'string' && el.className ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : '';
        offenders.push({ el: `${el.tagName.toLowerCase()}${id}${cls}`, left: Math.round(r.left), right: Math.round(r.right), text: (el.innerText || el.textContent || '').trim().slice(0, 40) });
      }
    }
    return { innerWidth: iw, scrollWidth: doc.scrollWidth, docOverflow: doc.scrollWidth > iw, offenders: offenders.slice(0, 15), offenderCount: offenders.length };
  });
}

/**
 * (b) 터치 목표: 보이는 button/a/input/select/textarea/summary/[role=button]/[role=tab] 가 44×44 이상인지.
 * 숨은 radio/checkbox 는 감싼 label 크기로 판정한다. 예외는 따로 모은다:
 *  - inline: 문장 안의 인라인 링크(WCAG 2.5.8 예외)
 */
export async function auditTouchTargets(page, min = 44) {
  return page.evaluate((min) => {
    const sel = 'button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab], [role=checkbox], [role=radio]';
    const els = [...document.querySelectorAll(sel)];
    const small = [];
    const exceptions = [];
    let total = 0;
    const seen = new Set();
    for (const el of els) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      if (el.closest('[aria-hidden="true"]') && !el.matches('[role=button]')) continue;
      let target = el;
      let r = el.getBoundingClientRect();
      const type = (el.getAttribute('type') || '').toLowerCase();
      const isInput = el.tagName === 'INPUT';
      if (isInput && (type === 'radio' || type === 'checkbox')) {
        const label = el.closest('label') || (el.id ? document.querySelector(`label[for="${el.id}"]`) : null);
        if (label) {
          target = label;
          r = label.getBoundingClientRect();
        }
      }
      if (r.width === 0 && r.height === 0) continue;
      // 화면 밖 sr-only(1px) 요소 — label 로 대체 못 한 것만 남는다
      if (r.width <= 1 || r.height <= 1) continue;
      if (seen.has(target)) continue;
      seen.add(target);
      total++;
      if (r.width + 0.5 >= min && r.height + 0.5 >= min) continue;
      const tag = el.tagName.toLowerCase();
      const name = (el.getAttribute('aria-label') || el.innerText || el.textContent || el.getAttribute('placeholder') || '').trim().replace(/\s+/g, ' ').slice(0, 50);
      const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 3).join('.') : (el.getAttribute('class') || '').split(/\s+/).slice(0, 2).join('.');
      const item = { el: `${tag}${cls ? '.' + cls : ''}${el.getAttribute('role') ? `[role=${el.getAttribute('role')}]` : ''}`, name, w: Math.round(r.width), h: Math.round(r.height) };
      // 인라인 링크(문장 속 a) 는 WCAG 2.5.8 예외
      const inline = tag === 'a' && getComputedStyle(el).display === 'inline' && el.parentElement && /^(P|LI|SPAN|TD)$/.test(el.parentElement.tagName);
      if (inline) exceptions.push({ ...item, why: '문장 속 인라인 링크(WCAG 2.5.8 예외)' });
      else small.push(item);
    }
    return { total, smallCount: small.length, small: small.slice(0, 30), exceptions };
  }, min);
}

/** 지금 초점 요소의 초점 링 여부(:focus-visible + outline/box-shadow, SVG 노드는 .pm-focus 고리) */
/** [nextFrames] 기본 상한(ms) — 이 안에 렌더링 프레임이 오지 않으면 그대로 실패한다(재시도 없음) */
export const NEXT_FRAMES_CAP_MS = 5000;

/**
 * 사용자가 보는 프레임까지 기다린다(8차 flaky8 — R8-WK-MEASURE-BEFORE-FRAME). requestAnimationFrame 콜백을 frames 번(기본 2) 받는다.
 * 첫 콜백은 다음 렌더링 갱신 안에서 돈다 — 그 갱신은 resize·미디어 쿼리 change 사건을 먼저 내고(그 처리 렌더가 마이크로태스크로 끝난 뒤)
 * rAF 를 부른다. 둘째 콜백은 그 다음 갱신이라, 첫 갱신의 레이아웃·그리기(사용자가 보는 화면)가 끝난 뒤다.
 * 왜: Playwright WebKit 26.6 은 (1) setViewportSize 뒤 resize·미디어 쿼리 change 를 다음 렌더링 갱신에서야 내고,
 * (2) Tab 초점 뒤 '초점 요소를 보이게 스크롤'을 레이아웃 뒤로 미룬다. 부하로 렌더링 갱신이 늦으면 그 전에 잰 DOM 은 아직 화면에
 * 그려진 적 없는 상태다(부하 탐침: 회전 뒤 400ms 측정 실패 65건 모두 resize 사건 전, 65건 모두 첫 rAF 에서 기대 상태 / Tab 직후 화면 밖
 * 6건 모두 첫 프레임이 그려지기 전에 화면 안 — docs/QA.md §12.10.3). 그래서 측정을 이 함수 뒤로 옮긴다 — 판정 조건은 그대로, 시간만 렌더링에 맞춘다.
 * 고정 대기가 아니라 조건 대기다: capMs 안에 frames 개가 오지 않으면 오류를 던진다(그 단계 실패).
 * @returns {Promise<{ frames: number, ms: number }>}
 */
export async function nextFrames(page, { frames = 2, capMs = NEXT_FRAMES_CAP_MS } = {}) {
  const r = await page.evaluate(
    ([frames, capMs]) =>
      new Promise((resolve) => {
        const t0 = performance.now();
        let got = 0;
        let done = false;
        const finish = (ok) => {
          if (done) return;
          done = true;
          resolve({ ok, frames: got, ms: Math.round(performance.now() - t0) });
        };
        const timer = setTimeout(() => finish(false), capMs);
        const tick = () => {
          if (done) return;
          got++;
          if (got >= frames) {
            clearTimeout(timer);
            finish(true);
          } else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    [frames, capMs],
  );
  if (!r.ok) throw new Error(`렌더링 프레임 ${frames}개를 ${capMs}ms 안에 받지 못했다(${r.frames}개) — 측정하지 않고 실패로 둔다`);
  return { frames: r.frames, ms: r.ms };
}

export async function focusInfo(page) {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return { tag: 'body', ring: false };
    const cs = getComputedStyle(el);
    const fv = (() => {
      try {
        return el.matches(':focus-visible');
      } catch {
        return null;
      }
    })();
    const outline = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0;
    const shadow = cs.boxShadow && cs.boxShadow !== 'none';
    let svgRing = false;
    const ring = el.querySelector?.(':scope > .pm-focus');
    if (ring) {
      const rc = getComputedStyle(ring);
      svgRing = rc.display !== 'none' && rc.visibility !== 'hidden' && parseFloat(rc.opacity || '1') > 0 && rc.stroke !== 'none' && parseFloat(rc.strokeWidth || '0') > 0;
    }
    // 숨은 radio/checkbox 는 감싼 label 이 고리를 그린다(:focus-within)
    let labelRing = false;
    const type = (el.getAttribute('type') || '').toLowerCase();
    if (el.tagName === 'INPUT' && (type === 'radio' || type === 'checkbox')) {
      const lab = el.closest('label');
      if (lab) {
        const lc = getComputedStyle(lab);
        labelRing = (lc.outlineStyle !== 'none' && parseFloat(lc.outlineWidth) > 0) || (lc.boxShadow && lc.boxShadow !== 'none');
      }
    }
    const name = (el.getAttribute('aria-label') || el.innerText || el.getAttribute('placeholder') || el.id || el.closest('label')?.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 60);
    const r = el.getBoundingClientRect();
    // 초점 요소 가운데 점을 다른 요소(고정 상단 막대 등)가 덮고 있는가 (WCAG 2.4.11)
    let obscuredBy = null;
    const cx = r.left + r.width / 2;
    const cy = r.top + Math.min(r.height / 2, 20);
    if (cy >= 0 && cy < window.innerHeight && cx >= 0 && cx < window.innerWidth) {
      const hit = document.elementFromPoint(cx, cy);
      const lab = el.closest('label');
      if (hit && hit !== el && !el.contains(hit) && !(lab && lab.contains(hit))) {
        const host = hit.closest('header, [class*="topbar"], [role="dialog"], [role="alertdialog"]') ?? hit;
        obscuredBy = `${host.tagName.toLowerCase()}${typeof host.className === 'string' && host.className ? '.' + host.className.split(/\s+/)[0] : ''}`;
      }
    }
    return {
      obscuredBy,
      tag: el.tagName.toLowerCase(),
      name,
      role: el.getAttribute('role'),
      type: type || null,
      testid: el.getAttribute('data-testid'),
      node: el.getAttribute('data-node'),
      payload: el.getAttribute('data-payload'),
      checked: 'checked' in el ? !!el.checked : null,
      focusVisible: fv,
      outline: outline ? `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}` : null,
      boxShadow: shadow ? cs.boxShadow.slice(0, 60) : null,
      svgRing,
      labelRing,
      inViewport: r.bottom > 0 && r.top < window.innerHeight,
      ring: !!(fv !== false && (outline || shadow || svgRing || labelRing)),
    };
  });
}

/** S6: .badge 마다 기호(.badge-sym)와 글자(.badge-text)가 둘 다 있는가 */
export async function auditBadges(page) {
  return page.evaluate(() => {
    const out = { total: 0, bad: [], samples: [] };
    for (const b of document.querySelectorAll('.badge')) {
      const cs = getComputedStyle(b);
      if (cs.display === 'none') continue;
      out.total++;
      const sym = b.querySelector('.badge-sym')?.textContent?.trim() ?? '';
      const text = b.querySelector('.badge-text')?.textContent?.trim() ?? '';
      if (out.samples.length < 12) out.samples.push(`${sym} ${text}`);
      if (!sym || !text) out.bad.push({ html: b.outerHTML.slice(0, 160), sym, text });
    }
    return out;
  });
}

export function deviceProfile(devices, name) {
  const d = devices[name];
  if (!d) return null;
  const { defaultBrowserType, ...rest } = d;
  return { name, engineNote: defaultBrowserType, ...rest };
}

/** 컨텍스트별 저장(localStorage)은 컨텍스트에 남는다 — 페이지를 새로 열어 '이어하기'를 시험할 때 사용 */
export async function newMonitoredPage(context, label, baseUrl, store) {
  const page = await context.newPage();
  const mon = monitor(page, label);
  store.push(mon);
  if (baseUrl) await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  return { page, mon };
}

// ─────────────────────────────────────────────────────────────
// 3차 재측정 점검 (2차 경고 E2E-1~7 · 새 배치) — 모두 순수 측정, 화면을 바꾸지 않는다(스크롤만 잠깐)
// ─────────────────────────────────────────────────────────────

/**
 * [FAV-1] '/favicon.ico 404 없음' 을 이 실행에서 판정할 수 있는가(8차 d7anchor — R8-FAV1-CHROMIUM-HOLLOW-PASS).
 * 0건이 '404 없음'의 증거가 되려면, 아이콘 링크가 없을 때 그 브라우저가 /favicon.ico 를 실제로 요청하고 그 404 를 우리가 볼 수
 * 있어야 한다. 탐침(아이콘 링크 없는 페이지·data: SVG 아이콘 페이지를 내주는 작은 서버, Playwright 1.63.0):
 *  - 전체 Chrome(Chrome for Testing 158, executablePath 로 띄운 헤드리스): 아이콘 링크 없는 페이지에서 서버가 /favicon.ico 를 받고
 *    콘솔에 'Failed to load resource … 404 … /favicon.ico' 가 남는다. data: SVG 아이콘 페이지에서는 요청하지 않는다 → 판정 가능.
 *  - Playwright 기본 헤드리스 셸(chromium_headless_shell 158)·Playwright WebKit 26.6: 아이콘 링크가 없어도 요청하지 않는다
 *    → 0건은 '요청 없음'일 뿐이라 판정할 수 없다(예전에는 Chromium 에서 이것을 통과로 셌다 — 헛통과).
 * 엔진 이름이 아니라 이 능력으로 가른다. executable 은 E2E_CHROMIUM_PATH·PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH 로 준 실행 파일(없으면 null).
 */
export function faviconCheckMode({ engine = 'chromium', executable = null } = {}) {
  if (engine !== 'chromium')
    return { decidable: false, why: `${engine}: Playwright ${engine} 헤드리스는 아이콘 링크가 없는 페이지에서도 /favicon.ico 를 요청하지 않는다(8차 탐침) — 0건으로 판정 불가, 통과로 세지 않음` };
  if (!executable)
    return { decidable: false, why: 'chromium 기본 헤드리스 셸: 아이콘 링크가 없는 페이지에서도 /favicon.ico 를 요청하지 않는다(8차 탐침) — 0건으로 판정 불가, 통과로 세지 않음(E2E_CHROMIUM_PATH 로 전체 Chrome 을 주면 점검)' };
  if (/headless[_-]?shell/i.test(executable))
    return { decidable: false, why: `E2E_CHROMIUM_PATH 가 헤드리스 셸(${executable})을 가리킴 — /favicon.ico 를 요청하지 않아 판정 불가, 통과로 세지 않음` };
  return { decidable: true, why: `전체 Chrome 실행 파일(${executable}) — 아이콘 링크가 없으면 /favicon.ico 를 요청하고 404 를 콘솔에 남긴다(8차 탐침)` };
}

/**
 * 콘솔·페이지 오류 점검. 파비콘(/favicon.ico) 요청·404 는 따로 떼어 [FAV-1] 점검으로 남긴다.
 * 3차: index.html 에 아이콘 링크가 없어 전체 Chrome(헤드리스 셸이 아닌 판)·실기기 브라우저가 /favicon.ico 를 요청해 404(경고).
 * 4차: <head> 에 data: SVG 아이콘 링크가 생겨 회귀 점검(error)으로 올렸다. 헤드리스 셸(기본)은 원래 /favicon.ico 를 요청하지
 * 않으므로 이 점검은 E2E_CHROMIUM_PATH(전체 Chrome)로 돌릴 때만 뜻이 있다. 파비콘 요청은 Playwright 의 page 'request'
 * 이벤트로 잡히지 않아(브라우저가 따로 보냄) 콘솔의 404 문장(주소 포함)과 HTTP 응답으로만 판정한다.
 * 같은 브라우저 안에서는 처음 연 페이지 한 번만 요청하는 일이 많다(파비콘 캐시) — 그래서 보통 S1 에서만 걸린다.
 * 8차 d7anchor: 판정 가능한 실행(faviconCheckMode — run.mjs 가 env.favicon 으로 넘김)에서만 점검하고, 그 밖에는 비핵심 건너뜀(사유 명시).
 * 판정할 수 없는 실행이라도 404 를 실제로 잡으면 실패로 남긴다.
 */
export function consoleErrorsCheck(sc, mons, label = '콘솔·페이지 오류 0') {
  const all = mons.flatMap((m) => [...m.consoleErrors.map((e) => `${m.label} console: ${e}`), ...m.pageErrors.map((e) => `${m.label} page: ${e}`)]);
  const isFavicon = (e) => /favicon\.ico/.test(e);
  const errs = all.filter((e) => !isFavicon(e));
  const favBadResponses = mons.flatMap((m) => m.badResponses.filter((r) => /\/favicon\.ico(\?|$)/.test(r.url)).map((r) => `${m.label} HTTP ${r.status} ${r.url}`));
  const fav = [...all.filter(isFavicon), ...favBadResponses];
  const bad = mons.flatMap((m) => m.badResponses.filter((r) => !/\/favicon\.ico(\?|$)/.test(r.url)).map((r) => `${m.label} HTTP ${r.status} ${r.url}`));
  sc.check(label, errs.length === 0 && bad.length === 0, [...errs, ...bad].slice(0, 10));
  // 8차 d7anchor: 0건이 '404 없음'의 증거가 되는 실행(전체 Chrome)에서만 점검한다. 헤드리스 셸·WebKit 은 아이콘 링크가 없어도
  // /favicon.ico 를 요청하지 않아 0건이 늘 나온다(헛통과) — 비핵심 건너뜀으로 사유를 남긴다. 404 를 실제로 잡으면 어느 실행이든 실패.
  const mode = sc.ctx?.favicon ?? faviconCheckMode({ engine: sc.ctx?.engine ?? 'chromium', executable: null });
  const favName = `[FAV-1] /favicon.ico 404 없음 (콘솔·HTTP 404 ${fav.length}건)`;
  if (mode.decidable || fav.length > 0) sc.check(favName, fav.length === 0, fav.slice(0, 3));
  else sc.skip(favName, mode.why);
  return { errs, fav, bad, favDecidable: !!mode.decidable };
}

/** [FAV-1] <head> 아이콘 링크: rel~=icon, data:image/svg+xml, 이미지로 그려지는가(naturalWidth > 0) */
export async function faviconLinkInfo(page) {
  return page.evaluate(async () => {
    const links = [...document.querySelectorAll('head link[rel~="icon"]')];
    const l = links[0];
    if (!l) return { count: 0 };
    const href = l.getAttribute('href') ?? '';
    const size = await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
      img.onerror = () => resolve({ w: 0, h: 0, error: true });
      img.src = l.href;
      setTimeout(() => resolve({ w: img.naturalWidth, h: img.naturalHeight, timeout: true }), 3000);
    });
    return { count: links.length, type: l.getAttribute('type'), scheme: href.slice(0, 19), external: !href.startsWith('data:'), ...size };
  });
}

/** 초점 요소의 표식(data-testid → id) — 회전 초점 유지 점검용 */
export async function activeKey(page) {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return { tag: 'body', testid: null, id: null, payload: null, text: '' };
    return {
      tag: el.tagName.toLowerCase(),
      testid: el.getAttribute('data-testid'),
      id: el.id || null,
      payload: el.getAttribute('data-payload'),
      text: (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40),
    };
  });
}

/**
 * (E2E-5) 버튼 글자가 낱말 중간(띄어쓰기 없는 두 글자 사이)에서 줄이 바뀌는 곳.
 * 글자 하나씩 Range 사각형의 top 을 비교한다. 화면 밖·1px(sr-only)·SVG 안 글자는 뺀다.
 */
export async function auditMidWordBreaks(page, selector = 'button, .btn, [role="button"]') {
  return page.evaluate((selector) => {
    const out = [];
    let checked = 0;
    const word = (c) => /[\p{L}\p{N}]/u.test(c);
    for (const el of document.querySelectorAll(selector)) {
      if (el.closest('svg')) continue;
      const er = el.getBoundingClientRect();
      if (er.width <= 2 || er.height <= 2) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      checked++;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = walker.nextNode())) {
        const pr = n.parentElement?.getBoundingClientRect();
        if (!pr || pr.width <= 2 || pr.height <= 2) continue;
        const t = n.textContent ?? '';
        let prev = null;
        for (let i = 0; i < t.length; i++) {
          const ch = t[i];
          if (!ch.trim()) {
            prev = null;
            continue;
          }
          const r = document.createRange();
          r.setStart(n, i);
          r.setEnd(n, i + 1);
          const rects = r.getClientRects();
          if (!rects.length) continue;
          const top = rects[0].top;
          if (prev && top > prev.top + 4 && word(prev.ch) && word(ch)) {
            out.push({ text: (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 48), at: `${prev.ch}|${ch}`, w: Math.round(er.width) });
          }
          prev = { ch, top };
        }
      }
    }
    return { checked, breaks: out.slice(0, 20), count: out.length };
  }, selector);
}

/** (E2E-7·E2E-3) 상단 막대: position, 높이 비율, 400px 내린 뒤 보이는지, html scroll-padding-top */
export async function topbarInfo(page) {
  return page.evaluate(async () => {
    const t = document.querySelector('.topbar');
    if (!t) return null;
    const html = document.documentElement;
    const pos = getComputedStyle(t).position;
    const h = t.getBoundingClientRect().height;
    const y0 = window.scrollY;
    const maxScroll = Math.max(0, html.scrollHeight - window.innerHeight);
    window.scrollTo({ top: Math.min(400, maxScroll), behavior: 'instant' });
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const r = t.getBoundingClientRect();
    const scrolledBy = Math.round(window.scrollY);
    const visibleAfterScroll = r.bottom > 0;
    window.scrollTo({ top: y0, behavior: 'instant' });
    return {
      position: pos,
      height: Math.round(h),
      viewportH: window.innerHeight,
      ratio: +(h / window.innerHeight).toFixed(2),
      scrolledBy,
      visibleAfterScroll,
      scrollPaddingTop: getComputedStyle(html).scrollPaddingTop,
    };
  });
}

/**
 * 과거 화면 첫 행동 버튼(#past-actions 안의 첫 '누를 수 있는' 버튼)의 문서 위치.
 * screens = top / innerHeight. 칸 순서(.past-grid > .past-slot)도 함께 돌려준다.
 */
export async function firstActionInfo(page) {
  return page.evaluate(() => {
    const vis = (el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 2 && r.height > 2 && cs.display !== 'none' && cs.visibility !== 'hidden';
    };
    const btns = [...document.querySelectorAll('#past-actions .pa-btn, #past-actions [data-testid^="past-action-"]')].filter(vis);
    const enabled = btns.filter((b) => b.getAttribute('aria-disabled') !== 'true' && !b.disabled);
    const first = enabled[0] ?? btns[0] ?? null;
    const slots = [...document.querySelectorAll('.past-grid > .past-slot')].map((s) => [...s.classList].find((c) => c.startsWith('past-slot-'))?.slice(10) ?? '?');
    const map = document.querySelector('[data-testid="past-map"]');
    const mapTop = map ? Math.round(map.getBoundingClientRect().top + window.scrollY) : null;
    if (!first) return { found: false, slots, mapTop, vh: window.innerHeight, vw: window.innerWidth };
    const r = first.getBoundingClientRect();
    const top = Math.round(r.top + window.scrollY);
    const bottom = Math.round(r.bottom + window.scrollY);
    return {
      found: true,
      label: (first.getAttribute('aria-label') || first.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 50),
      enabled: enabled.length > 0,
      top,
      bottom,
      vh: window.innerHeight,
      vw: window.innerWidth,
      screens: +(top / window.innerHeight).toFixed(2),
      slots,
      mapTop,
      actionsBeforeMap: mapTop === null ? null : top < mapTop,
    };
  });
}

/** (E2E-4) 화면 글자에 영문 'tick' 이 남았는가, '시각 N' 표기는 몇 개인가 */
export async function tickAudit(page, rootSelector = 'main') {
  return page.evaluate((sel) => {
    const root = document.querySelector(sel) ?? document.body;
    const text = root.innerText || '';
    const hits = [...text.matchAll(/[^\n]{0,20}\btick\b[^\n]{0,20}/gi)].map((m) => m[0].trim()).slice(0, 8);
    const sigak = [...text.matchAll(/시각 \d+/g)].length;
    return { hits, tickCount: hits.length, sigak };
  }, rootSelector);
}

/** 문서 맨 위로(측정 전 기준 맞추기) */
export async function scrollTop(page) {
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
}
