/**
 * S1 두 사람 실플레이 — 브라우저 컨텍스트 2개(과거 = Pixel 7 에뮬, 미래 = iPad (gen 7) 에뮬, 둘 다 실행 엔진 — 기본 Chromium, --engine webkit 이면 WebKit).
 *  A) 어둠 경로: 로비 방 만들기/코드 입장 → 1장 갱도 UI 조작만으로 관문 → (확정 직후 재접속) → 다음 장 → 2장 빚(어둠 풀기)
 *  B) 빛새 경로(별도 방): 1장 관문 → 다음 장 → 2장 빚(탄 자국 벽돌이 가리키는 면을 미래가 조사)
 * 정보 분리: 각 좌석이 받은 WebSocket 프레임의 뷰에 상대 비공개 키가 없는지 검사한다.
 * 7차(엔진 검증 핵심 흐름 F1~F3 — WebKit 에서도 같은 점검이 돈다):
 *  [F1-CTX] 두 컨텍스트(기기)가 분리: 각 기기의 좌석 표(localStorage)에 자기 좌석만.
 *  [F3-RESET-FOCUS] A 시험 중 되감기 확인 대화: 키보드로 열기 → '취소'·Esc 뒤 초점이 되감기 버튼으로 복귀, 명령 0 →
 *    '↺ 되감기' 확인 → resetTrial committed·드러난 정보 비움·초점 유지 → 같은 기능으로 다시 표식(같은 값).
 *    이 점검은 '브라우저 + 앱' 결과다 — Chromium 은 <dialog> 가 닫힐 때 직전 초점으로 스스로 되돌린다(앱 코드가 없어도 통과).
 *  [F3-RESET-FOCUS-APP](7차, R7-F3-FOCUS-NATIVE-MASK) 같은 '취소'·Esc 를 close 직후 초점을 빼(blur) 브라우저 기본 복귀를 지운 채 다시 —
 *    초점이 되감기 버튼으로 돌아오면 앱(ConfirmDialog returnFocus)이 되돌린 것. 엔진 기본 복귀 대상은 notes 에 적는다.
 *  [F2-TILES] B 기준 문장 입력(후보 확인) 뒤 '타일로 직접 조립'으로 네 칸 타일을 눌러 뜻 확정 → 저장·심사 승인 → 제출 → 과거 기능 사용.
 */
import {
  Scenario,
  activeKey,
  auditBadges,
  auditOverflow,
  auditTouchTargets,
  consoleErrorsCheck,
  deviceProfile,
  findKeys,
  firstActionInfo,
  monitor,
  pastAction,
  pick,
  press,
  receivedViews,
  scrollTop,
  sentCommands,
  tickAudit,
  waitReceipt,
  waitTextIn,
} from '../lib/helpers.mjs';
import {
  createRoom,
  futureAdvance,
  futureInvestigate,
  futurePickTiles,
  futureScreen,
  futureTab,
  joinRoom,
  lobbyButton,
  mineChapter,
  pastAdvance,
  pastRevealedValue,
  pastScreen,
  pastUse,
} from '../lib/flows.mjs';

/** 로비 좌석 표 저장 키(apps/client/src/state/session.ts STORAGE_KEY — S7 TICKETS_KEY 와 같음) */
const TICKETS_KEY = 'cage-scholars:tickets:v1';

/** [F2-TILES] B 경로(불의 혼 나르기)의 뜻을 타일 글자로 — 공개 규칙표 라벨(packages/game-cage/src/content/labels.ts) */
const TILES_B = { artifact: '새장', action: '나르다·데리고 다니다', target: '불의 혼', trigger: '불이 죽으면' };
const MEANING_B = { artifact: 'cage', action: 'carry', target: 'fire_spirit', trigger: 'on_fire_dies' };

/** 기기(컨텍스트)의 좌석 표 — 방 코드별 좌석 */
async function seatTickets(page) {
  return page.evaluate((k) => {
    try {
      const arr = JSON.parse(localStorage.getItem(k) ?? '[]');
      return Array.isArray(arr) ? arr.map((t) => ({ roomCode: t.roomCode, seatId: t.seatId, hasKey: typeof t.reconnectKey === 'string' && t.reconnectKey.length > 0 })) : [];
    } catch (e) {
      return [{ error: String(e) }];
    }
  }, TICKETS_KEY);
}

