/**
 * [보안] XSS — 클라이언트가 닉네임·자유 줄을 텍스트로만 렌더하는지
 *
 *  1) 소스 검사: apps/client/src에서 dangerouslySetInnerHTML·innerHTML·outerHTML·insertAdjacentHTML·document.write·eval 사용 여부
 *  2) 실제 브라우저(Playwright Chromium, 전역 설치본): 실서버(createServerApp 포트 0 + 실제 dist + 가짜 시계)에
 *     HTML 닉네임 4명으로 방을 만들고, 자유 줄 '<svg onload=x>'·결합 문자 폭탄을 확정한 뒤
 *     브라우저가 좌석을 넘겨받아(localStorage 'de:session' 주입 → 자동 복귀) 로비·공방(배역)·배심·공개 화면을 렌더.
 *     - window.x 접근 감시(getter)로 onload 실행 여부, alert 대화상자, [onload]/[onerror]/img[src=x] 요소 생성 여부 확인
 *     - 스크린샷은 SEC_SHOT_DIR(기본: OS 임시 폴더)에 저장
 * Chromium만 있다(WebKit·Firefox 없음). iPad Safari는 이 시험 범위 밖.
 * dist나 Playwright가 없으면 건너뛴다.
 */
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { validStarts } from '../../packages/devils-edit/src/engine/rules';
import { startSecServer, type SecServer } from './helpers/server';
import { Table, type Seat } from './helpers/table';

const REPO = path.resolve(__dirname, '..', '..');
const DIST = path.join(REPO, 'apps', 'client', 'dist');
const SHOT_DIR = process.env.SEC_SHOT_DIR ?? path.join(tmpdir(), 'sec-xss-shots');

/* eslint-disable @typescript-eslint/no-explicit-any */
function loadPlaywright(): any | null {
  try {
    return createRequire(import.meta.url)('playwright');
  } catch {
    try {
      const root = execSync('npm root -g', { encoding: 'utf8' }).trim();
      return createRequire(path.join(root, 'noop.js'))('playwright');
    } catch {
      return null;
    }
  }
}

function srcFiles(dir: string): string[] {
  const out: string[] = [];
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) out.push(...srcFiles(p));
    else if (/\.(tsx?|jsx?|html)$/.test(n)) out.push(p);
  }
  return out;
}

