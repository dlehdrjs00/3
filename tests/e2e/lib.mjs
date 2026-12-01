/**
 * 《악마의 편집》 브라우저 E2E 공용 도우미 (full-round.mjs · layouts.mjs 공용)
 *
 *  - 실서버를 자식 프로세스(별도 프로세스 그룹)로 띄우고 끝나면 그룹째 종료
 *  - Playwright 컨텍스트/페이지 + WebSocket 프레임 추적(좌석별 최신 뷰·보낸 명령·영수증)
 *  - 키보드 전용 이동(tabTo), 조건 대기(waitUntil), 화면 점검(가로 넘침·터치 대상·줄 겹침)
 *
 * Playwright는 전역 설치본을 쓴다 (createRequire). WebKit·Firefox 없음 → 모든 기기는 Chromium 에뮬레이션.
 */
import { createRequire } from 'node:module';
import { spawn, execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir, release, platform, type as osType } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);

export function loadPlaywright() {
  try {
    return require('playwright');
  } catch {
    const root = execSync('npm root -g', { encoding: 'utf8' }).trim();
    return createRequire(path.join(root, 'noop.js'))('playwright');
  }
}

export function playwrightVersion() {
  try {
    return require('playwright/package.json').version;
  } catch {
    return 'unknown';
  }
}

const here = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(here, '..', '..');

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ───────────── 로그·검사 기록 ───────────── */

export function createRecorder(t0 = Date.now()) {
  const checks = [];
  const timeline = [];
  const rec = {
    t0,
    checks,
    timeline,
    log(msg) {
      const s = ((Date.now() - t0) / 1000).toFixed(1).padStart(6);
      const line = `[${s}s] ${msg}`;
      timeline.push(line);
      console.log(line);
    },
    check(id, step, ok, detail, device) {
      checks.push({ id, step, device: device ?? null, ok: !!ok, detail: detail ?? null });
      rec.log(`${ok ? '\u{2714}' : '\u{2718}'} [${id}] ${step}${device ? ` @${device}` : ''}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 400)}` : ''}`);
      return !!ok;
    },
  };
  return rec;
}

/* ───────────── 빌드·서버 ───────────── */

export function buildClient(rec) {
  rec.log('npm run build (클라이언트) …');
  const out = execSync('npm run build', { cwd: REPO_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const tail = out.trim().split('\n').slice(-3).join(' | ');
  rec.log(`빌드 완료: ${tail}`);
  return tail;
}

/**
 * PORT/HOST/DB_PATH로 실서버를 띄운다. detached=새 프로세스 그룹 → stop()이 npx·tsx·node를 모두 끈다.
 *
 * 선택 옵션 (생략하면 기존과 같다: HOST=127.0.0.1, base=http://127.0.0.1:<port>)
 *  - host:       서버 HOST 환경 변수 (예: '0.0.0.0' — 같은 Wi-Fi 기기처럼 LAN 주소로 접속시킬 때)
 *  - publicHost: base URL·상태 확인에 쓸 주소 (예: 컨테이너의 비루프백 IPv4). 루프백이 아니면 서버의 IP별 한도·Origin 검사가 그대로 적용된다
 *  - clientDist: CLIENT_DIST 환경 변수 (다른 작업자의 apps/client/dist와 겹치지 않게 별도 빌드를 쓸 때)
 */
export async function startServer({ port, rec, label = 'server', host = '127.0.0.1', publicHost = '127.0.0.1', clientDist } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), `de-e2e-${port}-`));
  const dbPath = path.join(dir, 'e2e.sqlite');
  const logLines = [];
  const env = { ...process.env, PORT: String(port), HOST: host, DB_PATH: dbPath };
  if (clientDist) env.CLIENT_DIST = clientDist;
  const child = spawn('npx', ['tsx', 'apps/server/src/main.ts'], {
    cwd: REPO_ROOT,
    env,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (d) => logLines.push(...String(d).split('\n').filter(Boolean)));
  child.stderr.on('data', (d) => logLines.push(...String(d).split('\n').filter(Boolean).map((l) => `ERR ${l}`)));
  let exited = false;
  child.on('exit', () => {
    exited = true;
  });
  const base = `http://${publicHost.includes(':') ? `[${publicHost}]` : publicHost}:${port}`;
  const deadline = Date.now() + 30_000;
  let healthy = false;
  while (Date.now() < deadline && !exited) {
    try {
      const res = await fetch(`${base}/healthz`);
      if (res.ok) {
        healthy = true;
        break;
      }
    } catch {
      /* 아직 안 뜸 */
    }
    await sleep(250);
  }
  if (!healthy) {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      /* 무시 */
    }
    throw new Error(`${label} 시작 실패 (포트 ${port}): ${logLines.slice(-10).join(' / ')}`);
  }
  rec?.log(`${label} 시작: ${base} (DB ${dbPath}, pid ${child.pid})`);
  const stop = async () => {
    if (!exited) {
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        /* 이미 종료 */
      }
      const until = Date.now() + 7000;
      while (!exited && Date.now() < until) await sleep(100);
      if (!exited) {
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          /* 무시 */
        }
      }
    }
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      /* 무시 */
    }
    rec?.log(`${label} 종료 (pid ${child.pid})`);
  };
  return { base, dbPath, pid: child.pid, logLines, stop };
}

