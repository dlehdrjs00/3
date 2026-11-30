/**
 * S2 1인 연습 → 도록 — lobby-practice → 상단 좌석 교대 막대로 과거/미래를 번갈아 조작해 1장 관문 → 도록 화면.
 * 도록: 인쇄 버튼 존재·동작(window.print 호출), HTML/JSON 저장(다운로드 이벤트·내용 확인).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Scenario, auditBadges, deviceProfile, monitor, pick, waitTextIn } from '../lib/helpers.mjs';
import { mineChapter, seat, startPractice } from '../lib/flows.mjs';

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
    await sc.shot(page, 'practice-past-start');

    await mineChapter(sc, { pp: page, pm: mon, fp: page, fm: mon, sw: (r) => seat(page, r), route: 'A' });

    await sc.step('연습 관문 → 도록 화면(표지·도판·마지막 면)', async () => {
      const cat = await pick('catalog', [
        { how: 'testid', loc: page.locator('[data-testid="catalog"]') },
        { how: 'css', loc: page.locator('main.catalog') },
      ], { timeout: 10000 });
      const t = await cat.innerText();
      if (!/도판 1/.test(t)) throw new Error('도판 1 없음');
      if (!/마지막 면/.test(t)) throw new Error('마지막 면 없음');
      if (!/연습 도록/.test(t)) throw new Error('연습 도록 표시 없음');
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
        const file = join(dlDir, dl.suggestedFilename());
        await dl.saveAs(file);
        const text = readFileSync(file, 'utf8');
        if (kind === 'JSON') {
          const j = JSON.parse(text);
          const entries = j.entries ?? j.catalog?.entries;
          if (!Array.isArray(entries) || entries.length !== 1) throw new Error(`entries ${entries?.length}`);
          sc.extra.catalog.json = { file: dl.suggestedFilename(), bytes: text.length, keys: Object.keys(j).slice(0, 10) };
        } else {
          if (!/<html/i.test(text) || !/학계에서는 이것을 새장으로 본다/.test(text)) throw new Error('HTML 내용 이상');
          if (/<script/i.test(text)) throw new Error('저장 HTML 에 script 가 있다');
          sc.extra.catalog.html = { file: dl.suggestedFilename(), bytes: text.length };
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
      if (hidden !== true) throw new Error(`도구 막대 display=${hidden}`);
    }, { pages });

    env.shared.badgeAudits = env.shared.badgeAudits ?? [];
    await sc.step('도록 → 게임 화면으로 돌아가기 → 도록 다시 보기', async () => {
      const back = await pick('catalog-back', [{ how: 'role', loc: page.getByRole('button', { name: /게임 화면으로/ }) }]);
      await back.click();
      env.shared.badgeAudits.push({ where: 'S2 연습 종료 후 게임 화면', ...(await auditBadges(page)) });
      const again = await pick('catalog-reopen', [{ how: 'role', loc: page.getByRole('button', { name: /도록 다시 보기/ }) }]);
      await again.click();
      await pick('catalog', [{ how: 'css', loc: page.locator('main.catalog') }]);
    }, { pages });
  } catch (e) {
    err = e;
  } finally {
    const errs = [...mon.consoleErrors, ...mon.pageErrors];
    sc.check('콘솔·페이지 오류 0', errs.length === 0, errs.slice(0, 10));
    await ctx.close().catch(() => {});
  }
  return sc.finish(err);
}
