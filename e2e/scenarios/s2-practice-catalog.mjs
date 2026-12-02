/**
 * S2 1인 연습 → 도록 — lobby-practice → 상단 좌석 교대 막대로 과거/미래를 번갈아 조작해 1장 관문 → 도록 화면.
 * 도록: 인쇄 버튼 존재·동작(window.print 호출), HTML/JSON 저장(다운로드 이벤트·내용 확인).
 * 7차(F6 — 엔진 검증 핵심 흐름): 도록 표시·인쇄 호출·인쇄용 스타일·HTML/JSON 저장을 단계 실패뿐 아니라 [F6-*] error 점검으로도 센다
 * (WebKit 실행에서 무엇이 통과·실패했는지 점검 이름으로 남게).
 * 8차: [F6-SAVE-HTML]·[F6-SAVE-JSON] 에 화면 안내(.cat-msg·role=status)가 다운로드 요청 문구인지('저장했습니다' 아님) error 점검을 더했다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Scenario, auditBadges, consoleErrorsCheck, deviceProfile, monitor, pick, waitTextIn } from '../lib/helpers.mjs';
import { mineChapter, seat, startPractice } from '../lib/flows.mjs';

/** 도록 저장 버튼을 누른 뒤의 화면 안내(8차) — apps/client/src/screens/catalog/download.ts DOWNLOAD_REQUESTED_TEXT 와 같은 글자 */
const SAVE_REQUESTED_MSG = '다운로드를 요청했습니다. 브라우저의 다운로드 목록을 확인하세요.';

