/**
 * S6 색 비의존 — 상태를 색만으로 구별하지 않는지 DOM 으로 검사한다.
 *  - 모든 .badge 에 기호(.badge-sym)와 글자(.badge-text)가 둘 다 있는가 (여러 화면에서)
 *  - 연결 상태(상단 배지)·심사 결과(기각/승인)·빚 상태(열림/회수)·상대 접속 상태가 글자로도 표시되는가
 *  - tone-* 색 클래스를 가진 요소가 글자 없이 색만 갖지 않는가
 * 두 사람 방(데스크톱 Chromium 컨텍스트 2개)에서 1장(기각 → 수정 → 승인) → 2장 빚 열림 → 회수까지 진행한다.
 */
import { Scenario, auditBadges, monitor, pastAction, pick, press, waitTextIn } from '../lib/helpers.mjs';
import { createRoom, futureCite, futureInvestigate, futureSaveAndReview, futureVerdict, futureWrite, joinRoom, mineChapter, pastAdvance } from '../lib/flows.mjs';

async function toneTextAudit(page) {
  return page.evaluate(() => {
    const bad = [];
    let total = 0;
    for (const el of document.querySelectorAll('[class*="tone-"]')) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || el.getBoundingClientRect().width === 0) continue;
      total++;
      const t = (el.innerText || el.textContent || '').trim();
      // 기호 하나만 있는 요소(예: 장식 기호)는 옆 글자와 짝을 이루는지 부모 글자로 본다
      const parentText = (el.parentElement?.innerText || '').trim();
      if (!t || (t.length <= 1 && parentText.length <= 1)) bad.push(el.outerHTML.slice(0, 140));
    }
    return { total, bad };
  });
}

async function topbarConn(page) {
  return page.evaluate(() => {
    const b = document.querySelector('.topbar .badge');
    return b ? { sym: b.querySelector('.badge-sym')?.textContent?.trim(), text: b.querySelector('.badge-text')?.textContent?.trim() } : null;
  });
}

