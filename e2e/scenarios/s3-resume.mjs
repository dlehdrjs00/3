/**
 * S3 재접속 — 과거 페이지를 닫고 같은 기기(브라우저 컨텍스트, localStorage 유지)의 새 페이지에서 '이어하기'로
 * 같은 좌석에 복귀해 최신 뷰(위치·흔적·단계)를 받는지. 닫혀 있는 동안 미래가 바꾼 상태도 보이는지.
 * 방 코드만으로는 이미 앉은 좌석을 가져올 수 없음(seat_taken)도 함께 확인한다.
 * 로비 오류: 짧은 코드(형식 오류) · 없는 방 코드 → 한국어 문구, 화면 안에 보임(3차 추가).
 */
import { Scenario, consoleErrorsCheck, deviceProfile, monitor, pick, waitTextIn } from '../lib/helpers.mjs';
import { createRoom, futureInvestigate, joinRoom, lobbyButton, lobbyJoinAttempt, pastPlace, pastScreen, pastTrace, pastWalk } from '../lib/flows.mjs';

/** 영문 오류 코드(room_not_found 등)가 그대로 새지 않고 한글 문장인가 */
const koreanSentence = (t) => !!t && /[가-힣]{2,}/.test(t) && !/[a-z]+_[a-z_]+/.test(t);

