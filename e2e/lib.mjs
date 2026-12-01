/**
 * E2E 보조: 하니스 제어, 장치 에뮬레이션, 시나리오 기록, 화면 조작 도우미.
 * run.mjs 가 쓴다. 클라이언트·서버 코드는 읽기만 한다(DOM 고리는 클라이언트 담당이 제공한 것만 쓴다).
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
export const PW_PATH = process.env.PLAYWRIGHT_PATH || '/opt/node22/lib/node_modules/playwright';
export const { chromium, devices } = require(PW_PATH);
export const PW_VERSION = require(`${PW_PATH}/package.json`).version;

export const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = resolve(HERE, '..');
export const OUT = resolve(HERE, 'out');

/** 보이지 않는 문자는 소스에 직접 쓰지 않고 코드값으로 만든다 */
export const ZWSP = String.fromCharCode(0x200b);

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function parseJson(m) {
  try {
    return JSON.parse(typeof m === 'string' ? m : Buffer.from(m).toString('utf8'));
  } catch {
    return null;
  }
}

/** fn()이 참(또는 값)을 돌려줄 때까지 기다린다. 시간이 다 되면 마지막 값(거짓)을 돌려준다 */
export async function pollUntil(fn, timeoutMs = 5000, everyMs = 50) {
  const until = Date.now() + timeoutMs;
  let last;
  for (;;) {
    try {
      last = await fn();
    } catch {
      last = undefined;
    }
    if (last) return last;
    if (Date.now() >= until) return last;
    await sleep(everyMs);
  }
}

export async function mustPoll(fn, timeoutMs, what) {
  const v = await pollUntil(fn, timeoutMs);
  if (!v) throw new Error(`기다렸지만 오지 않음: ${what}`);
  return v;
}

// ---------------------------------------------------------------------------
// 하니스(e2e/harness.ts) 제어
// ---------------------------------------------------------------------------

export async function startHarness() {
  const child = spawn(resolve(ROOT, 'node_modules/.bin/tsx'), [resolve(HERE, 'harness.ts')], {
    cwd: ROOT,
    stdio: ['pipe', 'pipe', 'pipe'],
    // tsx → node 로 이어지는 프로세스 묶음 전체를 끝에 함께 끈다(process.kill(-pid))
    detached: true,
    env: { ...process.env, NODE_NO_WARNINGS: '1' },
  });
  let out = '';
  let err = '';
  const port = await new Promise((res, rej) => {
    const timer = setTimeout(() => rej(new Error(`하니스가 30초 안에 준비되지 않았어요.\n${out}\n${err}`)), 30_000);
    child.stdout.on('data', (d) => {
      out += d;
      const m = /\{"ready":true,"control":(\d+)\}/.exec(out);
      if (m) {
        clearTimeout(timer);
        res(Number(m[1]));
      }
    });
    child.stderr.on('data', (d) => {
      err += d;
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      rej(new Error(`하니스가 끝났어요(code ${code}).\n${err}`));
    });
  });
  let stopped = false;
  const base = `http://127.0.0.1:${port}`;
  async function req(method, path, body) {
    const r = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const j = await r.json();
    if (!r.ok) throw new Error(`하니스 ${method} ${path}: ${j.error ?? r.status}`);
    return j;
  }
  return {
    pid: child.pid,
    port,
    req,
    stderr: () => err,
    /** o.file = true: 임시 파일 DB(restart 뒤에도 기록이 남는다). 기본은 ':memory:' */
    async newServer(o = {}) {
      const { id, port: p } = await req('POST', '/servers', o.file ? { file: true } : {});
      return {
        id,
        port: p,
        base: `http://127.0.0.1:${p}`,
        advance: (ms) => req('POST', `/servers/${id}/advance`, { ms }),
        tick: () => req('POST', `/servers/${id}/tick`),
        now: () => req('GET', `/servers/${id}/now`),
        room: (roomId) => req('GET', `/servers/${id}/rooms/${encodeURIComponent(roomId)}`),
        /** DB 전체 방·좌석 수, 요청 기록 상태별 수 { rooms, seats, requests: {done, abandoned, purged} | null } */
        counts: () => req('GET', `/servers/${id}/counts`),
        /** 같은 포트·같은 DB로 닫았다 다시 띄운다(연결은 모두 끊긴다) */
        restart: () => req('POST', `/servers/${id}/restart`),
        log: () => req('GET', `/servers/${id}/log`),
        close: () => req('POST', `/servers/${id}/close`),
      };
    },
    dict: (version = 'current') => req('GET', `/dict/${encodeURIComponent(version)}`),
    stop() {
      if (stopped) return;
      stopped = true;
      try {
        child.stdin.end();
      } catch {
        // 무시
      }
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        try {
          child.kill('SIGTERM');
        } catch {
          // 무시
        }
      }
    },
  };
}