/** 되감기 확인 대화 상태와 초점 */
async function dialogFocus(page) {
  return page.evaluate(() => {
    const d = document.querySelector('dialog[open]');
    const a = document.activeElement;
    return {
      open: !!d,
      focusInside: !!d && d.contains(a),
      focusTestid: a && a !== document.body ? a.getAttribute('data-testid') : null,
      focusTag: a ? a.tagName.toLowerCase() : null,
    };
  });
}

/**
 * [F3-RESET-FOCUS-APP](7차, R7-F3-FOCUS-NATIVE-MASK) <dialog> 닫힘 탐침 — HTMLDialogElement.prototype.close 를 감싼다(원래 close 는 그대로 부른다).
 *  native 'keep': 브라우저가 close 안에서 스스로 초점을 어디로 되돌렸는지만 적는다(동작 그대로).
 *  native 'off' : 그 직후 초점을 뺀다(blur) — 기본 복귀가 없는 엔진을 흉내 내, 그 뒤의 초점은 앱(ConfirmDialog returnFocus) 코드만으로 정해진다.
 * Chromium 은 <dialog> 가 닫힐 때 직전 초점 요소로 스스로 되돌리므로 'keep' 결과만으로는 앱 코드 회귀를 잡지 못한다(review7 돌연변이 실험).
 * 앱이 부른 HTMLElement.prototype.focus 도 함께 적는다(근거용 — 판정은 결과 초점으로 한다).
 */
async function dialogCloseProbe(page, native) {
  await page.evaluate((native) => {
    const D = HTMLDialogElement.prototype;
    const H = HTMLElement.prototype;
    if (!D.__e2eOrigClose) D.__e2eOrigClose = D.close;
    if (!H.__e2eOrigFocus) H.__e2eOrigFocus = H.focus;
    const origClose = D.__e2eOrigClose;
    const origFocus = H.__e2eOrigFocus;
    const key = (el) => (!el || el === document.body || el === document.documentElement ? 'body' : el.getAttribute('data-testid') ?? el.tagName.toLowerCase());
    window.__e2eDialogClose = [];
    window.__e2eFocusCalls = [];
    D.close = function (...args) {
      const r = origClose.apply(this, args);
      const a = document.activeElement;
      const rec = { nativeTo: key(a), blurred: false };
      if (native === 'off' && a && a !== document.body && a !== document.documentElement) {
        a.blur();
        rec.blurred = true;
        rec.afterBlur = key(document.activeElement);
      }
      window.__e2eDialogClose.push(rec);
      return r;
    };
    H.focus = function (...args) {
      window.__e2eFocusCalls.push(key(this));
      return origFocus.apply(this, args);
    };
  }, native);
}

/** 탐침을 걷고 기록을 돌려준다 */
async function dialogCloseProbeRestore(page) {
  return page.evaluate(() => {
    const D = HTMLDialogElement.prototype;
    const H = HTMLElement.prototype;
    if (D.__e2eOrigClose) D.close = D.__e2eOrigClose;
    if (H.__e2eOrigFocus) H.focus = H.__e2eOrigFocus;
    return { closes: window.__e2eDialogClose ?? [], focusCalls: window.__e2eFocusCalls ?? [] };
  });
}

/**
 * [F3-RESET-FOCUS] 시험 되감기 — 키보드로 확인 대화를 열고(되감기 버튼에 초점 + Enter) 닫는 방법별로 초점 복귀를 잰다.
 * close: 'cancel'(취소 단추) | 'escape'(Esc) | 'confirm'(↺ 되감기 확인 → resetTrial 커밋)
 * native: 'keep'(브라우저 동작 그대로 — 기본 복귀 대상만 적음) | 'off'(close 직후 blur — 앱 복귀만 잰다)
 */
