/**
 * S6 색 비의존 — 상태를 색만으로 구별하지 않는지 DOM 으로 검사한다.
 *  - 모든 .badge 에 기호(.badge-sym)와 글자(.badge-text)가 둘 다 있는가 (여러 화면에서)
 *  - 연결 상태(상단 배지)·심사 결과(기각/승인)·빚 상태(열림/회수)·상대 접속 상태가 글자로도 표시되는가
 *  - tone-* 색 클래스를 가진 요소가 글자 없이 색만 갖지 않는가
 * 두 사람 방(데스크톱 Chromium 컨텍스트 2개)에서 1장(기각 → 수정 → 승인) → 2장 빚 열림 → 회수까지 진행한다.
 * 3차 추가: 부정문 해석 상태 줄(≠ 부정문, data-parse-kind), 승인·정설 미달 심사서의 '정설까지 더 필요한 근거(선택)',
 * Q-1(기각된 논문 제목이 유물 이름으로 쓰이지 않음), 상대 접속 끊김 배지(BUG-presence-stale 해결 확인).
 * 4차 추가: 부정 축약('담진 않았다' → ≠ 부정문), 읽은 칸 부족(R3-CLIENT-SPARSE-STATUS: △ 읽은 뜻이 모자람, data-parse-kind=sparse,
 * '사전에 없는 표현'과 동시 표시 없음), 대조(아무것도 못 읽은 문장 → ? 사전에 없는 표현).
 */
import { Scenario, auditBadges, consoleErrorsCheck, monitor, pastAction, pick, press, waitTextIn } from '../lib/helpers.mjs';
import { createRoom, futureCite, futureInvestigate, futureNewPaper, futureSaveAndReview, futureVerdict, futureWrite, joinRoom, mineChapter, pastAdvance } from '../lib/flows.mjs';