// ---------------------------------------------------------------------------
// 장치 에뮬레이션(전부 Chromium). WebKit·Firefox 는 설치되어 있지 않고 쓰지 않는다.
// ---------------------------------------------------------------------------

function strip(d) {
  const { defaultBrowserType: _ignored, ...rest } = d;
  return rest;
}

export const DEVICES = {
  pixel7: { label: 'Pixel 7 세로 412x839 (Android Chrome 에뮬레이션, Chromium)', opts: () => strip(devices['Pixel 7']) },
  'pixel7-land': { label: 'Pixel 7 가로 863x360 (Android Chrome 에뮬레이션, Chromium)', opts: () => strip(devices['Pixel 7 landscape']) },
  ipad: {
    label: 'iPad Pro 11 세로 834x1194 (뷰포트·UA·터치만 에뮬레이션, Chromium — WebKit 아님)',
    opts: () => strip(devices['iPad Pro 11']),
  },
  'ipad-land': {
    label: 'iPad Pro 11 가로 1194x834 (뷰포트·UA·터치만 에뮬레이션, Chromium — WebKit 아님)',
    opts: () => strip(devices['iPad Pro 11 landscape']),
  },
  phone360: {
    label: '작은 휴대폰 360x740 (Pixel 7 UA·터치, DPR 3, Chromium 에뮬레이션)',
    opts: () => ({
      viewport: { width: 360, height: 740 },
      screen: { width: 360, height: 740 },
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true,
      userAgent: devices['Pixel 7'].userAgent,
    }),
  },
  desktop: { label: '데스크톱 1280x800 (Chromium, 마우스·키보드)', opts: () => ({ viewport: { width: 1280, height: 800 } }) },
};

// ---------------------------------------------------------------------------
// 시나리오 기록
// ---------------------------------------------------------------------------

export class Scenario {
  constructor(id, title, browser) {
    this.id = id;
    this.title = title;
    this.browser = browser;
    this.checks = [];
    this.notes = [];
    this.env = [];
    this.shots = [];
    this.contexts = [];
    this.pages = [];
    this.pageErrors = [];
    this.consoleErrors = [];
    this.error = null;
    this.startedAt = Date.now();
    this.ms = 0;
  }

  ok(cond, label, detail) {
    const c = { ok: !!cond, label: String(label).replace(/\s+/g, ' ').trim() };
    if (detail !== undefined) c.detail = typeof detail === 'string' ? detail : JSON.stringify(detail);
    this.checks.push(c);
    console.log(`  ${c.ok ? '✓' : '✗'} ${c.label}${!c.ok && c.detail ? `  — ${c.detail}` : ''}`);
    return c.ok;
  }

  note(text) {
    this.notes.push(text);
    console.log(`  · ${text}`);
  }

  get passed() {
    return !this.error && this.checks.length > 0 && this.checks.every((c) => c.ok) && this.pageErrors.length === 0;
  }

  async context(kind, extra = {}) {
    const d = DEVICES[kind];
    if (!d) throw new Error(`모르는 장치 ${kind}`);
    if (!this.env.includes(d.label)) this.env.push(d.label);
    const opts = d.opts();
    const ctx = await this.browser.newContext({ ...opts, locale: 'ko-KR', timezoneId: 'Asia/Seoul', ...extra });
    ctx.__kind = kind;
    ctx.__touch = !!opts.hasTouch;
    this.contexts.push(ctx);
    return ctx;
  }

