/**
 * S1 두 사람 실플레이 — 브라우저 컨텍스트 2개(과거 = Pixel 7 에뮬, 미래 = iPad (gen 7) 에뮬, 둘 다 Chromium).
 *  A) 어둠 경로: 로비 방 만들기/코드 입장 → 1장 갱도 UI 조작만으로 관문 → (확정 직후 재접속) → 다음 장 → 2장 빚(어둠 풀기)
 *  B) 빛새 경로(별도 방): 1장 관문 → 다음 장 → 2장 빚(탄 자국 벽돌이 가리키는 면을 미래가 조사)
 * 정보 분리: 각 좌석이 받은 WebSocket 프레임의 뷰에 상대 비공개 키가 없는지 검사한다.
 */
import {
  Scenario,
  auditBadges,
  auditOverflow,
  auditTouchTargets,
  deviceProfile,
  findKeys,
  monitor,
  pastAction,
  pick,
  press,
  receivedViews,
  waitTextIn,
} from '../lib/helpers.mjs';
import { createRoom, futureAdvance, futureInvestigate, futureScreen, futureTab, joinRoom, lobbyButton, mineChapter, pastAdvance, pastScreen } from '../lib/flows.mjs';

/** 미래 좌석에 절대 없어야 할 키(과거 위치·지도·비밀·드러난 정보·자원·손) */
const FUTURE_FORBIDDEN = ['secrets', 'revealed', 'map', 'resources', 'hand', 'position', 'vessel', 'world'];
/** 과거 좌석에 절대 없어야 할 키(논문 원문·인용·심사서·조사 목록·전시) */
const PAST_FORBIDDEN = ['papers', 'evidence', 'citedEvidenceIds', 'rawText', 'museum', 'exhibits', 'usedEvidence', 'knowledge', 'secrets'];

export function separationCheck(sc, pm, fm, label) {
  const fviews = receivedViews(fm).filter((v) => v && v.role === 'future');
  const pviews = receivedViews(pm).filter((v) => v && v.role === 'past');
  const fBad = [...new Set(fviews.flatMap((v) => findKeys(v, FUTURE_FORBIDDEN)))];
  const pBad = [...new Set(pviews.flatMap((v) => findKeys(v, PAST_FORBIDDEN)))];
  const wrongRoleF = receivedViews(fm).filter((v) => v && v.role && v.role !== 'future').length;
  const wrongRoleP = receivedViews(pm).filter((v) => v && v.role && v.role !== 'past').length;
  sc.check(`${label}: 미래 좌석 프레임에 과거 비공개 키 없음 (뷰 ${fviews.length}개)`, fBad.length === 0 && wrongRoleF === 0, { fBad: fBad.slice(0, 10), wrongRoleF });
  sc.check(`${label}: 과거 좌석 프레임에 미래 비공개 키 없음 (뷰 ${pviews.length}개)`, pBad.length === 0 && wrongRoleP === 0, { pBad: pBad.slice(0, 10), wrongRoleP });
  return { futureViews: fviews.length, pastViews: pviews.length };
}

async function openPair(env, mons) {
  const pastDev = deviceProfile(env.devices, 'Pixel 7');
  const futDev = deviceProfile(env.devices, 'iPad (gen 7)');
  const { name: _a, engineNote: _b, ...pastOpts } = pastDev;
  const { name: _c, engineNote: _d, ...futOpts } = futDev;
  const pastCtx = await env.browser.newContext({ ...pastOpts, locale: 'ko-KR' });
  const futCtx = await env.browser.newContext({ ...futOpts, locale: 'ko-KR' });
  const pp = await pastCtx.newPage();
  const fp = await futCtx.newPage();
  const pm = monitor(pp, 'past');
  const fm = monitor(fp, 'future');
  mons.push(pm, fm);
  await pp.goto(env.baseUrl, { waitUntil: 'domcontentloaded' });
  await fp.goto(env.baseUrl, { waitUntil: 'domcontentloaded' });
  return { pastCtx, futCtx, pp, fp, pm, fm };
}

function errorsCheck(sc, mons) {
  const errs = mons.flatMap((m) => [...m.consoleErrors.map((e) => `${m.label} console: ${e}`), ...m.pageErrors.map((e) => `${m.label} page: ${e}`)]);
  sc.check('콘솔·페이지 오류 0', errs.length === 0, errs.slice(0, 10));
}