export async function run(env) {
  const sc = new Scenario('S3', '재접속 — 이어하기로 같은 좌석 복귀, 최신 뷰', env);
  const { name: _a, engineNote: _b, ...pastDev } = deviceProfile(env.devices, 'Pixel 7');
  const { name: _c, engineNote: _d, ...futDev } = deviceProfile(env.devices, 'iPad (gen 7)');
  const pastCtx = await env.browser.newContext({ ...pastDev, locale: 'ko-KR' });
  const futCtx = await env.browser.newContext({ ...futDev, locale: 'ko-KR' });
  const thiefCtx = await env.browser.newContext({ ...pastDev, locale: 'ko-KR' });
  const lobbyCtx = await env.browser.newContext({ ...pastDev, locale: 'ko-KR' });
  let pp = await pastCtx.newPage();
  const fp = await futCtx.newPage();
  let pm = monitor(pp, 'past');
  const fm = monitor(fp, 'future');
  const mons = [pm, fm];
  let err = null;
  try {
    await pp.goto(env.baseUrl, { waitUntil: 'domcontentloaded' });
    await fp.goto(env.baseUrl, { waitUntil: 'domcontentloaded' });
    let pages = [['past', pp], ['future', fp]];

    // ── 로비 오류 문구(Pixel 7 세로) ─────────────────────────
    const lp = await lobbyCtx.newPage();
    const lm = monitor(lp, 'lobby-errors');
    mons.push(lm);
    await lp.goto(env.baseUrl, { waitUntil: 'domcontentloaded' });
    sc.extra = { ...(sc.extra ?? {}), lobbyErrors: {} };
    await sc.step('로비: 짧은 방 코드(AB) → 입력 칸 아래 한국어 형식 오류, 서버에 보내지 않음', async () => {
      const r = await lobbyJoinAttempt(lp, lm, 'AB', 'past');
      sc.extra.lobbyErrors.short = r;
      if (!r.field) throw new Error(`형식 오류 글자가 없다: ${JSON.stringify(r)}`);
      return r.field;
    }, { pages: [['lobby', lp]] });
    {
      const r = sc.extra.lobbyErrors.short;
      sc.check(`로비 형식 오류: 한국어 문장 "${r?.field ?? ''}" · join 안 보냄`, koreanSentence(r?.field) && /5자리/.test(r?.field ?? '') && r?.sentJoin === false, r);
      const inv = await lp.locator('#lobby-code').getAttribute('aria-invalid');
      sc.check('로비 형식 오류: 입력 칸 aria-invalid="true" + 오류 문단(role=alert) 연결', inv === 'true' && (await lp.locator('#lobby-code-err[role="alert"]').count()) === 1, { inv });
    }
    await sc.shot(lp, 'lobby-error-short');
    await sc.step('로비: 없는 방 코드(ZZZZZ) → 한국어 오류 안내(lobby-error)', async () => {
      const r = await lobbyJoinAttempt(lp, lm, 'ZZZZZ', 'future');
      sc.extra.lobbyErrors.notFound = r;
      if (!r.lobby) throw new Error(`오류 안내가 없다: ${JSON.stringify(r)}`);
      return r.lobby;
    }, { pages: [['lobby', lp]] });
    {
      const r = sc.extra.lobbyErrors.notFound;
      const errFrame = lm.received.find((f) => f.msg.t === 'error');
      // 오류 안내가 화면 밖이면 로비가 부드러운 스크롤(scrollIntoView smooth)로 끌어온다 — 위치가 멈출 때까지 기다린다
      const readBox = () =>
        lp.locator('[data-testid="lobby-error"]').evaluate((el) => {
          const b = el.getBoundingClientRect();
          return { top: Math.round(b.top), bottom: Math.round(b.bottom), vh: window.innerHeight, role: el.getAttribute('role'), scrollY: Math.round(window.scrollY) };
        }, undefined, { timeout: 3000 }).catch(() => null);
      let box = await readBox();
      for (let i = 0, still = 0; i < 30 && still < 3; i++) {
        await lp.waitForTimeout(100);
        const nb = await readBox();
        still = nb && box && nb.top === box.top ? still + 1 : 0;
        box = nb;
      }
      sc.extra.lobbyErrors.notFoundBox = box;
      sc.extra.lobbyErrors.serverCode = errFrame?.msg.code ?? null;
      sc.check(`로비 없는 방: 한국어 문장 "${r?.lobby ?? ''}" (서버 코드 ${errFrame?.msg.code ?? '없음'})`, koreanSentence(r?.lobby) && /방 코드가 없/.test(r?.lobby ?? '') && errFrame?.msg.code === 'room_not_found', { r, code: errFrame?.msg.code });
      sc.check('로비 없는 방: 오류 안내가 role=alert 이고 첫 화면 안에 보임', !!box && box.role === 'alert' && box.top >= 0 && box.bottom <= box.vh, box);
      const still = await lp.locator('[data-testid="lobby"]').count();
      sc.check('로비 없는 방: 로비에 머무르고 좌석 표(이어하기)를 만들지 않음', still === 1 && (await lp.locator('[data-testid="lobby-tickets"]').count()) === 0, { still });
    }
    await sc.shot(lp, 'lobby-error-notfound');
    await lp.close();

    let code;
    await sc.step('방 만들기(과거) · 코드 입장(미래)', async () => {
      code = await createRoom(pp, 'past');
      await joinRoom(fp, code, 'future');
      return code;
    }, { pages });
    await sc.step('과거: 흔적 → 갈림길 이동 → 받침대', async () => {
      await pastTrace(pp, pm, 'rubWickInner', /안쪽에 문지르기/);
      await pastWalk(pp, pm, ['tunnel', 'crossroads']);
      await pastPlace(pp, pm);
    }, { pages });
    const versionBefore = [...pm.received].reverse().find((f) => f.msg.t === 'receipt')?.msg.version;

    await sc.step('과거 페이지 닫기 → 그동안 미래가 빗장 조사', async () => {
      await pp.close();
      await futureInvestigate(fp, fm, '앞면', '빗장');
    }, { pages: [['future', fp]] });

    await sc.step('방 코드만으로 과거 좌석을 가져올 수 없다(다른 기기)', async () => {
      const tp = await thiefCtx.newPage();
      const tm = monitor(tp, 'other-device');
      mons.push(tm);
      await tp.goto(env.baseUrl, { waitUntil: 'domcontentloaded' });
      const radio = tp.locator('[data-testid="lobby-role-past"]');
      await tp.locator('label', { has: radio }).click();
      await (await lobbyButton(tp, 'code')).fill(code);
      await (await lobbyButton(tp, 'join')).click();
      const t = await waitTextIn(tp.locator('main'), /이미 다른 사람이 앉아|좌석을 가져올 수 없습니다/, 8000);
      await sc.shot(tp, 'seat-taken');
      await tp.close();
      return t.match(/[^\n]*이미 다른 사람이 앉아[^\n]*/)?.[0] ?? 'seat_taken';
    }, { pages: [['future', fp]] });

    await sc.step('같은 기기 새 페이지 → 로비 "이어하기" → 과거 화면', async () => {
      pp = await pastCtx.newPage();
      pm = monitor(pp, 'past(resumed)');
      mons.push(pm);
      pages = [['past', pp], ['future', fp]];
      await pp.goto(env.baseUrl, { waitUntil: 'domcontentloaded' });
      const list = await pick('lobby-tickets', [
        { how: 'testid', loc: pp.locator('[data-testid="lobby-tickets"]') },
        { how: 'role', loc: pp.getByRole('region', { name: '이어하기' }) },
      ]);
      const t = await list.innerText();
      if (!t.includes(code)) throw new Error(`이어하기 목록에 방 ${code} 없음: ${t}`);
      await sc.shot(pp, 'lobby-resume-list');
      const btn = await lobbyButton(pp, 'resume');
      // 휴대폰 세로에서 '이어하기' 버튼이 첫 화면에서 얼마나 아래에 있는가(관찰)
      const pos = await btn.evaluate((el) => ({ top: Math.round(el.getBoundingClientRect().top + window.scrollY), vh: window.innerHeight }));
      sc.extra = { ...(sc.extra ?? {}), resumeButton: { ...pos, screens: +(pos.top / pos.vh).toFixed(2) } };
      sc.check(`[E2E-6] 로비 '이어하기' 버튼이 첫 화면 안에 보임 (문서 위치 ${pos.top}px, 화면 높이 ${pos.vh}px)`, pos.top + 44 <= pos.vh, pos);
      await btn.click();
      await pastScreen(pp);
    }, { pages });

    const joined = pm.received.find((f) => f.msg.t === 'joined');
    const sent = pm.sent.find((f) => f.msg.t === 'resume' || f.msg.t === 'join');
    sc.check('복귀는 resume(재접속 키)로 보냈다', sent?.msg.t === 'resume', { sent: sent?.msg.t });
    sc.check('같은 좌석(past)', joined?.msg.result.seatId === 'past', { seat: joined?.msg.result.seatId });
    const v = joined?.msg.result.view;
    sc.check('최신 버전(닫힌 동안 미래 조사 반영)', v && typeof versionBefore === 'number' && joined.msg.result.version > versionBefore, { before: versionBefore, after: joined?.msg.result.version });
    sc.check('최신 위치: 어두운 갈림길', v?.map?.position === 'crossroads', { position: v?.map?.position });
    sc.check('흔적 1개 유지', v?.hand?.find((h) => h.id === 'cage')?.traces?.length === 1, { traces: v?.hand?.find((h) => h.id === 'cage')?.traces?.length });
    sc.check('단계: 발굴 이후(미래 조사 중)', ['excavate', 'review'].includes(v?.common?.chapter?.phase), { phase: v?.common?.chapter?.phase });
    await sc.step('화면 글자로도 최신 상태 표시(지금 선 칸 · 어두운 갈림길)', async () => {
      await waitTextIn(pp.locator('main'), /지금 선 칸 · 어두운 갈림길/, 8000);
    }, { pages });
    await sc.shot(pp, 'past-resumed');
    await sc.step('복귀 뒤에도 명령이 통한다(좁은 통로로 이동)', async () => {
      await pastWalk(pp, pm, ['tunnel']);
    }, { pages });
  } catch (e) {
    err = e;
  } finally {
    consoleErrorsCheck(sc, mons);
    for (const c of [pastCtx, futCtx, thiefCtx, lobbyCtx]) await c.close().catch(() => {});
  }
  return sc.finish(err);
}