/* ───────────── 실행 환경 ───────────── */

export function environmentInfo(browser) {
  let osName = `${osType()} ${release()}`;
  try {
    const rel = execSync('cat /etc/os-release', { encoding: 'utf8' });
    const m = rel.match(/^PRETTY_NAME="?([^"\n]+)"?/m);
    if (m) osName = `${m[1]} (커널 ${release()})`;
  } catch {
    /* 무시 */
  }
  return {
    os: osName,
    platform: platform(),
    node: process.version,
    playwright: playwrightVersion(),
    chromium: browser.version(),
    engines: 'Chromium만 (WebKit·Firefox 미설치) — 모바일은 Playwright 기기 에뮬레이션, 실기기 아님',
  };
}

/* ───────────── 플레이어(컨텍스트 + 프레임 추적) ───────────── */

function viewOf(m) {
  if (!m || typeof m !== 'object') return null;
  if (m.t === 'state') return m.view ?? null;
  if (m.t === 'joined') return m.result?.view ?? null;
  if (m.t === 'receipt') return m.receipt?.view ?? null;
  return null;
}

export function stageOfView(v) {
  if (!v) return 'home';
  if (v.phase !== 'round' || !v.round) return v.phase;
  return v.round.stage;
}

/**
 * @param spec {name, label, input: 'keyboard'|'touch', emulation, contextOptions}
 */
export async function makePlayer(browser, spec) {
  const ctx = await browser.newContext({ ...spec.contextOptions, deviceScaleFactor: 1, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const p = {
    ...spec,
    ctx,
    page: null,
    view: null,
    version: 0,
    frames: [],
    sent: [],
    receipts: [],
    cmdTypes: new Map(),
    console: [],
    pageErrors: [],
    sockets: 0,
    /** routeWs일 때: 서버→페이지 메시지에 넣을 인위 지연(ms). 순서는 보존한다. */
    inDelay: 0,
  };
  if (spec.routeWs) {
    // WebSocket을 Playwright가 중계: 보낸/받은 프레임 추적 + 수신 지연 주입(모바일 망 지연 흉내)
    await ctx.routeWebSocket(/\/ws$/, (ws) => {
      p.sockets++;
      const server = ws.connectToServer();
      let chain = Promise.resolve();
      ws.onMessage((m) => {
        onSent(p, typeof m === 'string' ? m : String(m));
        server.send(m);
      });
      server.onMessage((m) => {
        const due = Date.now() + (p.inDelay || 0);
        chain = chain.then(async () => {
          const w = due - Date.now();
          if (w > 0) await sleep(w);
          onRecv(p, typeof m === 'string' ? m : String(m));
          try {
            ws.send(m);
          } catch {
            /* 페이지 쪽이 이미 닫힘 */
          }
        });
      });
    });
  }
  const page = await ctx.newPage();
  p.page = page;
  attachTracking(p, page, { ws: !spec.routeWs });
  return p;
}

export function attachTracking(p, page, { ws: trackWs = true } = {}) {
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') p.console.push({ type: m.type(), text: m.text(), at: Date.now() });
  });
  page.on('pageerror', (e) => p.pageErrors.push({ message: e.message, at: Date.now() }));
  if (!trackWs) return;
  page.on('websocket', (ws) => {
    p.sockets++;
    ws.on('framereceived', (f) => onRecv(p, f.payload));
    ws.on('framesent', (f) => onSent(p, f.payload));
  });
}

