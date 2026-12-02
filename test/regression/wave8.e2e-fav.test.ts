/**
 * 8차 — [FAV-1] 판정 가능 여부를 '능력'(시작 탐침)으로 정한다. [담당: 8차 favcap]
 *
 * R8B-FAV1-PATH-NAME-FORGEABLE(review8b 확인): 예전 faviconCheckMode 는 실행 파일 경로 이름(/headless[_-]?shell/ 아님)만 보고
 * '/favicon.ico 404 없음' 을 판정 가능하다고 했다. 헤드리스 셸을 이름만 chrome 인 래퍼로 주면 decidable=true 가 되어 아이콘 링크 없는
 * 빌드도 0건 ✓(헛통과)였고, report env.browserMode·faviconCheck 도 '전체 Chrome' 으로 잘못 적혔다.
 * 고침: run.mjs 가 브라우저를 띄운 뒤(빌드·시나리오 전) probeFaviconCapability 로 아이콘 링크 없는 페이지를 하네스 서버에서 열어
 * (1) 서버가 /favicon.ico 를 받았는지 (2) 시나리오와 같은 감시가 그 404 를 잡았는지 센다. faviconProbeMode 는 그 숫자만 본다.
 *
 * 경우표의 실측 숫자(Playwright 1.63.0, 8차 favcap 탐침):
 *  - 전체 Chrome 158(chromium-1243/chrome-linux64/chrome): 서버 1건(페이지 뒤 약 25ms)·콘솔 404 1건 → 판정 가능
 *  - 기본 헤드리스 셸 158·이름만 chrome 인 헤드리스 셸 래퍼·WebKit 26.6: 서버 0건(5000ms 상한) → 판정 불가
 *
 * e2e 하네스는 node 로 도는 .mjs 라 선언 파일이 없다 — wave7·wave8 하네스 테스트와 같이 변수 경로 동적 import 로 받는다.
 * 예전 faviconCheckMode(경로 이름 추정)의 경우표는 wave8.e2e-harness.test.ts(d7ctl)에 있다 — 여기서는 새 함수만 다룬다.
 */
import { describe, expect, it } from 'vitest';
import { request } from 'node:http';

/* eslint-disable @typescript-eslint/no-explicit-any */
const load = (rel: string): Promise<any> => import(new URL(rel, import.meta.url).href);
const helpers = () => load('../../e2e/lib/helpers.mjs');
const summary = () => load('../../e2e/lib/summary.mjs');

/** 실측 탐침 기록 모양(probeFaviconCapability 반환값) */
function probe(o: Partial<{ faviconRequests: unknown; monitorHits: unknown; error: unknown; capMs: unknown; [k: string]: unknown }> = {}) {
  return { page: 'http://127.0.0.1:40000/favcap-probe.html', pageHasIconLink: false, capMs: 5000, faviconRequests: 0, monitorHits: 0, consoleHits: 0, httpHits: 0, samples: [], timedOut: false, error: null, ...o };
}
const FULL_CHROME = probe({ faviconRequests: 1, monitorHits: 1, consoleHits: 1, samples: ['favicon-probe console: Failed to load resource: the server responded with a status of 404 (Not Found) [http://127.0.0.1:40000/favicon.ico]'] });
const NO_REQUEST = probe({ faviconRequests: 0, monitorHits: 0, timedOut: true });

