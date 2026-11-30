/**
 * E2E 공용 도우미 — 시나리오 기록기, 페이지 감시(콘솔·페이지 오류·WebSocket 프레임), 견고한 셀렉터, 화면 점검.
 *
 * 셀렉터 원칙: data-testid 를 먼저 쓰고, 없거나 바뀌면 역할·접근성 이름(텍스트) 기반 대체로 찾는다.
 * 어떤 전략으로 찾았는지 기록해(report.json 의 selectors) testid 변경을 추적한다.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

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

  note(text) {
    this.notes.push(text);
  }

  async shot(page, name, opts = {}) {
    const dir = join(this.ctx.outDir, 'screens');
    mkdirSync(dir, { recursive: true });
    const file = join(dir, `${this.id}-${name}.png`.replace(/[^\w.\-가-힣]/g, '_'));
    await page.screenshot({ path: file, fullPage: !!opts.fullPage, animations: 'disabled', timeout: 15000 });
    const rel = file.slice(this.ctx.root.length + 1);
    this.screens.push(rel);
    return rel;
  }

  finish(errorOrNull) {
    this.ms = Date.now() - this.t0;
    if (errorOrNull) this.error = String(errorOrNull?.message ?? errorOrNull).slice(0, 2000);
    this.status = this.failed || errorOrNull ? 'fail' : 'pass';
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
      screenshots: this.screens,
      ...(this.extra ?? {}),
    };
  }
}

// ─────────────────────────────────────────────────────────────
// 페이지 감시: 콘솔 오류·페이지 오류·WebSocket 프레임
// ─────────────────────────────────────────────────────────────

export function monitor(page, label) {
  const m = { label, consoleErrors: [], pageErrors: [], sent: [], received: [], sockets: 0 };
  page.on('console', (msg) => {
    if (msg.type() === 'error') m.consoleErrors.push(msg.text().slice(0, 500));
  });
  page.on('pageerror', (err) => m.pageErrors.push(String(err?.message ?? err).slice(0, 500)));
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
    last = (await loc.innerText().catch(() => '')) || '';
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