function onRecv(p, payload) {
  if (typeof payload !== 'string') return;
  let m;
  try {
    m = JSON.parse(payload);
  } catch {
    return;
  }
  const at = Date.now();
  const v = viewOf(m);
  if (m.t !== 'pong') p.frames.push({ at, t: m.t, roundIndex: v?.round?.index ?? null, stage: stageOfView(v), raw: payload });
  if (m.t === 'joined') {
    p.joinedAt = at;
    setView(p, m.result.view, m.result.version, true);
  }
  else if (m.t === 'state') setView(p, m.view, m.version);
  else if (m.t === 'receipt') {
    const r = m.receipt;
    p.receipts.push({ at, commandId: r.commandId, type: p.cmdTypes.get(r.commandId) ?? null, status: r.status, code: r.code ?? null });
    if (r.view) setView(p, r.view, r.currentVersion ?? r.version);
  } else if (m.t === 'replaced') {
    p.replacedAt = at;
  }
}

function setView(p, view, version, force = false) {
  if (!view) return;
  if (force || !p.view || version >= p.version) {
    p.view = view;
    p.version = version;
  }
}

function onSent(p, payload) {
  if (typeof payload !== 'string') return;
  let m;
  try {
    m = JSON.parse(payload);
  } catch {
    return;
  }
  if (m.t === 'command' && m.envelope) {
    const e = m.envelope;
    p.cmdTypes.set(e.commandId, e.type);
    p.sent.push({ at: Date.now(), type: e.type, commandId: e.commandId, expectedVersion: e.expectedVersion, payload: e.payload });
  }
}

export const stageOf = (p) => stageOfView(p.view);
export const roundOf = (p) => p.view?.round ?? null;

/* ───────────── 대기 ───────────── */

export async function waitUntil(fn, { timeout = 15_000, interval = 100, label = '조건' } = {}) {
  const until = Date.now() + timeout;
  let last;
  while (Date.now() < until) {
    try {
      last = await fn();
      if (last) return last;
    } catch (e) {
      last = e;
    }
    await sleep(interval);
  }
  throw new Error(`시간 초과: ${label} (${timeout}ms)${last instanceof Error ? ` — ${last.message}` : ''}`);
}

export function waitStage(players, stage, { timeout = 30_000, roundIndex } = {}) {
  return waitUntil(() => players.every((p) => stageOf(p) === stage && (roundIndex == null || p.view?.round?.index === roundIndex || stage === 'ended' || stage === 'lobby')), {
    timeout,
    label: `모두 '${stage}' 단계${roundIndex != null ? ` (${roundIndex + 1}판)` : ''}: ${players.map((p) => `${p.name}=${stageOf(p)}`).join(', ')}`,
  });
}

/* ───────────── 키보드 전용 이동 ───────────── */

/** Tab(또는 Shift+Tab)만 눌러 조건에 맞는 요소에 포커스가 갈 때까지 이동. 조건: {sel, text} */
export async function tabTo(page, { sel, text, max = 80, back = false, label } = {}) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press(back ? 'Shift+Tab' : 'Tab');
    const ok = await page.evaluate(
      ({ sel, text }) => {
        const a = document.activeElement;
        if (!a || a === document.body) return false;
        if (sel && !a.matches(sel)) return false;
        if (text && !(a.textContent || '').includes(text)) return false;
        return true;
      },
      { sel: sel ?? null, text: text ?? null },
    );
    if (ok) return i + 1;
  }
  throw new Error(`Tab ${max}번으로 '${label ?? sel ?? text}'에 닿지 못함`);
}

/** 현재 포커스 요소 요약 + 포커스 표시(:focus-visible·outline·box-shadow) */
export function focusInfo(page) {
  return page.evaluate(() => {
    const a = document.activeElement;
    if (!a) return null;
    const cs = getComputedStyle(a);
    return {
      tag: a.tagName.toLowerCase(),
      id: a.id || null,
      text: (a.getAttribute('aria-label') || a.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40),
      focusVisible: a.matches(':focus-visible'),
      outline: `${cs.outlineStyle} ${cs.outlineWidth}`,
      boxShadow: cs.boxShadow,
      visibleRing: a.matches(':focus-visible') && ((cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow && cs.boxShadow !== 'none')),
    };
  });
}