describe('[보안] XSS — 클라이언트 소스', () => {
  it('apps/client/src·index.html에 HTML 문자열 주입 API가 없다', () => {
    const files = [...srcFiles(path.join(REPO, 'apps', 'client', 'src')), path.join(REPO, 'apps', 'client', 'index.html')];
    const bad = /dangerouslySetInnerHTML|\.innerHTML\s*=|\.outerHTML\s*=|insertAdjacentHTML|document\.write|\beval\(|new Function\(|createContextualFragment|srcdoc/;
    const hits = files.filter((f) => bad.test(readFileSync(f, 'utf8'))).map((f) => path.relative(REPO, f));
    expect(hits).toEqual([]);
  });

  it('사용자 문자열이 href/src 속성에 들어가지 않는다(javascript: URL 경로 없음)', () => {
    const files = srcFiles(path.join(REPO, 'apps', 'client', 'src')).filter((f) => f.endsWith('.tsx'));
    const hits: string[] = [];
    for (const f of files) {
      const body = readFileSync(f, 'utf8');
      for (const m of body.matchAll(/\b(href|src|action|formAction)=\{([^}]*)\}/g)) hits.push(`${path.relative(REPO, f)}: ${m[0]}`);
    }
    expect(hits).toEqual([]);
  });
});

const pw = loadPlaywright();
const canRun = !!pw && existsSync(path.join(DIST, 'index.html'));

describe.skipIf(!canRun)('[보안] XSS — 실제 브라우저(Chromium) 렌더링', () => {
  let server: SecServer;
  let table: Table;
  let browser: any;
  const pages: any[] = [];
  const dialogs: string[] = [];
  const pageErrors: string[] = [];
  const NICKS = ['<img src=x>', '<b>굵게</b>', '"\'><s>x', '<i>기울</i>'];
  const SVG_LINE = '<svg onload=x>';
  // 결합 문자 폭탄(수천 개)은 이제 서버가 text-malformed로 거절한다(input.test.ts). 여기서는 허용 한도(한 글자 8 코드 포인트) 안에서
  // 가장 높이 쌓인 줄로 화면 넘침이 줄 상자 안에 갇히는지 본다.
  const BOMB = '응' + '\u{301}'.repeat(7);

  async function takeOver(seat: Seat, label: string): Promise<any> {
    const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await ctx.addInitScript(() => {
      (window as any).__xss = [];
      for (const name of ['x', 'alert', 'prompt', 'confirm']) {
        try {
          Object.defineProperty(window, name, {
            configurable: true,
            get() {
              (window as any).__xss.push(name);
              return () => {};
            },
          });
        } catch {
          /* 무시 */
        }
      }
    });
    await ctx.addInitScript(
      (s: any) => localStorage.setItem('de:session', JSON.stringify(s)),
      { gameId: 'devils-edit', roomId: seat.roomId, seatId: seat.seatId, reconnectKey: seat.key, roomCode: seat.roomCode },
    );
    const page = await ctx.newPage();
    page.on('dialog', (d: any) => {
      dialogs.push(`${label}: ${d.message()}`);
      void d.dismiss();
    });
    page.on('pageerror', (e: Error) => pageErrors.push(`${label}: ${e.message}`));
    await page.goto(`http://127.0.0.1:${server.port}/`);
    pages.push(page);
    return page;
  }

  async function domReport(page: any): Promise<{ xss: string[]; injected: number; text: string }> {
    return page.evaluate(() => ({
      xss: (window as any).__xss as string[],
      injected: document.querySelectorAll('[onload],[onerror],img[src="x"],svg[onload],b,i,s').length,
      text: document.body.innerText,
    }));
  }

  async function shot(page: any, name: string): Promise<string> {
    mkdirSync(SHOT_DIR, { recursive: true });
    const p = path.join(SHOT_DIR, `${name}.png`);
    await page.screenshot({ path: p, fullPage: true });
    return p;
  }

  beforeAll(async () => {
    server = await startSecServer({ clientDist: DIST });
    browser = await pw.chromium.launch();
    table = await Table.open(server, NICKS);
  }, 60_000);

  afterAll(async () => {
    for (const p of pages) await p.context().close().catch(() => {});
    await browser?.close();
    for (const s of table?.seats ?? []) for (const c of s.clients) await c.close();
    await server?.close();
    console.info(`[xss] 스크린샷 폴더: ${SHOT_DIR}`);
  });

  let jurorPage: any;

  it('로비(배심원이 될 좌석): HTML 닉네임이 글자 그대로 보이고 요소로 해석되지 않는다', async () => {
    jurorPage = await takeOver(table.seats[3]!, 'J2');
    await jurorPage.waitForFunction((n: string) => document.body.innerText.includes(n), NICKS[1], { timeout: 10_000 });
    const r = await domReport(jurorPage);
    for (const n of NICKS) expect(r.text).toContain(n);
    expect(r.injected).toBe(0);
    expect(r.xss).toEqual([]);
    await shot(jurorPage, 'xss-lobby-juror');
  });

  it('공방(배역 A 화면): 자유 줄 <svg onload=x> 가 텍스트로 렌더되고 실행되지 않는다', async () => {
    await table.startGame();
    await table.readyBoth();
    await table.playTurn(0, ['question', 'free'], [SVG_LINE]);
    await table.openTurn(1);
    const B = table.seatOfRole('B');
    await table.mustAccept(B, 'submitTurn', { turnIndex: 1, lines: [{ kind: 'answer' }, { kind: 'free', text: BOMB }] });
    const A = table.seatOfRole('A');
    const page = await takeOver(A, 'A');
    await page.waitForFunction((t: string) => document.body.innerText.includes(t), SVG_LINE, { timeout: 10_000 });
    const r = await domReport(page);
    expect(r.text).toContain(SVG_LINE);
    expect(r.injected).toBe(0);
    expect(r.xss).toEqual([]);
    await shot(page, 'xss-debate-role-A');
    await page.context().close();
    pages.splice(pages.indexOf(page), 1);
    // 노드 클라이언트로 A 좌석을 되찾는다(브라우저 A는 닫힘)
    await table.reconnect(A);
  });

  it('배심(배심원 화면): 두 장에 든 <svg onload=x>·허용 한도의 결합 문자 줄이 텍스트로만 보인다 (스크린샷 기록)', async () => {
    await table.finishDebate();
    const lines = table.state().round!.debate!.lines;
    const svgSeq = lines.find((l) => l.text === SVG_LINE)!.seq;
    const bombSeq = lines.find((l) => l.text === BOMB)!.seq;
    const starts = validStarts(lines);
    const a = starts.find((s) => s <= svgSeq && svgSeq <= s + 2) ?? starts[0]!;
    const b = starts.find((s) => s <= bombSeq && bombSeq <= s + 2 && s !== a) ?? starts[starts.length - 1]!;
    await table.mustAccept(table.seatOfRole('A'), 'sealCut', { start: a });
    await table.mustAccept(table.seatOfRole('B'), 'sealCut', { start: b });
    expect(table.state().round!.stage).toBe('jury');
    await jurorPage.waitForFunction((t: string) => document.body.innerText.includes(t), SVG_LINE, { timeout: 10_000 });
    const r = await domReport(jurorPage);
    expect(r.injected).toBe(0);
    expect(r.xss).toEqual([]);
    const bombBox = await jurorPage.evaluate((bomb: string) => {
      const el = [...document.querySelectorAll('.line-text')].find((e) => (e.textContent ?? '').includes(bomb)) as HTMLElement | undefined;
      if (!el) return null;
      const cs = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return { h: rect.height, overflow: cs.overflow, clip: cs.overflowClipMargin ?? '', contain: cs.contain };
    }, BOMB);
    console.info('[xss] 배심원 화면의 폭탄 줄 상자:', JSON.stringify(bombBox));
    await shot(jurorPage, 'xss-jury-juror-bomb');
  });

  it('공개(배심원 화면): 전체 원문·닉네임이 텍스트로만 보인다, 브라우저 전체에서 스크립트 실행·대화상자 0', async () => {
    await table.mustAccept(table.seatOfRole('J1'), 'submitBallot', { issueA: 'hold', issueB: 'hold', apology: 'both' });
    const j = table.state().round!.jury!;
    await table.advanceTo(j.deadline + 30_001);
    expect(table.state().round!.stage).toBe('reveal');
    await jurorPage.waitForFunction(() => /공개|원문/.test(document.body.innerText), undefined, { timeout: 10_000 });
    await jurorPage.waitForFunction((t: string) => document.body.innerText.includes(t), SVG_LINE, { timeout: 10_000 });
    const r = await domReport(jurorPage);
    expect(r.injected).toBe(0);
    expect(r.xss).toEqual([]);
    await shot(jurorPage, 'xss-reveal-juror');
    expect(dialogs).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