describe('R8B-FAV1-PATH-NAME-FORGEABLE — faviconProbeMode 경우표(탐침 숫자 → 판정)', () => {
  it('탐침 결과가 없으면(null·undefined·객체 아님) 판정 불가 — basis none', async () => {
    const { faviconProbeMode } = await helpers();
    for (const p of [null, undefined, 'probe', 3, true]) {
      const m = faviconProbeMode(p);
      expect(m).toMatchObject({ decidable: false, basis: 'none', probe: null });
      expect(m.why).toMatch(/탐침 결과 없음/);
      expect(m.why).toMatch(/통과로 세지 않음/);
    }
  });

  it('전체 Chrome 실측(서버 1건·감시 404 1건) → 판정 가능', async () => {
    const { faviconProbeMode } = await helpers();
    const m = faviconProbeMode(FULL_CHROME);
    expect(m).toMatchObject({ decidable: true, basis: 'probe' });
    expect(m.probe).toBe(FULL_CHROME);
    expect(m.why).toMatch(/1건 받았고 감시가 404 를 1건/);
  });

  it('기본 헤드리스 셸·이름만 chrome 인 래퍼·WebKit 실측(서버 0건) → 판정 불가(사유: 요청 0건)', async () => {
    const { faviconProbeMode } = await helpers();
    const m = faviconProbeMode(NO_REQUEST);
    expect(m).toMatchObject({ decidable: false, basis: 'probe' });
    expect(m.why).toMatch(/5000ms 안에 서버가 \/favicon\.ico 요청을 받지 못함\(0건\)/);
    expect(m.why).toMatch(/통과로 세지 않음/);
  });

  it('서버는 받았지만 감시가 404 를 못 봄 → 판정 불가(하네스가 404 를 볼 수 없다)', async () => {
    const { faviconProbeMode } = await helpers();
    const m = faviconProbeMode(probe({ faviconRequests: 2, monitorHits: 0 }));
    expect(m).toMatchObject({ decidable: false, basis: 'probe' });
    expect(m.why).toMatch(/2건 받았지만/);
    expect(m.why).toMatch(/404 가 보이지 않음/);
  });

  it('감시 404 만 있고 서버 요청 0건 → 판정 불가(서버가 받은 것이 필수)', async () => {
    const { faviconProbeMode } = await helpers();
    expect(faviconProbeMode(probe({ faviconRequests: 0, monitorHits: 3 })).decidable).toBe(false);
  });

  it('탐침 오류는 숫자가 있어도 판정 불가(사유에 오류)', async () => {
    const { faviconProbeMode } = await helpers();
    const m = faviconProbeMode(probe({ faviconRequests: 1, monitorHits: 1, error: 'page.goto: Timeout 15000ms exceeded.' }));
    expect(m).toMatchObject({ decidable: false, basis: 'probe' });
    expect(m.why).toMatch(/시작 탐침 실패\(page\.goto: Timeout/);
  });

  it('숫자가 아닌 값·음수·소수·NaN·Infinity 는 0 으로 본다(판정 불가 쪽)', async () => {
    const { faviconProbeMode } = await helpers();
    const bad: unknown[] = ['1', -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, null, undefined, [1], { n: 1 }, true];
    for (const v of bad) {
      expect(faviconProbeMode(probe({ faviconRequests: v, monitorHits: 1 })).decidable, `faviconRequests=${String(v)}`).toBe(false);
      expect(faviconProbeMode(probe({ faviconRequests: 1, monitorHits: v })).decidable, `monitorHits=${String(v)}`).toBe(false);
    }
    // 상한이 숫자가 아니면 사유에 '상한' 이라고만 쓴다(오류 없이)
    expect(faviconProbeMode(probe({ capMs: 'x' })).why).toMatch(/상한 안에/);
  });

  it('실행 파일 이름·엔진 이름은 보지 않는다 — 위조 이름(…/chrome)이 붙어 있어도 서버 0건이면 판정 불가', async () => {
    const { faviconProbeMode } = await helpers();
    const forged = probe({ faviconRequests: 0, monitorHits: 0, executable: '/w8c/favcap/fakechrome/chrome', engine: 'chromium', browserMode: '전체 Chrome 실행 파일' });
    expect(faviconProbeMode(forged).decidable).toBe(false);
    // 반대로 이름이 헤드리스 셸이어도 실제로 요청·404 를 봤다면 판정 가능(이름이 아니라 능력)
    const named = probe({ faviconRequests: 1, monitorHits: 1, executable: '/x/chrome-headless-shell' });
    expect(faviconProbeMode(named).decidable).toBe(true);
  });

  it('탐침 상한은 5000ms(이 값을 줄이면 이 테스트가 먼저 알린다 — 줄이면 판정 가능 브라우저를 놓칠 수 있다)', async () => {
    const { FAVICON_PROBE_CAP_MS, FAVICON_PROBE_PATH } = await helpers();
    expect(FAVICON_PROBE_CAP_MS).toBe(5000);
    expect(FAVICON_PROBE_PATH).toBe('/favcap-probe.html');
  });
});

describe('faviconHits — 시나리오와 시작 탐침이 같은 감지 경로를 쓴다', () => {
  const mon = (o: { console?: string[]; page?: string[]; bad?: { url: string; status: number }[] } = {}) => ({ label: 'p', consoleErrors: o.console ?? [], pageErrors: o.page ?? [], badResponses: o.bad ?? [] });

  it('콘솔 404 문장(주소를 붙인 것)·HTTP 응답을 모은다, 다른 자원은 넣지 않는다', async () => {
    const { faviconHits } = await helpers();
    const h = faviconHits([
      mon({
        console: ['Failed to load resource: the server responded with a status of 404 (Not Found) [http://127.0.0.1:9201/favicon.ico]', 'Failed to load resource: 404 [http://127.0.0.1:9201/x.png]'],
        bad: [
          { url: 'http://127.0.0.1:9201/favicon.ico?v=2', status: 404 },
          { url: 'http://127.0.0.1:9201/favicon.icon', status: 404 },
          { url: 'http://127.0.0.1:9201/a.js', status: 500 },
        ],
      }),
    ]);
    expect(h.console).toHaveLength(1);
    expect(h.console[0]).toMatch(/^p console: .*favicon\.ico\]$/);
    expect(h.http).toEqual(['p HTTP 404 http://127.0.0.1:9201/favicon.ico?v=2']);
    expect(h.all).toEqual([...h.console, ...h.http]);
  });

  it('아무것도 없으면 0건', async () => {
    const { faviconHits } = await helpers();
    expect(faviconHits([mon(), mon()])).toEqual({ console: [], http: [], all: [] });
  });
});