/* ───────────── 화면 점검 ───────────── */

/** 가로 넘침(scrollWidth ≤ innerWidth+1) · 44px 미만 터치 대상 · 화면 밖 요소 · 줄 목록 겹침 */
export function inspectPage(page) {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const overflow = { scrollWidth: doc.scrollWidth, innerWidth: window.innerWidth, ok: doc.scrollWidth <= window.innerWidth + 1 };
    const sel = 'button, .btn, [role="option"], .radio-pill, .mode-pill, .qpick, summary, input[type="text"], .switch, a[href]';
    const small = [];
    let checked = 0;
    for (const el of document.querySelectorAll(sel)) {
      if (el.closest('.sr-only') || el.classList.contains('skip-link')) continue;
      const dlg = el.closest('dialog');
      if (dlg && !dlg.open) continue;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || cs.visibility === 'hidden' || cs.display === 'none') continue;
      checked++;
      if (r.height < 43.5 || r.width < 43.5) {
        const label = (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40);
        small.push({ tag: el.tagName.toLowerCase(), cls: typeof el.className === 'string' ? el.className.split(' ').slice(0, 3).join('.') : '', label, w: Math.round(r.width), h: Math.round(r.height) });
      }
    }
    const wide = [];
    for (const el of document.querySelectorAll('main *')) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.right > window.innerWidth + 1 && getComputedStyle(el).position !== 'fixed') {
        if (el.closest('.transcript, .sr-only, dialog:not([open])')) continue;
        wide.push({ tag: el.tagName.toLowerCase(), cls: typeof el.className === 'string' ? el.className.slice(0, 40) : '', right: Math.round(r.right) });
        if (wide.length > 5) break;
      }
    }
    const overlaps = [];
    for (const list of document.querySelectorAll('.lines')) {
      const kids = [...list.children].filter((k) => k.getBoundingClientRect().height > 0 && getComputedStyle(k).position !== 'absolute');
      for (let i = 0; i + 1 < kids.length; i++) {
        const a = kids[i].getBoundingClientRect();
        const b = kids[i + 1].getBoundingClientRect();
        if (a.bottom > b.top + 1) overlaps.push({ list: list.className, index: i, bottom: Math.round(a.bottom), nextTop: Math.round(b.top) });
      }
    }
    const title = document.getElementById('screen-title')?.textContent?.trim() ?? null;
    return { overflow, small, checked, wide, overlaps, title, screen: document.querySelector('main')?.getAttribute('data-screen') ?? null };
  });
}

export async function shoot(p, stage, outDir, rec, results, { device } = {}) {
  const dev = device ?? p.name;
  const file = path.join(outDir, `${stage}-${dev}.png`);
  await mkdir(outDir, { recursive: true });
  try {
    await p.page.waitForTimeout(120);
    await p.page.screenshot({ path: file, fullPage: true });
    const ins = await inspectPage(p.page);
    const entry = {
      stage,
      device: dev,
      file: path.relative(REPO_ROOT, file),
      screen: ins.screen,
      title: ins.title,
      horizontalOverflow: ins.overflow,
      overflowingElements: ins.wide,
      touchTargetsChecked: ins.checked,
      smallTargets: ins.small,
      overlappingLines: ins.overlaps,
    };
    results.push(entry);
    if (!ins.overflow.ok) rec.log(`  \u{26A0} 가로 넘침 ${stage}-${dev}: ${ins.overflow.scrollWidth} > ${ins.overflow.innerWidth}`);
    return entry;
  } catch (e) {
    const entry = { stage, device: dev, file: null, error: String(e) };
    results.push(entry);
    rec.log(`  \u{26A0} 스크린샷 실패 ${stage}-${dev}: ${e}`);
    return entry;
  }
}

export async function writeJson(file, data) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

/* ───────────── 누출 점검 (WebSocket 프레임) ───────────── */

const JUROR_LINE_KEYS = new Set(['seq', 'speaker', 'kind', 'text', 'sworn']);