  /** 페이지 + WebSocket 가로채기(프레임 기록·끊기·붙잡기용). goto 전에 불러야 한다 */
  async page(ctx, name) {
    const page = await ctx.newPage();
    page.__name = name;
    page.__touch = ctx.__touch;
    page.__ctx = ctx;
    page.setDefaultTimeout(10_000);
    const rec = { sent: [], sentAt: [], recv: [], conns: [], control: {}, refused: 0, attempts: [], serverCloses: [] };
    page.__rec = rec;
    page.on('pageerror', (e) => this.pageErrors.push(`${name}: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') this.consoleErrors.push(`${name}: ${m.text()}`);
    });
    await tapSockets(page, rec);
    this.pages.push(page);
    return page;
  }

  async shot(page, name, fullPage = false) {
    const file = `${this.id}-${name}.png`;
    try {
      await page.screenshot({ path: resolve(OUT, file), fullPage });
      this.shots.push(`e2e/out/${file}`);
    } catch (e) {
      this.note(`스크린샷 실패 ${file}: ${e.message}`);
    }
    return `e2e/out/${file}`;
  }

  async closeAll() {
    for (const ctx of this.contexts) {
      try {
        await ctx.close();
      } catch {
        // 이미 닫힘
      }
    }
  }

  toJSON() {
    return {
      id: this.id,
      title: this.title,
      result: this.passed ? 'PASS' : 'FAIL',
      ms: this.ms,
      env: this.env,
      checks: this.checks,
      notes: this.notes,
      screenshots: this.shots,
      error: this.error,
      pageErrors: this.pageErrors,
      consoleErrors: this.consoleErrors,
    };
  }
}

/**
 * page.routeWebSocket 으로 /ws 를 가로챈다. 평소에는 그대로 전달하고 모든 프레임을 rec 에 기록한다.
 * rec.control.refuse = true 이면 새 연결을 서버에 잇지 않고 바로 닫는다(연결 실패 흉내). close 코드는 rec.control.refuseCode(기본 1011).
 * rec.control.flapMs = n 이면 새 연결을 받아 열어 준 뒤(서버에는 잇지 않음) n ms 뒤 1001로 닫는다(열리자마자 닫히는 연결 흉내).
 * rec.attempts 에는 모든 연결 시도 시각(Date.now)이 남는다.
 * rec.control.onClientMessage(json, raw, conn) 가 'handled' 를 돌려주면 서버로 보내지 않는다(붙잡기·끊기용).
 * rec.control.onServerMessage(json, raw, conn) 가 문자열을 돌려주면 그 문자열을 화면에 대신 보낸다(뷰 바꿔치기용),
 * 'handled' 면 화면에 보내지 않는다. rec.recv 에는 서버가 실제로 보낸 프레임이 남는다.
 * 서버가 먼저 닫은 연결은 rec.serverCloses 에 {code, at}로 남기고 같은 코드로 화면 쪽도 닫는다(제한 끊김 1008·1009·1013 감시용).
 * 화면 쪽이 닫히면 서버 쪽도 닫는다. 단 conn.keepServer = true 면 서버 쪽 연결을 그대로 둔다(옛 연결로 늦게 도착하는 프레임 흉내).
 */
export async function tapSockets(page, rec) {
  await page.routeWebSocket(/\/ws$/, (ws) => {
    const c = rec.control;
    rec.attempts.push(Date.now());
    if (c.flapMs) {
      setTimeout(() => {
        try {
          ws.close({ code: 1001, reason: 'e2e flap' });
        } catch {
          // 무시
        }
      }, c.flapMs);
      return;
    }
    if (c.refuse) {
      rec.refused += 1;
      ws.close({ code: c.refuseCode || 1011, reason: 'e2e refuse' });
      return;
    }
    const srv = ws.connectToServer();
    const conn = { ws, srv, open: true };
    rec.conns.push(conn);
    // 화면 쪽이 닫히면 서버 쪽도 닫는다(기본 전달과 같음). conn.keepServer 면 서버 쪽 옛 연결을 살려 둔다(늦은 프레임 흉내)
    ws.onClose((code, reason) => {
      conn.open = false;
      if (conn.keepServer) return;
      try {
        if (sendableCloseCode(code)) srv.close({ code, reason: reason || '' });
        else srv.close();
      } catch {
        // 이미 닫힘
      }
    });
    srv.onClose((code, reason) => {
      rec.serverCloses.push({ code: code ?? null, at: Date.now() });
      conn.open = false;
      try {
        if (sendableCloseCode(code)) ws.close({ code, reason: reason || '' });
        else ws.close();
      } catch {
        // 이미 닫힘
      }
    });
    ws.onMessage((m) => {
      const j = parseJson(m);
      rec.sent.push(j);
      rec.sentAt.push(Date.now());
      if (c.onClientMessage && c.onClientMessage(j, m, conn) === 'handled') return;
      srv.send(m);
    });
    srv.onMessage((m) => {
      const j = parseJson(m);
      rec.recv.push(j);
      if (c.onServerMessage) {
        const r = c.onServerMessage(j, m, conn);
        if (r === 'handled') return;
        if (typeof r === 'string') {
          ws.send(r);
          return;
        }
      }
      ws.send(m);
    });
  });
}

/** close 프레임에 실을 수 있는 코드인가(1005·1006·1015 등 예약 코드 제외) */
function sendableCloseCode(code) {
  return typeof code === 'number' && (code === 1000 || (code >= 1001 && code <= 1003) || (code >= 1007 && code <= 1014) || (code >= 3000 && code <= 4999));
}

/** 마지막 연결을 끊는다. 화면 쪽은 code 로 닫는다(서버가 제한으로 닫은 것 흉내: 1008·1009·1013) */
export function dropConnection(page, code = 4000) {
  const conn = page.__rec.conns[page.__rec.conns.length - 1];
  if (!conn) return false;
  try {
    conn.ws.close({ code, reason: 'e2e drop' });
  } catch {
    // 무시
  }
  try {
    conn.srv.close({ code: 4000, reason: 'e2e drop' });
  } catch {
    // 무시
  }
  return true;
}

/**
 * 화면 낭독기가 읽을 만한 글 변경을 모두 기록하는 초기화 스크립트(page.addInitScript 또는 page.evaluate 로 넣는다).
 * 낭독 영역 = aria-live polite·assertive 또는 role=status·alert 인 요소(그 안의 글 변경). 영역 밖에서 영역째 넣은 것은 세지 않는다
 * (새로 넣은 낭독 영역의 처음 글은 보통 읽히지 않는다). 빈 글로 비우는 것도 세지 않는다.
 * window.__reads = [{ region: '#live' 또는 '.첫 클래스', text }]. 같은 사실이 두 번 읽히는지(낭독 영역 + announce 등) 세는 데 쓴다.
 */
export function readSpyInit() {
  window.__reads = [];
  if (window.__readObs) window.__readObs.disconnect();
  const regionOf = (node) => {
    for (let n = node; n && n.nodeType === 1; n = n.parentElement) {
      const live = n.getAttribute('aria-live');
      if (live === 'off') return null;
      const role = n.getAttribute('role');
      if (live === 'polite' || live === 'assertive' || role === 'status' || role === 'alert') return n;
    }
    return null;
  };
  const name = (el) => (el.id ? `#${el.id}` : `.${String(el.className).split(' ')[0]}`);
  window.__readObs = new MutationObserver((muts) => {
    for (const m of muts) {
      const target = m.type === 'characterData' ? m.target.parentElement : m.target;
      const region = target ? regionOf(target) : null;
      if (!region) continue;
      let text = '';
      if (m.type === 'characterData') text = m.target.data || '';
      else for (const n of m.addedNodes) text += n.textContent || '';
      text = text.replace(/\s+/g, ' ').trim();
      if (text) window.__reads.push({ region: name(region), text: text.slice(0, 160) });
    }
  });
  window.__readObs.observe(document, { childList: true, subtree: true, characterData: true });
}
/** readSpyInit 이 모은 기록. re 를 주면 글이 맞는 것만 */
export async function readLog(page, re = null) {
  const all = await page.evaluate(() => window.__reads ?? []);
  return re ? all.filter((r) => re.test(r.text)) : all;
}

export const isSendCmd = (j) => !!j && j.t === 'cmd' && j.env && j.env.type === 'send';
export const sendCmds = (page) => page.__rec.sent.filter(isSendCmd);
export const sendResults = (page) => page.__rec.recv.filter((j) => j && j.t === 'cmdResult' && j.response?.outcome?.type === 'send');

// ---------------------------------------------------------------------------
// 화면 조작
// ---------------------------------------------------------------------------

/** 터치 장치면 tap, 아니면 click */
export async function press(page, locator, opts) {
  if (page.__touch) await locator.tap(opts);
  else await locator.click(opts);
}

export function roomIdOf(page) {
  const m = /#\/room\/([A-Za-z0-9_-]+)$/.exec(page.url());
  return m ? m[1] : null;
}

export async function createRoom(srv, A) {
  await A.goto(`${srv.base}/#/`);
  await press(A, A.getByRole('button', { name: '방 만들기' }));
  await A.locator('.big-code').waitFor();
  const code = (await A.locator('.big-code').innerText()).trim();
  return { code, roomId: roomIdOf(A) };
}

export async function joinByForm(srv, B, code) {
  await B.goto(`${srv.base}/#/`);
  await B.locator('#join-code').fill(code.toLowerCase());
  await press(B, B.getByRole('button', { name: '초대 코드로 들어가기' }));
  await B.locator('.big-code').waitFor();
}

export async function joinByLink(srv, B, code) {
  await B.goto(`${srv.base}/#/join/${code}`);
  await B.locator('.big-code').waitFor();
}

export async function startBoth(A, B) {
  await A.locator('.start-btn:not([disabled])').waitFor();
  await press(A, A.locator('.start-btn'));
  await B.locator('.seat-row').first().getByText('✓ 준비').waitFor();
  await B.locator('.start-btn:not([disabled])').waitFor();
  await press(B, B.locator('.start-btn'));
  await A.locator('.chat-layout').waitFor();
  await B.locator('.chat-layout').waitFor();
}

/** 방 만들기 → (폼 또는 링크로) 입장 → (카드 선택) → 둘 다 시작 */
export async function setupRoom(s, srv, A, B, o = {}) {
  const label = o.label ? `${o.label}: ` : '';
  const { code, roomId } = await createRoom(srv, A);
  s.ok(/^[A-HJ-NP-Z2-9]{6}$/.test(code) && !!roomId, `${label}A 방 만들기 → 초대 코드 6자 ${code}`);
  if (o.viaForm) await joinByForm(srv, B, code);
  else await joinByLink(srv, B, code);
  s.ok((await B.locator('.big-code').innerText()).trim() === code, `${label}B ${o.viaForm ? '코드 입력(소문자)' : '초대 링크'}로 입장 → 같은 로비`);
  await A.locator('.seat-row').nth(1).getByText('● 들어옴').waitFor();
  if (o.card) {
    const P = o.cardBy === 'B' ? B : A;
    const Q = P === A ? B : A;
    await press(P, P.locator(`.start-card[data-card="${o.card}"]`));
    await Q.locator(`.start-card[data-card="${o.card}"][aria-checked="true"]`).waitFor();
    await P.locator(`.start-card[data-card="${o.card}"][aria-checked="true"]`).waitFor();
    s.ok(true, `${label}${o.cardBy === 'B' ? 'B' : 'A'}가 카드 '${o.card}' 선택 → 양쪽 로비에 선택 표시`);
  }
  await startBoth(A, B);
  s.ok(true, `${label}둘 다 [시작] → 양쪽 대화 화면`);
  return { code, roomId };
}

export async function chooseSense(page, surface, lexemeId) {
  for (let i = 0; i < 6; i++) {
    const rows = page.locator(`.sense-row[aria-label='"${surface}" 뜻 고르기']`);
    const n = await rows.count();
    let clicked = false;
    for (let k = 0; k < n; k++) {
      const btn = rows.nth(k).locator(`button[data-lex="${lexemeId}"]`);
      if ((await btn.count()) === 0) continue;
      const pressed = await btn.getAttribute('aria-pressed');
      if (pressed === 'true') continue;
      await press(page, btn);
      clicked = true;
      break;
    }
    if (!clicked) return;
  }
}

/**
 * 화면 입력으로 보내고 서버 결과까지 기다린다.
 * 반환: { response, receipt, previewText, chips, payload }
 */
export async function sendText(from, to, text, o = {}) {
  const input = o.input ?? '#chat-input';
  const preview = o.preview ?? '#chat-preview';
  const nMine = await from.locator('.msg.mine').count();
  const nTheirs = to ? await to.locator('.msg.theirs').count() : 0;
  const nRes = sendResults(from).length;
  const nCmd = sendCmds(from).length;
  if (o.fill !== false) await from.locator(input).fill(text);
  for (const c of o.choices ?? []) await chooseSense(from, c.surface, c.lexemeId);
  const btn = from.locator('.send-btn');
  const enabled = await pollUntil(async () => !(await btn.isDisabled()), 3000);
  const previewText = await from.locator(preview).innerText();
  if (!enabled) throw new Error(`보내기 버튼이 비활성: "${text}" — ${previewText}`);
  const chips = await from.locator('.morph-row .chip').allInnerTexts();
  await press(from, btn);
  const res = await mustPoll(() => sendResults(from)[nRes], 10_000, `"${text}" 서버 응답`);
  const payload = sendCmds(from)[nCmd]?.env?.payload ?? null;
  if (res.response.outcome.status === 'accepted') {
    await from.locator('.msg.mine').nth(nMine).waitFor();
    if (to) await to.locator('.msg.theirs').nth(nTheirs).waitFor();
  }
  return { response: res.response, receipt: res.response.outcome.receipt ?? null, previewText, chips, payload };
}

/** 주머니 칩 숫자(.pchip[data-pocket][data-lex] .num). 칩이 없으면 null */
export async function readPockets(page, lexes) {
  return page.evaluate((ids) => {
    const out = {};
    for (const id of ids) {
      let src = 'chip';
      const q = (side) => {
        const el = document.querySelector(`.pchip[data-pocket="${side}"][data-lex="${CSS.escape(id)}"] .num`);
        if (el) return Number(el.textContent);
        // 주목 칩이 없는 낱말(움직이지 않았고 초안·손 내밀기에도 없음)은 전체 주머니 표에서 읽는다
        const td = document.querySelector(`.pocket-table td[data-pocket="${side}"][data-lex="${CSS.escape(id)}"]`);
        if (!td) return null;
        src = 'table';
        const m = /\d+/.exec(td.textContent || '');
        return m ? Number(m[0]) : null;
      };
      out[id] = { mine: q('mine'), theirs: q('theirs') };
      out[id].src = src;
    }
    return out;
  }, lexes);
}

/** expected: { lexemeId: [A잔액, B잔액] } — A 화면 mine/theirs = A/B, B 화면 mine/theirs = B/A */
export async function expectPockets(s, A, B, expected, label) {
  const ids = Object.keys(expected);
  let last = null;
  const ok = await pollUntil(async () => {
    const a = await readPockets(A, ids);
    const b = B ? await readPockets(B, ids) : null;
    last = { a, b };
    return ids.every((id) => {
      const [x, y] = expected[id];
      const okA = a[id].mine === x && a[id].theirs === y;
      const okB = !b || (b[id].mine === y && b[id].theirs === x);
      return okA && okB;
    });
  }, 5000);
  const detail = ids
    .map((id) => {
      const a = last?.a?.[id];
      const b = last?.b?.[id];
      return `${id}: A화면 ${a?.mine}:${a?.theirs}${b ? ` / B화면 ${b.mine}:${b.theirs}` : ''} (기대 A:B ${expected[id][0]}:${expected[id][1]})`;
    })
    .join(', ');
  const fromTable = ids.filter((id) => last?.a?.[id]?.src === 'table' || last?.b?.[id]?.src === 'table');
  const where = fromTable.length ? `주머니(칩 없음 → 전체 표: ${fromTable.join(', ')})` : '주머니 칩';
  s.ok(ok, `${label} — ${where} ${ids.map((id) => `${id} ${expected[id][0]}:${expected[id][1]}`).join(' · ')}`, ok ? undefined : detail);
  return ok;
}

/** 아주 작은 원장(검수 쪽 독립 계산): 모든 표제어 1:1에서 시작 */
export class MiniLedger {
  constructor() {
    this.bal = new Map();
  }
  get(id) {
    return this.bal.get(id) ?? [1, 1];
  }
  apply(from, moves) {
    for (const m of moves) {
      const [a, b] = this.get(m.lexemeId);
      this.bal.set(m.lexemeId, from === 'A' ? [a - m.count, b + m.count] : [a + m.count, b - m.count]);
    }
  }
  moved() {
    const out = {};
    for (const [id, [a, b]] of [...this.bal.entries()].sort((x, y) => (x[0] < y[0] ? -1 : 1))) {
      if (!(a === 1 && b === 1)) out[id] = { A: a, B: b };
    }
    return out;
  }
}

export function sortedMoves(moves) {
  return [...(moves ?? [])].map((m) => ({ lexemeId: m.lexemeId, count: m.count })).sort((a, b) => (a.lexemeId < b.lexemeId ? -1 : a.lexemeId > b.lexemeId ? 1 : 0));
}

export function sameJson(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** 서버 방 요약의 moved(1:1이 아닌 잔액)를 키 순서대로 */
export function normMoved(m) {
  const out = {};
  for (const k of Object.keys(m ?? {}).sort()) out[k] = { A: m[k].A, B: m[k].B };
  return out;
}

export async function noHorizontalScroll(page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && document.body.scrollWidth <= window.innerWidth + 1);
}

/** 보이는 요소들의 크기(CSS px) */
export async function boxes(page, selector) {
  return page.evaluate((sel) => {
    const out = [];
    for (const el of document.querySelectorAll(sel)) {
      const r = el.getBoundingClientRect();
      const st = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || st.visibility === 'hidden' || st.display === 'none') continue;
      if (el.closest('[hidden]') || el.closest('details:not([open]) > :not(summary)')) continue;
      out.push({ text: (el.innerText || el.getAttribute('aria-label') || el.tagName).trim().slice(0, 30), w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 });
    }
    return out;
  }, selector);
}

/** 오래된 위치값(scroll) 영향 없이 요소가 화면(뷰포트) 안에 있는가 */
export async function inViewport(page, selector) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return { ok: false, why: 'none' };
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    return { ok: r.top >= -1 && r.left >= -1 && r.bottom <= vh + 1 && r.right <= vw + 1 && r.height > 0, top: Math.round(r.top), bottom: Math.round(r.bottom), vh, vw };
  }, selector);
}