describe('consoleErrorsCheck — 탐침으로 정한 모드를 따른다', () => {
  const mon = (o: { console?: string[]; bad?: { url: string; status: number }[] } = {}) => ({ label: 'p', consoleErrors: o.console ?? [], pageErrors: [], badResponses: o.bad ?? [] });
  async function run(ctx: any, mons: any[]) {
    const { Scenario, consoleErrorsCheck } = await helpers();
    const { countChecks } = await summary();
    const sc = new Scenario('S3', 'S3', { quiet: true, outDir: '/tmp', root: '/tmp', ...ctx });
    const r = consoleErrorsCheck(sc, mons);
    const res = sc.finish(null);
    res.counts = countChecks(res);
    return { r, res, fav: res.checks.find((c: any) => c.name.startsWith('[FAV-1]') && c.level !== 'skip'), skip: res.skipped.find((s: any) => s.check.startsWith('[FAV-1]')) };
  }
  const NOICON_404 = 'Failed to load resource: the server responded with a status of 404 (Not Found) [http://127.0.0.1:9201/favicon.ico]';

  it('(a) 판정 가능(전체 Chrome 탐침) + 아이콘 있는 빌드(0건) → [FAV-1] ✓', async () => {
    const { faviconProbeMode } = await helpers();
    const { fav, skip, res, r } = await run({ engine: 'chromium', favicon: faviconProbeMode(FULL_CHROME) }, [mon()]);
    expect(fav).toMatchObject({ ok: true, level: 'error' });
    expect(skip).toBeUndefined();
    expect(res.status).toBe('pass');
    expect(r.favDecidable).toBe(true);
  });

  it('(b) 판정 가능 + 아이콘 뺀 빌드(404 1건) → [FAV-1] ✕(error)', async () => {
    const { faviconProbeMode } = await helpers();
    const { fav, res } = await run({ engine: 'chromium', favicon: faviconProbeMode(FULL_CHROME) }, [mon({ console: [NOICON_404] })]);
    expect(fav).toMatchObject({ ok: false, level: 'error' });
    expect(res.status).toBe('fail');
  });

  it('(c) 이름 위조 래퍼(탐침 0건) + 아이콘 뺀 빌드(래퍼는 요청하지 않아 0건) → ✓ 가 아니라 비핵심 건너뜀(사유 = 탐침 사유)', async () => {
    const { faviconProbeMode } = await helpers();
    const mode = faviconProbeMode(probe({ faviconRequests: 0, monitorHits: 0, executable: '/w8c/favcap/fakechrome/chrome' }));
    const { fav, skip, res, r } = await run({ engine: 'chromium', favicon: mode }, [mon()]);
    expect(fav).toBeUndefined();
    expect(skip).toMatchObject({ core: false, tags: ['[FAV-1]'], reason: mode.why });
    expect(res.status).toBe('pass-skip');
    expect(r.favDecidable).toBe(false);
  });

  it('판정 불가여도 404 를 실제로 잡으면 실패(기존 동작 유지)', async () => {
    const { faviconProbeMode } = await helpers();
    const viaConsole = await run({ engine: 'webkit', favicon: faviconProbeMode(NO_REQUEST) }, [mon({ console: [NOICON_404] })]);
    expect(viaConsole.fav).toMatchObject({ ok: false, level: 'error' });
    expect(viaConsole.res.status).toBe('fail');
    const viaHttp = await run({ engine: 'chromium', favicon: faviconProbeMode(null) }, [mon({ bad: [{ url: 'http://127.0.0.1:9201/favicon.ico', status: 404 }] })]);
    expect(viaHttp.fav).toMatchObject({ ok: false });
  });

  it('env.favicon 이 없으면 탐침 결과 없음으로 보고 건너뜀(엔진·이름으로 통과시키지 않는다)', async () => {
    const { skip, fav } = await run({ engine: 'chromium' }, [mon()]);
    expect(fav).toBeUndefined();
    expect(skip.reason).toMatch(/탐침 결과 없음/);
  });
});