/** 미래 전시실 탭·증거 보드 묶음 제목(유물 이름이 보이는 곳) */
async function artifactNames(page) {
  return page.evaluate(() => {
    const tabs = [...document.querySelectorAll('[role="tab"]')].map((t) => t.textContent.trim().replace(/\s+/g, ' '));
    const groups = [...document.querySelectorAll('.fx-ev-group-title')].map((t) => t.textContent.trim().replace(/\s+/g, ' '));
    return { tabs, groups };
  });
}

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
          const sym = await fp.locator('.fx-verdict-sym').first().innerText({ timeout: 3000 }).catch(() => '');
          rejected = { verdict: v, sym, hasNext: /다음 행동/.test(t), hasMissing: /부족한 근거|사유/.test(t) };
          if (!/기각/.test(v)) throw new Error(`판정 ${v}`);
          await sc.shot(fp, 'future-rejected');
          await badgeAudit(fp, '미래(기각 심사서)');
          // 수정: 문장을 비우고 아래 정상 흐름이 새 논문으로 다시 쓴다
          await futureNewPaper(fp);
          return `${sym} ${v}`;
        }, { pages });
        {
          // Q-1(3차 해결): 기각된 논문 제목('만능 열쇠')이 미래 전시실 탭·증거 보드 묶음의 유물 이름으로 쓰이지 않는다
          const names = await artifactNames(fp);
          sc.extra.states.q1 = names;
          const leak = [...names.tabs, ...names.groups].filter((t) => /만능 열쇠/.test(t));
          sc.check('[Q-1] 기각 제목 "만능 열쇠"가 유물 이름(전시실 탭·증거 묶음)으로 쓰이지 않음', leak.length === 0 && names.tabs.length > 0, names);
        }
        await sc.step('부정문: "…잡아두지 않았다" → 해석 상태 ≠ 부정문(data-parse-kind=negation), 후보 없음', async () => {
          await futureWrite(fp, '광부들은 이 새장에 어둠을 잡아두지 않았다');
          const line = fp.locator('[data-parse-kind="negation"]').first();
          await line.waitFor({ state: 'visible', timeout: 5000 });
          const t = (await line.innerText()).replace(/\s+/g, ' ');
          const cands = await fp.locator('.fx-parse-count').count();
          sc.extra.states.negation = { line: t, candidateLines: cands };
          sc.check('부정문 상태 줄: 기호 ≠ + 글자 "부정문" (색 아님), 후보 줄 없음', /≠/.test(t) && /부정문/.test(t) && cands === 0, sc.extra.states.negation);
          await sc.shot(fp, 'future-negation');
          return t.slice(0, 80);
        }, { pages });
        // 4차: 해석 상태 줄 세 종류 — 부정 축약(-진 않았다), 읽은 칸 부족(R3-CLIENT-SPARSE-STATUS), 사전에 없는 표현(대조)
        // 기대한 종류가 5초 안에 안 나오면 멈추지 않고 그때 보이는 상태를 읽어 점검에서 실패로 남긴다(예전 빌드 비교용)
        const statusOf = async (sentence, want) => {
          await futureWrite(fp, sentence);
          await fp.locator(`[data-parse-kind="${want}"]`).first().waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
          return fp.evaluate(() => {
            const note = document.querySelector('[data-parse-kind]');
            const box = document.querySelector('#fx-composer') ?? document.querySelector('.fx-composer');
            return {
              kind: note?.getAttribute('data-parse-kind') ?? null,
              kinds: [...document.querySelectorAll('[data-parse-kind]')].map((e) => e.getAttribute('data-parse-kind')),
              line: (note?.textContent ?? '').trim().replace(/\s+/g, ' '),
              sym: note?.querySelector('b')?.textContent?.trim() ?? '',
              composer: (box?.innerText ?? '').replace(/\s+/g, ' '),
              candidateLines: document.querySelectorAll('.fx-parse-count').length,
              notes: [...document.querySelectorAll('.fx-parse-notes li')].map((li) => li.textContent.trim().replace(/\s+/g, ' ')),
              preserve: (document.querySelector('[data-testid="future-preserve"]')?.textContent ?? '').trim().replace(/\s+/g, ' '),
            };
          });
        };
        await sc.step('부정 축약: "새장에 어둠을 담진 않았다" → ≠ 부정문(data-parse-kind=negation)', async () => {
          const st = await statusOf('새장에 어둠을 담진 않았다', 'negation');
          sc.extra.states.negationContraction = st;
          sc.check(
            '[NEG-CONTRACTION] "새장에 어둠을 담진 않았다" → 상태 줄 ≠ 부정문, 후보 줄 없음',
            st.kinds.length === 1 && st.kind === 'negation' && st.sym === '≠' && /부정문/.test(st.line) && st.candidateLines === 0,
            { kinds: st.kinds, line: st.line, candidateLines: st.candidateLines },
          );
          return st.line.slice(0, 60);
        }, { pages });
        await sc.step('읽은 칸 부족: "광부들은 정오의 해를 한 조각 잘라 틈에 넣었다" → △ 읽은 뜻이 모자람(data-parse-kind=sparse)', async () => {
          const st = await statusOf('광부들은 정오의 해를 한 조각 잘라 틈에 넣었다', 'sparse');
          sc.extra.states.sparse = st;
          sc.check(
            '[R3-CLIENT-SPARSE-STATUS] 1장 sparse 문장 → data-parse-kind="sparse" · △ 읽은 뜻이 모자람 · 무엇을 읽었는지 메모, 후보 줄 없음',
            st.kinds.length === 1 && st.kind === 'sparse' && st.sym === '△' && /읽은 뜻이 모자람/.test(st.line) && st.candidateLines === 0 && st.notes.some((n) => /읽은 것은 ‘넣었다’\(작용\)뿐/.test(n)),
            { kinds: st.kinds, line: st.line, notes: st.notes, candidateLines: st.candidateLines },
          );
          sc.check(
            '[R3-CLIENT-SPARSE-STATUS] 같은 작성 칸에 "사전에 없는 표현"이 함께 보이지 않음(상태 줄·보존 안내·메모)',
            !/사전에 없는 표현|사전이 이 문장의 뜻을 모릅니다/.test(st.composer),
            { preserve: st.preserve, line: st.line },
          );
          await sc.shot(fp, 'future-sparse');
          return st.line.slice(0, 60);
        }, { pages });
        await sc.step('대조: "이 물건은 아름다웠다" → ? 사전에 없는 표현(data-parse-kind=unknown)', async () => {
          const st = await statusOf('이 물건은 아름다웠다', 'unknown');
          sc.extra.states.unknown = st;
          sc.check(
            '대조: 아무 칸도 못 읽은 문장 → ? 사전에 없는 표현, "읽은 뜻이 모자람" 없음',
            st.kinds.length === 1 && st.kind === 'unknown' && st.sym === '?' && /사전에 없는 표현/.test(st.line) && !/읽은 뜻이 모자람/.test(st.composer),
            { kinds: st.kinds, line: st.line },
          );
          return st.line.slice(0, 60);
        }, { pages });
        await sc.step('승인·정설 미달: 빗장+안쪽 바닥만 인용 → 승인 + "☆ 정설까지 더 필요한 근거(선택)"', async () => {
          await futureInvestigate(fp, fm, '안쪽 들여다보기', '안쪽 바닥');
          await futureWrite(fp, '광부들은 이 새장에 어둠을 잡아두었다', '어둠 새장 (예비)');
          const n = await futureCite(fp);
          await futureSaveAndReview(fp, fm);
          const v = await futureVerdict(fp);
          if (!/^승인/.test(v)) throw new Error(`판정 ${v} (인용 ${n})`);
          const box = fp.locator('[data-testid="future-review-optional"]');
          await box.waitFor({ state: 'visible', timeout: 5000 });
          const t = (await box.innerText()).replace(/\s+/g, ' ');
          const reviewText = (await fp.locator('.fx-review').first().innerText({ timeout: 3000 }).catch(() => '')).replace(/\s+/g, ' ');
          sc.extra.states.optionalMissing = { verdict: v, cited: n, box: t.slice(0, 200), hasRequiredHeading: /부족한 근거/.test(reviewText) };
          sc.check(
            '승인·정설 미달 심사서: 선택 항목 상자(☆ 정설까지 더 필요한 근거(선택) · ＋ 선택 · 출토 맥락 · 승인·제출 지장 없음), 필수 "부족한 근거" 머리말 없음',
            /정설까지 더 필요한 근거\(선택\)/.test(t) && /선택/.test(t) && /출토 맥락/.test(t) && /지장이 없습니다/.test(t) && !/부족한 근거/.test(reviewText),
            sc.extra.states.optionalMissing,
          );
          await sc.shot(fp, 'future-approved-optional');
          await badgeAudit(fp, '미래(승인·정설 미달 심사서)');
          await futureNewPaper(fp);
          return `${v} · 인용 ${n}`;
        }, { pages });
      },
      onReview: async () => {
        const v = await futureVerdict(fp);
        const sym = await fp.locator('.fx-verdict-sym').first().innerText({ timeout: 3000 }).catch(() => '');
        sc.extra.states.approved = { verdict: v, sym };
        sc.check('심사 결과(승인): 기호+글자', /승인/.test(v) && !!sym.trim(), { v, sym });
        const optional = await fp.locator('[data-testid="future-review-optional"]').count();
        sc.check('승인·정설(맥락 인용) 심사서: 선택 항목 상자 없음', optional === 0, { optional });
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

    // 상대 접속 상태: 미래 페이지를 닫으면 과거 화면이 글자로 "미래 연결 끊김" 을 보여야 한다(BUG-presence-stale 해결 확인)
    await fp.close();
    const disc = await waitTextIn(pp.locator('main'), /미래 연결 끊김/, 5000).then(() => true, () => false);
    const msg = pm.received.some((f) => f.msg.t === 'presence' && f.msg.presence?.future?.connected === false);
    const shown = await pp.locator('.past-head-badges').innerText({ timeout: 3000 }).catch(() => '');
    sc.extra.states.partnerAfterLeave = shown.replace(/\s+/g, ' ');
    const sym = await pp.locator('.past-head-badges .badge', { hasText: '미래 연결 끊김' }).locator('.badge-sym').first().innerText({ timeout: 3000 }).catch(() => '');
    sc.check('[BUG-presence-stale 해결] 미래가 나가면(명령 없이) 과거 화면에 기호+글자 "◌ 미래 연결 끊김"', disc && !!sym.trim(), { presenceMsgReceived: msg, shown: sc.extra.states.partnerAfterLeave, sym });
    for (const a of env.shared.badgeAudits ?? []) audits.push({ where: a.where, total: a.total, bad: a.bad.length, samples: a.samples });
  } catch (e) {
    err = e;
  } finally {
    consoleErrorsCheck(sc, mons);
    await pastCtx.close().catch(() => {});
    await futCtx.close().catch(() => {});
  }
  return sc.finish(err);
}
