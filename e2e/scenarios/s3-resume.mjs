/**
 * S3 재접속 — 과거 페이지를 닫고 같은 기기(브라우저 컨텍스트, localStorage 유지)의 새 페이지에서 '이어하기'로
 * 같은 좌석에 복귀해 최신 뷰(위치·흔적·단계)를 받는지. 닫혀 있는 동안 미래가 바꾼 상태도 보이는지.
 * 방 코드만으로는 이미 앉은 좌석을 가져올 수 없음(seat_taken)도 함께 확인한다.
 */
import { Scenario, deviceProfile, monitor, pick, waitTextIn } from '../lib/helpers.mjs';
import { createRoom, futureInvestigate, joinRoom, lobbyButton, pastPlace, pastScreen, pastTrace, pastWalk } from '../lib/flows.mjs';

export async function run(env) {
  const sc = new Scenario('S3', '재접속 — 이어하기로 같은 좌석 복귀, 최신 뷰', env);
  const { name: _a, engineNote: _b, ...pastDev } = deviceProfile(env.devices, 'Pixel 7');
  const { name: _c, engineNote: _d, ...futDev } = deviceProfile(env.devices, 'iPad (gen 7)');
  const pastCtx = await env.browser.newContext({ ...pastDev, locale: 'ko-KR' });
  const futCtx = await env.browser.newContext({ ...futDev, locale: 'ko-KR' });
  const thiefCtx = await env.browser.newContext({ ...pastDev, locale: 'ko-KR' });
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
      sc.check(`로비 '이어하기' 버튼이 첫 화면 안에 보임 (문서 위치 ${pos.top}px, 화면 높이 ${pos.vh}px)`, pos.top < pos.vh, pos, 'warn');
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
    const errs = mons.flatMap((m) => [...m.consoleErrors.map((x) => `${m.label}: ${x}`), ...m.pageErrors.map((x) => `${m.label}: ${x}`)]);
    sc.check('콘솔·페이지 오류 0', errs.length === 0, errs.slice(0, 10));
    for (const c of [pastCtx, futCtx, thiefCtx]) await c.close().catch(() => {});
  }
  return sc.finish(err);
}