export function mmssToSec(t) {
  const m = /^(\d\d):(\d\d)$/.exec((t ?? '').trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
}

// ---------------------------------------------------------------------------
// 4단계(E14~E16) 보조
// ---------------------------------------------------------------------------

/** 지금 포커스가 있는 요소의 짧은 설명. <body>·없음이면 '<body>' */
export async function focusDesc(page) {
  return page.evaluate(() => {
    const a = document.activeElement;
    if (!a || a === document.body) return '<body>';
    const t = (a.getAttribute('aria-label') || a.textContent || a.id || a.tagName).trim().replace(/\s+/g, ' ').slice(0, 40);
    return `${a.tagName.toLowerCase()}${a.id ? '#' + a.id : ''}|${t}`;
  });
}

export async function focusLost(page) {
  return page.evaluate(() => !document.activeElement || document.activeElement === document.body || !document.activeElement.isConnected);
}

/** Tab 을 눌러 selector 에 맞는 요소에 포커스가 갈 때까지(최대 max번). 간 횟수 또는 -1 */
export async function tabTo(page, selector, max = 60, shift = false) {
  for (let i = 0; i < max; i++) {
    if (await page.evaluate((sel) => !!document.activeElement && document.activeElement.matches(sel), selector)) return i;
    await page.keyboard.press(shift ? 'Shift+Tab' : 'Tab');
  }
  return (await page.evaluate((sel) => !!document.activeElement && document.activeElement.matches(sel), selector)) ? max : -1;
}

/** CDP Runtime.queryObjects 로 그 생성자의 객체 수(가비지 수집 뒤). 분리된 DOM 이 붙잡혀 있으면 늘어난다 */
export async function heapCount(cdp, ctor, filterFn = null) {
  await cdp.send('HeapProfiler.collectGarbage');
  const { result: proto } = await cdp.send('Runtime.evaluate', { expression: `${ctor}.prototype` });
  const { objects } = await cdp.send('Runtime.queryObjects', { prototypeObjectId: proto.objectId });
  const fn = filterFn ?? 'function(){return this.length}';
  const { result } = await cdp.send('Runtime.callFunctionOn', { objectId: objects.objectId, functionDeclaration: fn, returnByValue: true });
  await cdp.send('Runtime.releaseObject', { objectId: objects.objectId }).catch(() => {});
  await cdp.send('Runtime.releaseObject', { objectId: proto.objectId }).catch(() => {});
  return result.value;
}

/** 서버가 보낸 것처럼 오류 프레임을 화면에 보낸다(서버로는 보내지 않음) */
export function fakeError(conn, reqId, code, message) {
  conn.ws.send(JSON.stringify({ t: 'error', reqId, code, message }));
}

/** 접근성 트리(CDP)에서 이름에 text 가 든 노드들 {role, name, description} */
export async function axNodes(page, text) {
  const cdp = await page.context().newCDPSession(page);
  try {
    const { nodes } = await cdp.send('Accessibility.getFullAXTree');
    return nodes
      .filter((n) => !n.ignored && (n.name?.value || '').includes(text))
      .map((n) => ({ role: n.role?.value, name: n.name?.value, description: n.description?.value ?? '' }));
  } finally {
    await cdp.detach().catch(() => {});
  }
}