async function resetDialogRound(sc, pp, pm, close, pages, native = 'keep') {
  const reset = pp.locator('[data-testid="past-action-resetTrial"]').first();
  await reset.waitFor({ state: 'visible', timeout: 8000 });
  await reset.scrollIntoViewIfNeeded();
  const resetsBefore = sentCommands(pm, 'resetTrial').length;
  const since = pm.received.length;
  await dialogCloseProbe(pp, native);
  let probe = null;
  try {
    await reset.focus();
    await pp.keyboard.press('Enter');
    await pp.locator('dialog[open]').first().waitFor({ state: 'visible', timeout: 4000 });
    const opened = await dialogFocus(pp);
    // 연 뒤부터의 focus 호출만 센다(여는 쪽 호출·Playwright 의 focus 는 빼고)
    await pp.evaluate(() => {
      window.__e2eFocusCalls = [];
    });
    if (close === 'cancel') await pp.locator('[data-testid="confirm-cancel"]').first().click();
    else if (close === 'escape') await pp.keyboard.press('Escape');
    else await pp.locator('[data-testid="confirm-ok"]').first().click();
    let receipt = null;
    if (close === 'confirm') receipt = await waitReceipt(pm, since, 'resetTrial');
    await pp.waitForTimeout(250);
    const closed = await dialogFocus(pp);
    const focus = await activeKey(pp);
    const resetsAfter = sentCommands(pm, 'resetTrial').length;
    probe = await dialogCloseProbeRestore(pp);
    return { native, opened, closed, focus, resetsBefore, resetsAfter, receipt, since, probe };
  } finally {
    if (!probe) await dialogCloseProbeRestore(pp).catch(() => {});
  }
}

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
  consoleErrorsCheck(sc, mons);
}

/**
 * RR-13 입장·생성 멱등: 보낸 create/join 의 claimNonce(소문자 hex 64자) 가 어떤 받은 프레임에도 실리지 않는다.
 * (서버는 해시만 저장한다 — 원문이 되돌아오면 다른 좌석·로그로 새는 길이 된다)
 */
export function claimNonceCheck(sc, mons, label) {
  const sent = mons.flatMap((m) => m.sent.filter((f) => f.msg.t === 'create' || f.msg.t === 'join').map((f) => ({ who: m.label, t: f.msg.t, nonce: f.msg.claimNonce })));
  const nonces = sent.map((x) => x.nonce).filter((n) => typeof n === 'string');
  const wellFormed = sent.length > 0 && sent.every((x) => typeof x.nonce === 'string' && /^[0-9a-f]{64}$/.test(x.nonce));
  const distinct = new Set(nonces).size === nonces.length;
  const leaks = [];
  for (const m of mons) for (const f of m.received) {
    const raw = JSON.stringify(f.msg);
    for (const n of nonces) if (raw.includes(n)) leaks.push(`${m.label} ← ${f.msg.t}`);
  }
  sc.check(`${label}: [RR-13] create/join 이 claimNonce(hex 64자, 서로 다름)를 보낸다 (${sent.length}건)`, wellFormed && distinct, sent.map((x) => `${x.who} ${x.t} ${String(x.nonce).slice(0, 8)}…`));
  sc.check(`${label}: [RR-13] 받은 프레임 어디에도 claimNonce 원문이 없다`, leaks.length === 0, leaks.slice(0, 5));
}