describe('browserModeLabel — 경로 이름이 아니라 탐침 결과로 적는다', () => {
  it('판정 가능 Chromium: 요청함·전체 Chrome 과 같은 동작, 실행 파일은 그대로', async () => {
    const { browserModeLabel, faviconProbeMode } = await helpers();
    const s = browserModeLabel({ engine: 'chromium', executable: '/opt/c/chrome', source: 'E2E_CHROMIUM_PATH', mode: faviconProbeMode(FULL_CHROME) });
    expect(s).toContain('실행 파일 /opt/c/chrome(E2E_CHROMIUM_PATH)');
    expect(s).toMatch(/아이콘 링크 없으면 요청함\(서버 1건·감시 404 1건\) — 전체 Chrome 과 같은 동작/);
  });

  it('이름이 chrome 이어도 탐침 0건이면 "요청 안 함 — 헤드리스 셸과 같은 동작" — "전체 Chrome" 이라 적지 않는다', async () => {
    const { browserModeLabel, faviconProbeMode } = await helpers();
    const s = browserModeLabel({ engine: 'chromium', executable: '/w8c/favcap/fakechrome/chrome', source: 'E2E_CHROMIUM_PATH', mode: faviconProbeMode(NO_REQUEST) });
    expect(s).toMatch(/아이콘 링크 없어도 요청 안 함\(서버 0건\) — 헤드리스 셸과 같은 동작/);
    expect(s).not.toMatch(/전체 Chrome/);
  });

  it('기본 실행 파일·WebKit·탐침 실패·탐침 없음·요청만 하고 감시 0건', async () => {
    const { browserModeLabel, faviconProbeMode } = await helpers();
    expect(browserModeLabel({ engine: 'chromium', mode: faviconProbeMode(NO_REQUEST) })).toMatch(/^Chromium\(헤드리스\) · Playwright 기본 실행 파일 · /);
    const wk = browserModeLabel({ engine: 'webkit', mode: faviconProbeMode(NO_REQUEST) });
    expect(wk).toMatch(/^Playwright webkit\(헤드리스\) · 실기기 Safari 아님 · /);
    expect(wk).toMatch(/요청 안 함\(서버 0건\)$/);
    expect(browserModeLabel({ engine: 'webkit', mode: faviconProbeMode(FULL_CHROME) })).toMatch(/요청함\(서버 1건·감시 404 1건\)$/);
    expect(browserModeLabel({ engine: 'chromium', mode: faviconProbeMode(probe({ error: 'boom' })) })).toMatch(/시작 탐침 실패 — 동작 모름$/);
    expect(browserModeLabel({ engine: 'chromium' })).toMatch(/시작 탐침 없음 — 동작 모름$/);
    expect(browserModeLabel({ engine: 'chromium', mode: faviconProbeMode(probe({ faviconRequests: 1, monitorHits: 0 })) })).toMatch(/요청은 함\(서버 1건\)·감시 404 0건$/);
  });
});