export async function run(env) {
  const sc = new Scenario('S2', '1인 연습 → 1장 관문 → 도록(인쇄·HTML/JSON 저장)', env);
  const { name: _n, engineNote: _e, ...dev } = deviceProfile(env.devices, 'iPad (gen 7)');
  const ctx = await env.browser.newContext({ ...dev, locale: 'ko-KR', acceptDownloads: true });
  const page = await ctx.newPage();
  const mon = monitor(page, 'practice');
  let err = null;
  sc.extra = { catalog: {} };
  try {
    await page.goto(env.baseUrl, { waitUntil: 'domcontentloaded' });
    const pages = [['practice', page]];
    await sc.step('로비: 1인 연습 시작 → 과거 좌석 화면', async () => {
      await startPractice(page);
      await waitTextIn(page.locator('main'), /연습/, 5000);
    }, { pages });
    const sockets = mon.sockets;
    sc.check('연습은 좌석 두 개를 소켓 두 개로 잡는다', sockets >= 2, { sockets });
    {
      // 연습 안내(공개 튜토리얼): 첫 단계 '흔적 남기기', 좌석 '과거'
      const g = page.locator('[data-testid="tut-guide"]');
      const step = await g.getAttribute('data-step', { timeout: 3000 }).catch(() => null);
      const now = (await page.locator('[data-testid="tut-now"]').first().innerText({ timeout: 3000 }).catch(() => '')).replace(/\s+/g, ' ');
      sc.extra.tutorial = { startStep: step, startNow: now.slice(0, 120) };
      sc.check('연습 안내: 시작 단계 data-step="trace"(흔적 남기기)', step === 'trace', { step, now: now.slice(0, 120) });
    }
    await sc.shot(page, 'practice-past-start');

    // 좌석 교대: 연습 안내가 '…좌석으로 바꾸기'(tut-switch)를 보이면 그것을 누르고, 아니면 위쪽 교대 막대를 쓴다
    const switches = { guide: 0, topbar: 0, guideSteps: [] };
    const sw = async (r) => {
      const want = r === 'past' ? '과거' : '미래';
      const active = await page.locator(`[data-testid="seat-switch-${r}"]`).getAttribute('aria-pressed', { timeout: 3000 }).catch(() => null);
      if (active === 'true') return;
      const tsw = page.locator('[data-testid="tut-switch"]');
      if ((await tsw.count()) && (await tsw.first().isVisible()) && (await tsw.first().innerText({ timeout: 3000 })).includes(want)) {
        switches.guideSteps.push(await page.locator('[data-testid="tut-guide"]').getAttribute('data-step', { timeout: 3000 }).catch(() => null));
        await tsw.first().click();
        switches.guide++;
      } else switches.topbar++;
      await seat(page, r);
    };
    await mineChapter(sc, { pp: page, pm: mon, fp: page, fm: mon, sw, route: 'A' });
    sc.extra.seatSwitches = switches;
    sc.check(`연습 안내의 좌석 바꾸기 버튼(tut-switch)으로 교대 ${switches.guide}회 (위쪽 막대 ${switches.topbar}회, 단계 ${switches.guideSteps.join('·')})`, switches.guide >= 2, switches);

    await sc.step('연습 관문 → 도록 화면(표지·도판·마지막 면)', async () => {
      const cat = await pick('catalog', [
        { how: 'testid', loc: page.locator('[data-testid="catalog"]') },
        { how: 'css', loc: page.locator('main.catalog') },
      ], { timeout: 10000 });
      const step = await page.locator('[data-testid="tut-guide"]').getAttribute('data-step', { timeout: 3000 }).catch(() => null);
      const done = (await page.locator('[data-testid="tut-now"]').first().innerText({ timeout: 3000 }).catch(() => '')).replace(/\s+/g, ' ');
      sc.extra.tutorial.endStep = step;
      sc.check('연습 안내: 도록에서 "연습 완료"(data-step=complete)', step === 'complete' && /연습 완료/.test(done), { step, done: done.slice(0, 120) });
      const t = await cat.innerText();
      const shown = { plate1: /도판 1/.test(t), lastFace: /마지막 면/.test(t), practice: /연습 도록/.test(t), diary: /아이의 일기/.test(t) };
      sc.check(`[F6-CATALOG] 도록 표시: 도판 1 · 마지막 면 · '연습 도록' · 아이의 일기`, Object.values(shown).every(Boolean), shown);
      if (!shown.plate1) throw new Error('도판 1 없음');
      if (!shown.lastFace) throw new Error('마지막 면 없음');
      if (!shown.practice) throw new Error('연습 도록 표시 없음');
      sc.extra.catalog.diary = /아이의 일기\s*\n?([^\n]+)/.exec(t)?.[1]?.trim() ?? null;
      return `일기: ${sc.extra.catalog.diary}`;
    }, { pages });
    await sc.shot(page, 'catalog-top');
    await sc.shot(page, 'catalog-full', { fullPage: true });

    await sc.step('도록: 인쇄 버튼 존재 → 누르면 window.print 호출', async () => {
      await page.evaluate(() => {
        window.__printed = 0;
        window.print = () => {
          window.__printed++;
        };
      });
      const b = await pick('print', [
        { how: 'testid', loc: page.locator('[data-testid="catalog-print"]') },
        { how: 'role', loc: page.getByRole('button', { name: /인쇄/ }) },
      ]);
      await b.click();
      const n = await page.evaluate(() => window.__printed);
      sc.check(`[F6-PRINT] 도록 '인쇄' 버튼 → window.print 호출 ${n}회(기대 1)`, n === 1, { printed: n });
      if (n !== 1) throw new Error(`print 호출 ${n}회`);
    }, { pages });

    const dlDir = join(env.outDir, 'downloads');
    for (const kind of ['HTML', 'JSON']) {
      await sc.step(`도록: ${kind} 저장 → 다운로드 이벤트·내용`, async () => {
        const b = await pick(`save-${kind}`, [
          { how: 'testid', loc: page.locator(`[data-testid="catalog-save-${kind.toLowerCase()}"]`) },
          { how: 'role', loc: page.getByRole('button', { name: new RegExp(`${kind}(으)?로 저장`) }) },
        ]);
        const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), b.click()]);
        // 8차: 화면 안내 — 앱(downloadText)은 다운로드를 요청만 하고 파일 저장 완료를 확인하지 않으므로
        // 보이는 안내(.cat-msg)와 낭독 영역(role=status)이 '저장했습니다'가 아니라 요청 문구여야 한다.
        // (JSON 은 HTML 다음이라 같은 문구가 이미 떠 있다 — 실패 문구로 바뀌지 않았는지까지 본다)
        {
          const shown = ((await waitTextIn(page.locator('[data-testid="catalog"] .cat-msg'), /요청했습니다|저장할 수 없습니다|저장했/, 5000).catch(() => '')) || '').trim();
          const live = ((await page.locator('[data-testid="catalog"] [role="status"]').first().textContent({ timeout: 3000 }).catch(() => '')) || '').trim();
          const msgOk = shown === SAVE_REQUESTED_MSG && live === SAVE_REQUESTED_MSG && !/저장했/.test(shown + live);
          sc.check(`[F6-SAVE-${kind}] 화면 안내(.cat-msg·role=status) = '${SAVE_REQUESTED_MSG}' ('저장했습니다' 아님)`, msgOk, { shown, live });
          sc.extra.catalog.saveMsg = { ...(sc.extra.catalog.saveMsg ?? {}), [kind]: { shown, live } };
        }
        const file = join(dlDir, dl.suggestedFilename());
        await dl.saveAs(file);
        const text = readFileSync(file, 'utf8');
        if (kind === 'JSON') {
          let j = null;
          try {
            j = JSON.parse(text);
          } catch {
            /* 아래 점검에서 실패 */
          }
          const entries = j?.entries ?? j?.catalog?.entries;
          sc.check(`[F6-SAVE-JSON] 'JSON으로 저장' → 다운로드 ${dl.suggestedFilename()}(${text.length}자) · 엔트리 ${entries?.length ?? '없음'}개(기대 1)`, Array.isArray(entries) && entries.length === 1, { file: dl.suggestedFilename(), bytes: text.length });
          if (!Array.isArray(entries) || entries.length !== 1) throw new Error(`entries ${entries?.length}`);
          sc.extra.catalog.json = { file: dl.suggestedFilename(), bytes: text.length, keys: Object.keys(j).slice(0, 10) };
        } else {
          const html = { doc: /<html/i.test(text), title: /학계에서는 이것을 새장으로 본다/.test(text), plate: /도판 1/.test(text), noScript: !/<script/i.test(text), ext: /\.html?$/i.test(dl.suggestedFilename()) };
          sc.check(`[F6-SAVE-HTML] 'HTML로 저장' → 다운로드 ${dl.suggestedFilename()}(${text.length}자): <html>·게임 제목·도판 1 있음, script 없음`, Object.values(html).every(Boolean), html);
          if (!html.doc || !html.title) throw new Error('HTML 내용 이상');
          if (!html.noScript) throw new Error('저장 HTML 에 script 가 있다');
          sc.extra.catalog.html = { file: dl.suggestedFilename(), bytes: text.length, ...html };
        }
        return `${dl.suggestedFilename()} (${text.length}자)`;
      }, { pages });
    }

    await sc.step('도록: 인쇄 CSS(print 매체)에서 도구 막대 숨김', async () => {
      await page.emulateMedia({ media: 'print' });
      const hidden = await page.evaluate(() => {
        const tb = document.querySelector('.cat-toolbar, [role="toolbar"]');
        return tb ? getComputedStyle(tb).display === 'none' : null;
      });
      await page.emulateMedia({ media: 'screen' });
      sc.check(`[F6-PRINT] 인쇄용 스타일(print 매체): 도록 도구 막대 숨김 (${hidden})`, hidden === true, { hidden });
      if (hidden !== true) throw new Error(`도구 막대 display=${hidden}`);
    }, { pages });

    env.shared.badgeAudits = env.shared.badgeAudits ?? [];
    await sc.step('도록 → 게임 화면으로 돌아가기 → 도록 다시 보기', async () => {
      const back = await pick('catalog-back', [
        { how: 'testid', loc: page.locator('[data-testid="catalog-back"]') },
        { how: 'role', loc: page.getByRole('button', { name: /게임 화면으로/ }) },
      ]);
      await back.click();
      env.shared.badgeAudits.push({ where: 'S2 연습 종료 후 게임 화면', ...(await auditBadges(page)) });
      const again = await pick('catalog-reopen', [
        { how: 'testid', loc: page.locator('[data-testid="catalog-reopen"]') },
        { how: 'role', loc: page.getByRole('button', { name: /도록 다시 보기/ }) },
      ]);
      await again.click();
      await pick('catalog', [
        { how: 'testid', loc: page.locator('[data-testid="catalog"]') },
        { how: 'css', loc: page.locator('main.catalog') },
      ]);
    }, { pages });
  } catch (e) {
    err = e;
  } finally {
    consoleErrorsCheck(sc, [mon]);
    await ctx.close().catch(() => {});
  }
  return sc.finish(err);
}