export async function run(env) {
  const sc = new Scenario('S6', '색 비의존 — 상태를 기호+글자로 표시하는지 DOM 검사', env);
  const pastCtx = await env.browser.newContext({ viewport: { width: 1280, height: 860 }, locale: 'ko-KR' });
  const futCtx = await env.browser.newContext({ viewport: { width: 1280, height: 860 }, locale: 'ko-KR' });
  const pp = await pastCtx.newPage();
  let fp = await futCtx.newPage();
  const pm = monitor(pp, 'past');
  let fm = monitor(fp, 'future');
  const mons = [pm, fm];
  const audits = [];
  sc.extra = { badgeAudits: audits, states: {} };
  let err = null;
  const pages = [['past', pp], ['future', fp]];
  const badgeAudit = async (page, where) => {
    const a = await auditBadges(page);
    const tones = await toneTextAudit(page);
    audits.push({ where, total: a.total, bad: a.bad.length, samples: a.samples, toneTotal: tones.total, toneBad: tones.bad.length });
    sc.check(`${where}: 배지 ${a.total}개 모두 기호+글자`, a.bad.length === 0 && a.total > 0, a.bad.slice(0, 5));
    sc.check(`${where}: 색 클래스(tone-*) 요소 ${tones.total}개 모두 글자 있음`, tones.bad.length === 0, tones.bad.slice(0, 5));
  };
  try {
    await pp.goto(env.baseUrl, { waitUntil: 'domcontentloaded' });
    await fp.goto(env.baseUrl, { waitUntil: 'domcontentloaded' });
    let code;
    await sc.step('두 사람 방: 과거 만들기 · 미래 입장', async () => {
      code = await createRoom(pp, 'past');
      await joinRoom(fp, code, 'future');
    }, { pages });

    const conn = await topbarConn(pp);
    sc.extra.states.connection = conn;
    sc.check('연결 상태: 상단 배지 기호+글자("연결됨")', conn && conn.sym && /연결됨/.test(conn.text ?? ''), conn);

    let rejected = null;
    await mineChapter(sc, {
      pp,
      pm,
      fp,
      fm,
      route: 'A',
      shots: false,
      afterPlace: async () => {
        // 금지 표현 문장으로 먼저 심사 → 기각이 글자로 보이는지 (C2 화면 쪽 확인)
        await sc.step('심사 결과(기각): "순간이동" 문장 → 기각 글자·다음 행동', async () => {
          await futureInvestigate(fp, fm, '앞면', '빗장');
          await futureWrite(fp, '광부들은 이 새장으로 순간이동했다', '만능 열쇠');
          await futureCite(fp);
          await futureSaveAndReview(fp, fm);
          const v = await futureVerdict(fp);
          const panel = await pick('review-panel', [{ how: 'role', loc: fp.getByRole('region', { name: /심사서/ }) }, { how: 'css', loc: fp.locator('.fx-review') }]);
          const t = await panel.innerText();
          const sym = await fp.locator('.fx-verdict-sym').first().innerText().catch(() => '');
          rejected = { verdict: v, sym, hasNext: /다음 행동/.test(t), hasMissing: /부족한 근거|사유/.test(t) };
          if (!/기각/.test(v)) throw new Error(`판정 ${v}`);
          await sc.shot(fp, 'future-rejected');
          await badgeAudit(fp, '미래(기각 심사서)');
          // 수정: 문장을 비우고 아래 정상 흐름이 새 논문으로 다시 쓴다
          const fresh = fp.getByRole('button', { name: '새 논문으로 시작' });
          if (await fresh.count()) await fresh.first().click();
          await fp.getByRole('button', { name: /인용 모두 해제/ }).click().catch(() => {});
          return `${sym} ${v}`;
        }, { pages });
      },
      onReview: async () => {
        const v = await futureVerdict(fp);
        const sym = await fp.locator('.fx-verdict-sym').first().innerText().catch(() => '');
        sc.extra.states.approved = { verdict: v, sym };
        sc.check('심사 결과(승인): 기호+글자', /승인/.test(v) && !!sym.trim(), { v, sym });
        await badgeAudit(fp, '미래(승인 심사서·논문 목록)');
      },
      afterReveal: async () => {
        await badgeAudit(pp, '과거(시험 중·드러난 정보)');
      },
    });
    sc.extra.states.rejected = rejected;
    sc.check('심사 결과(기각): 기호(✕)+글자("기각 — 제의용 도구, 재검토 대기")+다음 행동', rejected && /기각/.test(rejected.verdict) && rejected.sym.trim() && rejected.hasNext, rejected);
    const ritual = await fp.locator('.fx-exhibit').filter({ hasText: '제의용 도구' }).count();
    sc.check('기각은 전시실에 "제의용 도구, 재검토 대기" 글자로 남음', ritual >= 1, { ritual });

    await sc.step('다음 장 → 2장 빚 "열림" 글자', async () => {
      await pastAdvance(pp, pm);
      const t = await waitTextIn(pp.locator('.past-debts').first(), /열림/, 8000);
      const ft = await waitTextIn(fp.locator('.fx-debts').first(), /열림/, 8000);
      sc.extra.states.debtOpen = { past: t.replace(/\s+/g, ' ').slice(0, 120), future: ft.replace(/\s+/g, ' ').slice(0, 120) };
    }, { pages });
    await badgeAudit(pp, '과거(2장 빚 열림)');
    await badgeAudit(fp, '미래(2장 빚 열림)');
    await sc.step('빚 회수 → "회수함"/"회수됨" 글자', async () => {
      const b = await pastAction(pp, 'resolveDebt', { op: 'releaseDarkness' }, /새장의 어둠 풀어 주기/);
      await press(b, pm, 'resolveDebt');
      const t = await waitTextIn(pp.locator('.past-debts').first(), /회수함/, 8000);
      const ft = await waitTextIn(fp.locator('.fx-debts').first(), /회수됨/, 8000);
      sc.extra.states.debtResolved = { past: t.replace(/\s+/g, ' ').slice(0, 160), future: ft.replace(/\s+/g, ' ').slice(0, 160) };
    }, { pages });
    await badgeAudit(pp, '과거(2장 빚 회수)');
    await badgeAudit(fp, '미래(2장 빚 회수)');
    await sc.shot(pp, 'past-debt-resolved');

    // 상대 접속 상태: 미래 페이지를 닫으면 과거 화면이 글자로 "미래 연결 끊김" 을 보여야 한다
    await fp.close();
    const disc = await waitTextIn(pp.locator('main'), /미래 연결 끊김/, 5000).then(() => true, () => false);
    const msg = pm.received.some((f) => f.msg.t === 'presence' && f.msg.presence?.future?.connected === false);
    const shown = await pp.locator('.past-head-badges').innerText().catch(() => '');
    sc.extra.states.partnerAfterLeave = shown.replace(/\s+/g, ' ');
    sc.check('상대 접속 상태: 미래가 나가면 과거 화면에 "미래 연결 끊김" 글자', disc, { presenceMsgReceived: msg, shown: sc.extra.states.partnerAfterLeave }, 'known', 'BUG-presence-stale');
    for (const a of env.shared.badgeAudits ?? []) audits.push({ where: a.where, total: a.total, bad: a.bad.length, samples: a.samples });
  } catch (e) {
    err = e;
  } finally {
    const errs = mons.flatMap((m) => [...m.consoleErrors, ...m.pageErrors]);
    sc.check('콘솔·페이지 오류 0', errs.length === 0, errs.slice(0, 10));
    await pastCtx.close().catch(() => {});
    await futCtx.close().catch(() => {});
  }
  return sc.finish(err);
}