/**
 * probeFaviconCapability 를 가짜 브라우저로 돌린다 — 진짜 HTTP 서버(127.0.0.1 임시 포트)는 그대로 쓰고, 페이지만 흉내 낸다.
 * kind: 'requests'(아이콘 없으면 /favicon.ico 를 요청하고 콘솔에 404) · 'silent-request'(요청은 하지만 콘솔·응답에 안 남김) · 'none'(요청 안 함)
 */
function fakeBrowser(kind: 'requests' | 'silent-request' | 'none', opts: { failContext?: boolean } = {}) {
  const state = { contexts: 0, closed: 0, urls: [] as string[] };
  const get = (url: string) =>
    new Promise<{ status: number; body: string }>((resolve, reject) => {
      const req = request(url, { agent: false }, (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (c) => (body += c));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
      });
      req.on('error', reject);
      req.end();
    });
  const browser = {
    async newContext() {
      if (opts.failContext) throw new Error('context 를 만들지 못함(가짜)');
      state.contexts++;
      const handlers: Record<string, ((x: any) => void)[]> = {};
      const page = {
        on(ev: string, cb: (x: any) => void) {
          (handlers[ev] ??= []).push(cb);
        },
        async goto(url: string) {
          state.urls.push(url);
          const r = await get(url);
          if (r.status !== 200 || /rel=["']?icon/.test(r.body)) throw new Error(`탐침 페이지가 이상함 ${r.status}`);
          if (kind === 'none') return;
          const fav = new URL('/favicon.ico', url).href;
          setTimeout(() => {
            get(fav)
              .then((f) => {
                if (kind === 'requests' && f.status === 404)
                  for (const cb of handlers.console ?? [])
                    cb({ type: () => 'error', text: () => 'Failed to load resource: the server responded with a status of 404 (Not Found)', location: () => ({ url: fav }) });
              })
              .catch(() => {});
          }, 20);
        },
      };
      return {
        async newPage() {
          return page;
        },
        async close() {
          state.closed++;
        },
      };
    },
  };
  return { browser, state, get };
}

describe('probeFaviconCapability — 하네스 서버로 실제 요청을 센다(가짜 페이지)', () => {
  it('요청하고 404 를 남기는 브라우저 → 서버 1건·감시 1건·시간 초과 아님 → 판정 가능, 컨텍스트·서버를 닫는다', async () => {
    const { probeFaviconCapability, faviconProbeMode } = await helpers();
    const { browser, state, get } = fakeBrowser('requests');
    const p = await probeFaviconCapability(browser, { capMs: 2000 });
    expect(p).toMatchObject({ faviconRequests: 1, monitorHits: 1, consoleHits: 1, httpHits: 0, timedOut: false, error: null, pageHasIconLink: false });
    expect(p.page).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/favcap-probe\.html$/);
    expect(p.serverRequests.map((r: any) => [r.path, r.status])).toEqual([
      ['/favcap-probe.html', 200],
      ['/favicon.ico', 404],
    ]);
    expect(typeof p.firstFaviconRequestMs).toBe('number');
    expect(Date.parse(p.finishedAt)).toBeGreaterThanOrEqual(Date.parse(p.startedAt));
    expect(faviconProbeMode(p).decidable).toBe(true);
    expect(state).toMatchObject({ contexts: 1, closed: 1 });
    // 탐침 서버는 닫혔다
    await expect(get(p.page)).rejects.toThrow();
  });

  it('요청하지 않는 브라우저(헤드리스 셸·위조 래퍼) → capMs 뒤 시간 초과·0건 → 판정 불가', async () => {
    const { probeFaviconCapability, faviconProbeMode } = await helpers();
    const { browser, state } = fakeBrowser('none');
    const t0 = Date.now();
    const p = await probeFaviconCapability(browser, { capMs: 300 });
    expect(Date.now() - t0).toBeGreaterThanOrEqual(300);
    expect(p).toMatchObject({ faviconRequests: 0, monitorHits: 0, timedOut: true, error: null, firstFaviconRequestMs: null });
    expect(faviconProbeMode(p)).toMatchObject({ decidable: false, basis: 'probe' });
    expect(state.closed).toBe(1);
  });

  it('요청은 하지만 감시에 안 남는 브라우저 → 서버 1건·감시 0건 → 판정 불가', async () => {
    const { probeFaviconCapability, faviconProbeMode } = await helpers();
    const { browser } = fakeBrowser('silent-request');
    const p = await probeFaviconCapability(browser, { capMs: 400 });
    expect(p).toMatchObject({ faviconRequests: 1, monitorHits: 0, timedOut: true });
    expect(faviconProbeMode(p).why).toMatch(/404 가 보이지 않음/);
  });

  it('컨텍스트를 못 만들면 오류를 적고(던지지 않음) 서버를 닫는다 → 판정 불가', async () => {
    const { probeFaviconCapability, faviconProbeMode } = await helpers();
    const { browser, get } = fakeBrowser('requests', { failContext: true });
    const p = await probeFaviconCapability(browser, { capMs: 300 });
    expect(p.error).toMatch(/context 를 만들지 못함/);
    expect(faviconProbeMode(p).decidable).toBe(false);
    await expect(get(p.page)).rejects.toThrow();
  });
});