/**
 * 배심원 좌석이 원문 공개 전에 받은 프레임에 비공개 정보가 없는지.
 * factTexts: 그 판의 사실표 문장(배역 뷰에서 수집)
 */
export function jurorLeakCheck(p, roundIndex, factTexts) {
  const problems = [];
  let inspected = 0;
  for (const f of p.frames) {
    if (f.roundIndex !== roundIndex) continue;
    if (!['briefing', 'debate', 'cut', 'jury'].includes(f.stage)) continue;
    inspected++;
    const raw = f.raw;
    for (const t of factTexts) if (t && raw.includes(t)) problems.push({ stage: f.stage, leak: `사실표 문장: ${t.slice(0, 20)}` });
    if (raw.includes('"answersSeq"')) problems.push({ stage: f.stage, leak: 'answersSeq' });
    if (raw.includes('variantId')) problems.push({ stage: f.stage, leak: 'variantId' });
    if (raw.includes('"myQueue"')) problems.push({ stage: f.stage, leak: 'myQueue' });
    let m;
    try {
      m = JSON.parse(raw);
    } catch {
      continue;
    }
    const v = m.t === 'state' ? m.view : m.t === 'joined' ? m.result?.view : m.t === 'receipt' ? m.receipt?.view : null;
    const r = v?.round;
    if (!r) continue;
    if (r.secret) problems.push({ stage: f.stage, leak: 'round.secret' });
    if (r.debate && (r.debate.kind !== 'juror' || 'lines' in r.debate)) problems.push({ stage: f.stage, leak: 'debate.lines' });
    if (r.cut && (r.cut.kind !== 'juror' || 'lines' in r.cut)) problems.push({ stage: f.stage, leak: 'cut.lines' });
    if (r.jury) {
      if (r.jury.kind !== 'juror' || 'lines' in r.jury || 'cuts' in r.jury) problems.push({ stage: f.stage, leak: 'jury 배역 필드' });
      for (const card of r.jury.cards ?? []) {
        if (Object.keys(card).some((k) => k !== 'label' && k !== 'lines')) problems.push({ stage: f.stage, leak: `카드 필드 ${Object.keys(card)}` });
        for (const l of card.lines ?? []) {
          const extra = Object.keys(l).filter((k) => !JUROR_LINE_KEYS.has(k));
          if (extra.length) problems.push({ stage: f.stage, leak: `줄 필드 ${extra.join(',')}` });
        }
      }
    }
  }
  const uniq = [...new Map(problems.map((x) => [JSON.stringify(x), x])).values()];
  return { inspected, problems: uniq };
}

/** 배역 좌석이 공개 전에 받은 프레임에 답변 연결키·변형 id가 없는지 */
export function roleLeakCheck(p, roundIndex) {
  const problems = [];
  let inspected = 0;
  for (const f of p.frames) {
    if (f.roundIndex !== roundIndex) continue;
    if (!['briefing', 'debate', 'cut', 'jury'].includes(f.stage)) continue;
    inspected++;
    if (f.raw.includes('"answersSeq"')) problems.push({ stage: f.stage, leak: 'answersSeq' });
    if (f.raw.includes('variantId')) problems.push({ stage: f.stage, leak: 'variantId' });
  }
  const uniq = [...new Map(problems.map((x) => [JSON.stringify(x), x])).values()];
  return { inspected, problems: uniq };
}

/** 판 점수 기대값 (SPEC 6: 배역 점수는 배심표만으로, 배심원 점수는 진위와 일치 수) */
export function expectedScore(ballots, truth) {
  const n = ballots.length;
  if (!n) return null;
  let a = 0;
  let b = 0;
  const jurors = {};
  for (const x of ballots) {
    a += (x.issueA === 'false' ? 1 : 0) + (x.issueB === 'true' ? 1 : 0);
    b += (x.issueB === 'false' ? 1 : 0) + (x.issueA === 'true' ? 1 : 0);
    const hit = (v, t) => (v === 'hold' ? 0 : (v === 'true') === t ? 1 : 0);
    jurors[x.seatId] = hit(x.issueA, truth.A) + hit(x.issueB, truth.B);
  }
  return { roles: { A: a / n, B: b / n }, jurors };
}

export function fmtScore(n) {
  if (n == null || !Number.isFinite(n)) return '–';
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, '');
}