export async function run(env) {
  const sc = new Scenario('S1', '두 사람 실플레이 (과거=Pixel 7, 미래=iPad gen 7 에뮬)', env);
  const mons = [];
  let err = null;
  const ctxs = [];
  sc.extra = { routes: {} };
  try {
    // ── A) 어둠 경로 ───────────────────────────────────────
    let { pastCtx, futCtx, pp, fp, pm, fm } = await openPair(env, mons);
    ctxs.push(pastCtx, futCtx);
    let pages = [['past', pp], ['future', fp]];
    let code;
    await sc.step('A 로비: 과거가 방 만들기', async () => {
      code = await createRoom(pp, 'past');
      return `방 코드 ${code}`;
    }, { pages });
    await sc.step('A 로비: 미래가 방 코드로 입장', async () => {
      await joinRoom(fp, code, 'future');
    }, { pages });
    {
      // 서버는 입장 때 다른 좌석에 {t:'presence'} 만 보낸다. 과거 화면 배지는 view.common.presence 를 읽어 다음 뷰까지 낡는다.
      const gotPresence = await waitTextIn(pp.locator('main'), /미래 접속 중/, 4000).then(() => true, () => false);
      const presenceMsg = pm.received.some((f) => f.msg.t === 'presence' && f.msg.presence?.future?.connected);
      sc.check('A 상대 접속 표시: 미래 입장 직후 과거 화면 "미래 접속 중"', gotPresence, { presenceMsgReceived: presenceMsg, shown: gotPresence ? '미래 접속 중' : '미래 좌석 비어 있음(낡은 표시)' }, 'known', 'BUG-presence-stale');
    }
    await sc.shot(pp, 'A-past-start');
    await sc.shot(fp, 'A-future-start');

    const { mark } = await mineChapter(sc, { pp, pm, fp, fm, route: 'A' });
    sc.extra.routes.A = { mark };
    await sc.step('A 미래 화면에도 관문 고착 표시', async () => {
      await waitTextIn(fp.locator('main'), /관문이 열렸다/, 8000);
    }, { pages });
    await sc.shot(pp, 'A-past-gate', { fullPage: false });
    await sc.shot(fp, 'A-future-gate');
    const exhibitsBefore = await fp.locator('.fx-exhibit').count();

    // 확정 직후 재접속(C4): 과거 페이지를 닫고 같은 기기(컨텍스트)에서 '이어하기'
    await sc.step('A 확정 직후 재접속: 과거 페이지 닫기 → 새 페이지 → 이어하기', async () => {
      await pp.close();
      pp = await pastCtx.newPage();
      pm = monitor(pp, 'past(resumed)');
      mons.push(pm);
      pages = [['past', pp], ['future', fp]];
      await pp.goto(env.baseUrl, { waitUntil: 'domcontentloaded' });
      const r = await lobbyButton(pp, 'resume');
      await r.click();
      await pastScreen(pp);
      await pick('past-gate(resumed)', [
        { how: 'testid', loc: pp.locator('[data-testid="past-gate"]') },
        { how: 'role', loc: pp.getByRole('heading', { name: /관문이 열렸다/ }) },
      ]);
    }, { pages });
    const joined = pm.received.find((f) => f.msg.t === 'joined');
    sc.check('A 재접속: 같은 좌석(past)의 최신 뷰(관문 단계) 수신', joined && joined.msg.result.seatId === 'past' && joined.msg.result.view.common.chapter.phase === 'gate', joined ? { seat: joined.msg.result.seatId, phase: joined.msg.result.view.common.chapter.phase } : 'joined 없음');
    const layersAfter = joined?.msg.result.view.layers?.length;
    sc.check('A 재접속: 지층 기록 1개(중복 없음)', layersAfter === 1, { layersAfter });
    const exhibitsAfter = await fp.locator('.fx-exhibit').count();
    sc.check('A 재접속: 미래 전시품 수 변화 없음', exhibitsAfter === exhibitsBefore, { exhibitsBefore, exhibitsAfter });
    await sc.shot(pp, 'A-past-resumed-gate');

    await sc.step('A 다음 장: 과거가 "다음 장으로" → 두 화면 모두 2장 · 종루', async () => {
      await pastAdvance(pp, pm);
      await waitTextIn(pp.locator('main'), /2장 · 종루/, 8000);
      await waitTextIn(fp.locator('main'), /2장 · 종루/, 8000);
    }, { pages });

    await sc.step('A 2장 빚: 과거 화면에 열린 빚(어둠 풀기) 표시', async () => {
      const t = await waitTextIn(pp.locator('main'), /열림 — 관문 전에 회수/, 8000);
      return /새장의 어둠/.test(t) ? '빚 문구 확인' : '빚 표시';
    }, { pages });
    await sc.shot(pp, 'A-past-ch2-debt-open');
    let resolution = '';
    await sc.step('A 2장 빚: 종루 마당(햇빛)에서 새장의 어둠 풀어 주기', async () => {
      const b = await pastAction(pp, 'resolveDebt', { op: 'releaseDarkness' }, /새장의 어둠 풀어 주기/);
      await press(b, pm, 'resolveDebt');
      const panel = await pick('debts', [
        { how: 'css', loc: pp.locator('.past-debts') },
        { how: 'role', loc: pp.getByRole('region', { name: '지난 지층의 빚' }) },
      ]);
      resolution = await waitTextIn(panel, /회수함/, 8000);
    }, { pages });
    sc.check('A 2장 빚 회수: 글자 "회수함" + 결과 문장', /회수함/.test(resolution), resolution.replace(/\s+/g, ' ').slice(0, 200));
    sc.extra.routes.A.debtResolution = resolution.replace(/\s+/g, ' ').slice(0, 300);
    await sc.step('A 2장 빚: 미래 화면에도 "회수됨"', async () => {
      const t = await waitTextIn(fp.locator('main'), /회수됨/, 8000);
      return t.includes('정오') ? '정오 문구 보임' : '회수됨';
    }, { pages });
    // 두 사람 화면(연습 막대 없는 상단)도 넘침·터치 목표 점검 — 과거 Pixel 7 세로, 미래 iPad 세로
    for (const [label, page] of [['과거 Pixel 7 2장', pp], ['미래 iPad 2장', fp]]) {
      const ov = await auditOverflow(page);
      const tt = await auditTouchTargets(page);
      sc.check(`A ${label}: 가로 넘침 없음`, !ov.docOverflow && ov.offenderCount === 0, ov.offenders);
      sc.check(`A ${label}: 터치 목표 ≥44×44 (${tt.total}개)`, tt.smallCount === 0, tt.small);
    }
    await sc.shot(pp, 'A-past-ch2-debt-resolved', { fullPage: true });
    await sc.shot(fp, 'A-future-ch2');
    env.shared.badgeAudits = env.shared.badgeAudits ?? [];
    env.shared.badgeAudits.push({ where: 'S1 A 2장 과거(빚 회수 후)', ...(await auditBadges(pp)) });
    env.shared.badgeAudits.push({ where: 'S1 A 2장 미래(빚 회수 후)', ...(await auditBadges(fp)) });
    env.shared.debtText = {
      past: (await pp.locator('.past-debts').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300),
      future: (await fp.locator('.fx-debts').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300),
    };
    separationCheck(sc, pm, fm, 'A');
    // 재접속 전 과거 페이지의 프레임도 검사
    const pmOld = mons.find((m) => m.label === 'past');
    if (pmOld) separationCheck(sc, pmOld, fm, 'A(재접속 전)');

    // ── B) 빛새 경로 (별도 방) ─────────────────────────────
    ({ pastCtx, futCtx, pp, fp, pm, fm } = await openPair(env, mons));
    ctxs.push(pastCtx, futCtx);
    pages = [['past', pp], ['future', fp]];
    await sc.step('B 로비: 새 방(과거 만들기·미래 입장)', async () => {
      code = await createRoom(pp, 'past');
      await joinRoom(fp, code, 'future');
      return `방 코드 ${code}`;
    }, { pages });
    const rb = await mineChapter(sc, { pp, pm, fp, fm, route: 'B' });
    sc.extra.routes.B = { mark: rb.mark };
    await sc.step('B 다음 장: 미래가 "다음 장으로" → 2장 · 종루', async () => {
      await futureScreen(fp);
      await futureAdvance(fp, fm);
      await waitTextIn(fp.locator('main'), /2장 · 종루/, 8000);
      await waitTextIn(pp.locator('main'), /2장 · 종루/, 8000);
    }, { pages });
    let face = '';
    await sc.step('B 2장 빚: 미래가 탄 자국 벽돌 윗면 조사 → 가리키는 면 읽기', async () => {
      await futureTab(fp, /그을린 벽돌|탄 자국/);
      await futureInvestigate(fp, fm, '윗면', '윗면');
      const t = await waitTextIn(fp.locator('.fx-viewer, [aria-label="⌕ 유물 뷰어"]').first(), /(동쪽|북쪽|서쪽) 면을 가리킨다/, 8000);
      face = /(동쪽|북쪽|서쪽) 면을 가리킨다/.exec(t)[1];
      return `가리키는 면: ${face}`;
    }, { pages });
    await sc.step('B 2장 빚: 가리키는 면을 실제로 조사 → 빚 회수됨', async () => {
      await futureInvestigate(fp, fm, `${face} 면`, `${face} 면`);
      const t = await waitTextIn(fp.locator('.fx-debts').first(), /회수됨/, 8000);
      sc.extra.routes.B.debtResolution = t.replace(/\s+/g, ' ').slice(0, 300);
    }, { pages });
    await sc.step('B 2장 빚: 과거 화면에도 "회수함"', async () => {
      await waitTextIn(pp.locator('main'), /회수함/, 8000);
    }, { pages });
    await sc.shot(fp, 'B-future-ch2-brick', { fullPage: true });
    await sc.shot(pp, 'B-past-ch2');
    sc.check('A/B 경로의 2장 빚 회수 결과가 다르다', sc.extra.routes.A.debtResolution !== sc.extra.routes.B.debtResolution, sc.extra.routes);
    separationCheck(sc, pm, fm, 'B');
  } catch (e) {
    err = e;
  } finally {
    errorsCheck(sc, mons);
    for (const c of ctxs) await c.close().catch(() => {});
  }
  return sc.finish(err);
}