describe('소스: run.mjs 는 시작 탐침으로 정하고 경로 이름은 참고로만 남긴다', () => {
  it('탐침 → faviconProbeMode → env.favicon·report.env.faviconCheck·browserMode, 빌드·시나리오보다 먼저', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('../../e2e/run.mjs', import.meta.url), 'utf8');
    expect(src).toMatch(/const favProbe = await probeFaviconCapability\(browser\);/);
    expect(src).toMatch(/const favicon = faviconProbeMode\(favProbe\);/);
    expect(src).toMatch(/report\.env\.faviconCheck = \{\n\s+\.\.\.favicon,/);
    expect(src).toMatch(/pathGuess: \{ decidable: pathGuess\.decidable, why: pathGuess\.why, usedForVerdict: false \}/);
    expect(src).toMatch(/report\.env\.browserMode = browserModeLabel\(\{ engine, executable: exe \?\? null, source: exeSource, mode: favicon \}\);/);
    expect(src).toMatch(/\n\s+favicon,\n/);
    // 경로 이름으로 정한 값이 판정(env.favicon)으로 가지 않는다
    expect(src).not.toMatch(/const favicon = faviconCheckMode/);
    expect(src).not.toMatch(/전체 Chrome 실행 파일\(E2E_CHROMIUM_PATH/);
    // 순서: 탐침 → 빌드 → 서버 → 시나리오
    const at = (re: RegExp) => src.search(re);
    expect(at(/await probeFaviconCapability\(browser\)/)).toBeGreaterThan(0);
    expect(at(/await probeFaviconCapability\(browser\)/)).toBeLessThan(at(/await buildClient\(/));
    expect(at(/await buildClient\(/)).toBeLessThan(at(/for \(const \[id, mod\] of selected\)/));
  });
});

/**
 * R8C-FAV1-PER-SCENARIO-CACHE(8차 patch8c): 시작 탐침은 '이 실행이 판정 가능한가'만 정한다. 전체 Chrome 은 /favicon.ico 실패를 브라우저 전역·
 * 주소별로 캐시해(review8c probe/ctxprobe.mjs: 같은 포트 새 컨텍스트는 서버 0건·콘솔 0건) 방 서버 주소를 처음 연 페이지 다음부터는 0건이
 * '404 없음'의 증거가 아니다. 통과 조건(0건)은 그대로 두고, monitor 가 브라우저마다 출처를 처음 연 페이지를 적어 consoleErrorsCheck 가
 * 0건 점검 이름에 증거 범위(first·cached·unknown)를 단다.
 */
describe('R8C-FAV1-PER-SCENARIO-CACHE — 0건의 증거 범위', () => {
  /** monitor 가 붙는 최소 가짜 페이지 — framenavigated 를 직접 낸다 */
  function fakeNavPage(browserKey: object) {
    const handlers: Record<string, ((x: any) => void)[]> = {};
    const frame = { url: () => 'about:blank' };
    const ctx = { browser: () => browserKey };
    const page = {
      on(ev: string, cb: (x: any) => void) {
        (handlers[ev] ??= []).push(cb);
      },
      mainFrame: () => frame,
      context: () => ctx,
      nav(url: string, sub = false) {
        const f = sub ? { url: () => url } : frame;
        if (!sub) frame.url = () => url;
        for (const cb of handlers.framenavigated ?? []) cb(f);
      },
    };
    return page;
  }

  it('monitor: 브라우저마다 출처를 처음 연 페이지만 first — 같은 브라우저 둘째 페이지는 first 아님, 다른 브라우저는 다시 first, http(s) 밖·하위 프레임은 적지 않음', async () => {
    const { monitor } = await helpers();
    const b1 = {};
    const b2 = {};
    const p1 = fakeNavPage(b1);
    const m1 = monitor(p1, 'A-past');
    p1.nav('about:blank');
    p1.nav('http://127.0.0.1:9231/');
    p1.nav('http://127.0.0.1:9231/?room=x');
    p1.nav('http://127.0.0.1:9999/', true);
    expect(m1.origins.map((o: any) => [o.origin, o.first])).toEqual([['http://127.0.0.1:9231', true]]);
    const p2 = fakeNavPage(b1);
    const m2 = monitor(p2, 'M-ipad-portrait');
    p2.nav('http://127.0.0.1:9231/');
    expect(m2.origins).toMatchObject([{ origin: 'http://127.0.0.1:9231', first: false, opener: { label: 'A-past' } }]);
    const p3 = fakeNavPage(b2);
    const m3 = monitor(p3, 'other-browser');
    p3.nav('http://127.0.0.1:9231/');
    expect(m3.origins[0].first).toBe(true);
  });

  it('faviconEvidence: first → 증거(그 출처 기록에 시나리오 id), cached → 누가 먼저 열었는지 적고 증거 아님, unknown → 증거라 하지 않음', async () => {
    const { monitor, faviconEvidence } = await helpers();
    const b = {};
    const pa = fakeNavPage(b);
    const ma = monitor(pa, 'A-past');
    pa.nav('http://127.0.0.1:9232/');
    const first = faviconEvidence([ma], 'S1');
    expect(first).toMatchObject({ scope: 'first', firstOrigins: ['http://127.0.0.1:9232'], firstBy: ['A-past'] });
    expect(first.note).toMatch(/처음 연 페이지\(A-past\) 포함 — 0건이 증거/);
    const pb = fakeNavPage(b);
    const mb = monitor(pb, 'M-android-portrait');
    pb.nav('http://127.0.0.1:9232/');
    const cached = faviconEvidence([mb], 'S4');
    expect(cached).toMatchObject({ scope: 'cached', openedFirstBy: ['S1 A-past'] });
    expect(cached.note).toMatch(/이 시나리오만의 증거 아님: 같은 브라우저의 S1 A-past 가 이 주소를 먼저 열었다/);
    // 첫 페이지와 뒤 페이지가 한 시나리오에 같이 있으면 first(그 시나리오가 첫 페이지를 감시)
    expect(faviconEvidence([ma, mb], 'S1').scope).toBe('first');
    // 출처 기록이 없는 감시(가짜·탐색 전)는 unknown
    const unknown = faviconEvidence([{ label: 'p', consoleErrors: [], pageErrors: [], badResponses: [] }], 'S2');
    expect(unknown).toMatchObject({ scope: 'unknown' });
    expect(unknown.note).toMatch(/증거라 하지 않음/);
  });

  it('consoleErrorsCheck(판정 가능): 0건 통과 조건은 그대로, 이름에 범위를 단다 — 둘째 컨텍스트의 0건은 "증거 아님"', async () => {
    const { Scenario, consoleErrorsCheck, faviconProbeMode, monitor } = await helpers();
    const b = {};
    const favicon = faviconProbeMode(FULL_CHROME);
    const s1 = new Scenario('S3', 'S3', { quiet: true, outDir: '/tmp', root: '/tmp', engine: 'chromium', favicon });
    const p1 = fakeNavPage(b);
    const m1 = monitor(p1, 'A');
    p1.nav('http://127.0.0.1:9233/');
    const r1 = consoleErrorsCheck(s1, [m1]);
    const c1 = s1.checks.find((c: any) => c.name.startsWith('[FAV-1]'));
    expect(c1).toMatchObject({ ok: true, level: 'error' });
    expect(c1.name).toMatch(/^\[FAV-1\] \/favicon\.ico 404 없음 \(콘솔·HTTP 404 0건\) — 이 브라우저에서 http:\/\/127\.0\.0\.1:9233 를 처음 연 페이지\(A\) 포함 — 0건이 증거$/);
    expect(r1.favEvidence.scope).toBe('first');
    const s2 = new Scenario('S4', 'S4', { quiet: true, outDir: '/tmp', root: '/tmp', engine: 'chromium', favicon });
    const p2 = fakeNavPage(b);
    const m2 = monitor(p2, 'M-ipad-portrait');
    p2.nav('http://127.0.0.1:9233/');
    const r2 = consoleErrorsCheck(s2, [m2]);
    const c2 = s2.checks.find((c: any) => c.name.startsWith('[FAV-1]'));
    expect(c2).toMatchObject({ ok: true, level: 'error' });
    expect(c2.name).toMatch(/이 시나리오만의 증거 아님: 같은 브라우저의 S3 A 가 이 주소를 먼저 열었다/);
    expect(c2.detail).toMatchObject({ evidence: { scope: 'cached' } });
    expect(r2.favEvidence.scope).toBe('cached');
    // 404 를 잡으면 범위와 상관없이 실패 — 이름·기록은 예전 그대로
    const s3 = new Scenario('S5', 'S5', { quiet: true, outDir: '/tmp', root: '/tmp', engine: 'chromium', favicon });
    const p3 = fakeNavPage(b);
    const m3 = monitor(p3, 'K');
    p3.nav('http://127.0.0.1:9233/');
    m3.consoleErrors.push('Failed to load resource: the server responded with a status of 404 (Not Found) [http://127.0.0.1:9233/favicon.ico]');
    consoleErrorsCheck(s3, [m3]);
    const c3 = s3.checks.find((c: any) => c.name.startsWith('[FAV-1]'));
    expect(c3).toMatchObject({ ok: false, level: 'error', name: '[FAV-1] /favicon.ico 404 없음 (콘솔·HTTP 404 1건)' });
  });

  it('판정 불가 실행의 0건은 예전처럼 비핵심 건너뜀(범위를 달아 통과로 바꾸지 않는다)', async () => {
    const { Scenario, consoleErrorsCheck, faviconProbeMode, monitor } = await helpers();
    const p = fakeNavPage({});
    const m = monitor(p, 'A');
    p.nav('http://127.0.0.1:9234/');
    const sc = new Scenario('S1', 'S1', { quiet: true, outDir: '/tmp', root: '/tmp', engine: 'webkit', favicon: faviconProbeMode(NO_REQUEST) });
    consoleErrorsCheck(sc, [m]);
    expect(sc.checks.find((c: any) => c.name.startsWith('[FAV-1]') && c.level !== 'skip')).toBeUndefined();
  });

  it('판정 가능 사유는 실행 단위임을 말한다(0건 증거는 방 서버 주소를 처음 연 페이지)', async () => {
    const { faviconProbeMode } = await helpers();
    const why = faviconProbeMode(FULL_CHROME).why;
    expect(why).toMatch(/판정 가능\(실행 단위\)/);
    expect(why).toMatch(/그 뒤 컨텍스트는 파비콘 실패 캐시로 다시 요청하지 않아 0건이 증거가 아님/);
  });
});