/** SA-R51 인물: 과거 지도 글자에는 ☺+'사람은 기능의 대상이 아니다', 미래 좌석 프레임에는 인물 정보가 없다 */
async function personCheck(sc, pp, fm, label, nodeRe) {
  const here = (await pp.locator('[data-testid="past-here"]').first().innerText({ timeout: 3000 }).catch(() => '')).replace(/\s+/g, ' ');
  const hasSym = await pp.locator('[data-testid="past-here"] .feat-sym', { hasText: '☺' }).count();
  sc.check(`${label}: [SA-R51] 과거 '지금 칸'에 인물 ☺ + '사람은 기능의 대상이 아니다' 글자`, hasSym > 0 && /사람은 기능의 대상이 아니다/.test(here) && nodeRe.test(here), here.slice(0, 200));
  const futRaw = fm.received.map((f) => JSON.stringify(f.msg)).join('\n');
  const leaks = ['person:', '☺', '사람은 기능의 대상', '동료 광부', '올려다보는 아이'].filter((w) => futRaw.includes(w));
  sc.check(`${label}: [SA-R51] 미래 좌석이 받은 프레임에 인물 정보 없음`, leaks.length === 0, leaks);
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
      // BUG-presence-stale(2차 보고, 3차 해결 확인): 서버는 입장 때 다른 좌석에 {t:'presence'} 만 보낸다.
      // 화면은 세션의 최신 presence 를 덮어 읽어야 한다(withLivePresence) — 다음 명령 전에 바로 바뀌어야 통과.
      const gotPresence = await waitTextIn(pp.locator('main'), /미래 접속 중/, 4000).then(() => true, () => false);
      const presenceMsg = pm.received.some((f) => f.msg.t === 'presence' && f.msg.presence?.future?.connected);
      const shown = (await pp.locator('.past-head-badges').innerText({ timeout: 3000 }).catch(() => '')).replace(/\s+/g, ' ');
      sc.check('A [BUG-presence-stale 해결] 미래 입장 직후(명령 없이) 과거 화면 "미래 접속 중"', gotPresence, { presenceMsgReceived: presenceMsg, shown });
      const futShown = await waitTextIn(fp.locator('main'), /과거 접속 중/, 4000).then(() => true, () => false);
      sc.check('A 미래 화면에도 상대 접속 배지 "과거 접속 중"', futShown, (await fp.locator('.fx-chips').innerText({ timeout: 3000 }).catch(() => '')).replace(/\s+/g, ' '));
    }
    {
      // [F1-CTX] 두 기기(브라우저 컨텍스트)는 저장소가 분리된다 — 과거 기기 좌석 표에는 이 방의 past 만, 미래 기기에는 future 만
      const pt = await seatTickets(pp);
      const ft = await seatTickets(fp);
      const mine = (list) => list.filter((t) => t.roomCode === code);
      const pMine = mine(pt);
      const fMine = mine(ft);
      sc.extra.contexts = { past: pt, future: ft };
      sc.check(
        `A [F1-CTX] 분리된 두 컨텍스트: 과거 기기 좌석 표 ${pMine.map((t) => t.seatId).join(',') || '없음'} · 미래 기기 ${fMine.map((t) => t.seatId).join(',') || '없음'} (방 ${code}, 재접속 키 있음)`,
        pMine.length === 1 && pMine[0].seatId === 'past' && pMine[0].hasKey && fMine.length === 1 && fMine[0].seatId === 'future' && fMine[0].hasKey,
        { past: pt, future: ft },
      );
    }
    await personCheck(sc, pp, fm, 'A 1장 갱도 입구', /동료 광부/);
    {
      // SA-R10: 1장 과거 소개문은 실명(빗장 있는 속 빈 새장)을 쓰고 쓰임은 모른다고 말한다
      const intro = (await pp.locator('.past-intro').first().textContent({ timeout: 3000 }).catch(() => '')).replace(/\s+/g, ' ');
      sc.check('A [SA-R10] 1장 과거 역할 소개에 실명 "빗장 있는 속 빈 새장" + 쓰임은 미래가 정함', /빗장 있는 속 빈 새장/.test(intro) && /쓰임은 미래의 설명이 정한다/.test(intro), intro.slice(0, 160));
    }
    {
      // 새 좁은 배치(3차): 휴대폰 세로 2인 과거 화면에서 첫 행동 버튼이 첫 화면 안에 있다(행동 → 역할 소개 → 지도 …)
      await scrollTop(pp);
      const fa = await firstActionInfo(pp);
      sc.extra.firstAction = { duoPixel7: fa };
      sc.check(
        `A [새 배치] Pixel 7 세로 2인 과거: 첫 행동 버튼이 첫 화면 안 (top ${fa.top}px·bottom ${fa.bottom}px / 화면 ${fa.vh}px = ${fa.screens}화면, 칸 순서 ${fa.slots?.join('→')})`,
        fa.found && fa.bottom <= fa.vh && fa.actionsBeforeMap === true && fa.slots?.[0] === 'actions',
        fa,
      );
    }
    await sc.shot(pp, 'A-past-start');
    await sc.shot(fp, 'A-future-start');

    const { mark } = await mineChapter(sc, {
      pp,
      pm,
      fp,
      fm,
      route: 'A',
      afterReveal: async () => {
        // ── [F3-RESET-FOCUS] 시험 되감기와 확인 대화의 초점 복귀 ──
        const rec = {};
        sc.extra.resetDialog = rec;
        const markBefore = await pastRevealedValue(pp);
        for (const close of ['cancel', 'escape']) {
          await sc.step(`A 시험 되감기: 키보드로 확인 대화 열기 → ${close === 'cancel' ? "'취소'" : 'Esc'} → 닫힘·초점 복귀·명령 0`, async () => {
            const r = await resetDialogRound(sc, pp, pm, close, pages);
            rec[close] = r;
            sc.check(
              `A [F3-RESET-FOCUS] 되감기 확인 대화(키보드로 엶): 초점이 대화 안(${r.opened.focusTestid ?? r.opened.focusTag}) → ${close === 'cancel' ? "'취소'" : 'Esc'} 뒤 닫힘·초점 ${r.focus.testid ?? r.focus.tag}(기대 past-action-resetTrial)·resetTrial ${r.resetsAfter - r.resetsBefore}건`,
              r.opened.open && r.opened.focusInside && !r.closed.open && r.focus.testid === 'past-action-resetTrial' && r.resetsAfter === r.resetsBefore,
              r,
            );
            return `초점 ${r.focus.testid ?? r.focus.tag} (브라우저 기본 복귀 ${r.probe.closes.map((c) => c.nativeTo).join(',') || '기록 없음'})`;
          }, { pages });
        }
        // [F3-RESET-FOCUS-APP](7차, R7-F3-FOCUS-NATIVE-MASK): 위 점검은 '브라우저 + 앱' 결과다. Chromium 은 <dialog> 가 닫힐 때 스스로
        // 직전 초점으로 되돌리므로 앱 코드(ConfirmDialog returnFocus)가 사라져도 통과한다. 여기서는 close 직후 초점을 빼(blur)
        // 기본 복귀를 지운 채 같은 조작을 한다 — 초점이 되감기 버튼으로 돌아오면 앱 코드가 되돌린 것이다.
        for (const close of ['cancel', 'escape']) {
          await sc.step(`A 시험 되감기(앱 복귀만): 브라우저 기본 초점 복귀를 지운 채 키보드로 열기 → ${close === 'cancel' ? "'취소'" : 'Esc'} → 초점 복귀·명령 0`, async () => {
            const r = await resetDialogRound(sc, pp, pm, close, pages, 'off');
            rec[`${close}AppOnly`] = r;
            const closes = r.probe.closes;
            const neutralized = closes.length >= 1 && closes.every((c) => c.blurred ? c.afterBlur === 'body' : c.nativeTo === 'body');
            const appCalls = r.probe.focusCalls.filter((k) => k === 'past-action-resetTrial').length;
            sc.check(
              `A [F3-RESET-FOCUS-APP] 브라우저 기본 복귀를 지운 채(close ${closes.length}회, 기본 복귀 ${closes.map((c) => c.nativeTo).join(',') || '없음'} → blur) ${close === 'cancel' ? "'취소'" : 'Esc'} 뒤 초점 ${r.focus.testid ?? r.focus.tag}(기대 past-action-resetTrial — 앱 ConfirmDialog 복귀만으로, 앱 focus() ${appCalls}회)·resetTrial ${r.resetsAfter - r.resetsBefore}건`,
              neutralized && r.opened.open && r.opened.focusInside && !r.closed.open && r.focus.testid === 'past-action-resetTrial' && r.resetsAfter === r.resetsBefore,
              { neutralized, appFocusCalls: r.probe.focusCalls, closes, focus: r.focus, opened: r.opened, closed: r.closed, resets: [r.resetsBefore, r.resetsAfter] },
            );
            return `초점 ${r.focus.testid ?? r.focus.tag} (앱 focus() ${appCalls}회)`;
          }, { pages });
        }
        sc.note(
          `[F3] ${env.engineLabel ?? env.engine ?? 'Chromium'} 의 <dialog> 기본 초점 복귀(close 직후 초점): 취소 ${rec.cancel?.probe?.closes?.map((c) => c.nativeTo).join(',') || '?'} · Esc ${rec.escape?.probe?.closes?.map((c) => c.nativeTo).join(',') || '?'} — 'past-action-resetTrial' 이면 [F3-RESET-FOCUS] 는 앱 코드 없이도 통과하므로 앱 회귀는 [F3-RESET-FOCUS-APP] 로 본다`,
        );
        await sc.step("A 시험 되감기: 키보드로 열어 '↺ 되감기' 확인 → resetTrial committed·드러난 정보 비움·초점 유지", async () => {
          const r = await resetDialogRound(sc, pp, pm, 'confirm', pages);
          rec.confirm = r;
          const frame = pm.received.slice(r.since).find((f) => f.msg.t === 'receipt' && f.msg.receipt?.type === 'resetTrial');
          const v = frame?.msg.view;
          const revealedAfter = Array.isArray(v?.revealed) ? v.revealed.length : null;
          const shownAfter = ((await pp.locator('[data-testid="past-revealed"]').first().innerText({ timeout: 3000 }).catch(() => '')) || '').replace(/\s+/g, ' ');
          rec.confirm = { ...r, revealedAfter, resets: v?.trial?.resets ?? null, shownAfter: shownAfter.slice(0, 120) };
          sc.check(
            `A [F3-RESET] '↺ 되감기' 확인: resetTrial ${r.receipt?.status} · 드러난 정보 ${revealedAfter}개(화면 '${markBefore}' ${shownAfter.includes(markBefore) ? '남음' : '사라짐'}) · 되감기 ${v?.trial?.resets ?? '?'}회`,
            r.receipt?.status === 'committed' && r.resetsAfter === r.resetsBefore + 1 && revealedAfter === 0 && !shownAfter.includes(markBefore) && (v?.trial?.resets ?? 0) >= 1,
            rec.confirm,
          );
          sc.check(
            `A [F3-RESET-FOCUS] 확인으로 닫은 뒤 대화 닫힘·초점이 body 로 빠지지 않음 (초점 ${r.focus.testid ?? r.focus.tag})`,
            !r.closed.open && r.focus.tag !== 'body',
            { closed: r.closed, focus: r.focus },
          );
          return `resetTrial ${r.receipt?.status}, 초점 ${r.focus.testid ?? r.focus.tag}`;
        }, { pages });
        await sc.step('A 되감기 뒤: 같은 기능(어둠 담기 → 지금 칸)으로 다시 표식 읽기', async () => {
          await pastUse(pp, pm, { op: 'capture', target: 'crossroads' }, /어둠 담기 → 지금 칸/);
          const again = await pastRevealedValue(pp);
          rec.markBefore = markBefore;
          rec.markAgain = again;
          sc.check(`A [F3-RESET] 되감기 뒤 같은 기능으로 다시 드러난 표식이 같다 (${markBefore} → ${again})`, again === markBefore, { markBefore, again });
          return `표식 ${again}`;
        }, { pages });
      },
    });
    sc.extra.routes.A = { mark };
    await sc.step('A 미래 화면에도 관문 고착 표시', async () => {
      await waitTextIn(fp.locator('main'), /관문이 열렸다/, 8000);
    }, { pages });
    await sc.shot(pp, 'A-past-gate', { fullPage: false });
    await sc.shot(fp, 'A-future-gate');
    {
      // E2E-4(2차 보고, 3차 해결 확인): 미래 화면(증거 보드·발굴 일지·힌트)에 영문 'tick' 이 없고 '시각 N' 으로 쓴다
      const t = await tickAudit(fp);
      sc.check(`A [E2E-4] 미래 화면에 영문 'tick' 없음, '시각 N' ${t.sigak}곳`, t.tickCount === 0 && t.sigak > 0, t);
    }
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

    await personCheck(sc, pp, fm, 'A 2장 종루 마당', /아이/);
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
      past: (await pp.locator('.past-debts').innerText({ timeout: 3000 }).catch(() => '')).replace(/\s+/g, ' ').slice(0, 300),
      future: (await fp.locator('.fx-debts').innerText({ timeout: 3000 }).catch(() => '')).replace(/\s+/g, ' ').slice(0, 300),
    };
    separationCheck(sc, pm, fm, 'A');
    // 재접속 전 과거 페이지의 프레임도 검사
    const pmOld = mons.find((m) => m.label === 'past');
    if (pmOld) separationCheck(sc, pmOld, fm, 'A(재접속 전)');
    claimNonceCheck(sc, [pmOld ?? pm, fm, pm], 'A');

    // ── B) 빛새 경로 (별도 방) ─────────────────────────────
    ({ pastCtx, futCtx, pp, fp, pm, fm } = await openPair(env, mons));
    ctxs.push(pastCtx, futCtx);
    pages = [['past', pp], ['future', fp]];
    await sc.step('B 로비: 새 방(과거 만들기·미래 입장)', async () => {
      code = await createRoom(pp, 'past');
      await joinRoom(fp, code, 'future');
      return `방 코드 ${code}`;
    }, { pages });
    let tilesRec = null;
    const rb = await mineChapter(sc, {
      pp,
      pm,
      fp,
      fm,
      route: 'B',
      afterWrite: async () => {
        // ── [F2-TILES] 자유 문장(후보 확인) 뒤 '타일로 직접 조립'으로 뜻 확정 ──
        await sc.step("B 미래: '타일로 직접 조립' → 유물·작용·대상·발동 조건 타일 4개 누르기 → 미리보기", async () => {
          tilesRec = await futurePickTiles(fp, TILES_B);
          const all = Object.values(tilesRec.pressed).every(Boolean);
          sc.check(
            `B [F2-TILES] 타일 4칸 선택(aria-pressed ${Object.entries(tilesRec.pressed).map(([k, v]) => `${k}=${v}`).join(' ')}) · 미리보기 "${tilesRec.preview.slice(0, 40)}"`,
            all && tilesRec.preview.length > 0 && !/뜻 미확정/.test(tilesRec.preview),
            tilesRec,
          );
          return `미리보기: ${tilesRec.preview.slice(0, 60)}`;
        }, { pages });
      },
    });
    sc.extra.routes.B = { mark: rb.mark };
    {
      // [F2-TILES] 저장한 논문의 뜻이 타일(meaningSource=tiles)로 서버에 갔고, 그 논문이 승인·제출되어 과거가 기능을 썼다(mineChapter 단계 통과)
      const drafts = sentCommands(fm, 'draftPaper');
      const last = drafts.at(-1)?.msg.payload;
      const m = last?.meaning;
      const same = !!m && Object.entries(MEANING_B).every(([k, v]) => m[k] === v);
      const used = sentCommands(pm, 'useFunction').map((f) => f.msg.payload?.op);
      sc.extra.routes.B.tiles = { ...tilesRec, sentSource: last?.meaningSource ?? null, sentMeaning: m ?? null, pastOps: used };
      sc.check(
        `B [F2-TILES] 저장한 뜻 meaningSource=${last?.meaningSource} (${m ? `${m.artifact}·${m.action}·${m.target}·${m.trigger}` : '없음'}) → 승인·제출 → 과거 기능 ${used.join('·') || '없음'}`,
        last?.meaningSource === 'tiles' && same && used.includes('takeEmber') && used.includes('releaseBird'),
        sc.extra.routes.B.tiles,
      );
    }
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
    claimNonceCheck(sc, [pm, fm], 'B');
  } catch (e) {
    err = e;
  } finally {
    errorsCheck(sc, mons);
    for (const c of ctxs) await c.close().catch(() => {});
  }
  return sc.finish(err);
}
