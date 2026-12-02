/**
 * S5 키보드 전용 — 마우스·터치 없이 Tab / Shift+Tab / Enter / Space / 화살표만으로
 *  로비(역할 radio 화살표 전환, 1인 연습) → 과거(흔적 남기기·지도 칸 이동·받침대) → 좌석 교대 →
 *  미래(유물 면 화살표 돌리기·부위 조사·인용 체크·문장 입력·초안 저장).
 * 각 목표에 초점이 갔을 때 초점 링(:focus-visible outline / SVG 고리 / label 고리)이 보이는지 기록한다.
 * 명령 뒤 초점이 body 로 빠지는지(초점 유실, 2차 E2E-2), 초점 요소가 고정 상단 막대에 가리는지(2차 E2E-3)를
 * 3차에서 해결 확인 점검(error)으로 올렸다. 데스크톱 이동 버튼 낱말 중간 줄바꿈(E2E-5), 미래 'tick' 표기(E2E-4)도 본다.
 */
import { Scenario, auditMidWordBreaks, consoleErrorsCheck, focusInfo, monitor, nextFrames, sleep, tickAudit, topbarInfo, waitReceipt } from '../lib/helpers.mjs';

const MAX_TABS = 120;

export async function run(env) {
  const sc = new Scenario('S5', `키보드 전용 조작(데스크톱 ${env.engineLabel ?? 'Chromium'} 1280×800, 포인터 없음)`, env);
  const ctx = await env.browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'ko-KR', hasTouch: false });
  const page = await ctx.newPage();
  const mon = monitor(page, 'keyboard');
  const kb = page.keyboard;
  sc.extra = { focusStops: [], focusLoss: [], tabPresses: 0 };
  let err = null;
  const pages = [['keyboard', page]];

  /**
   * pred(info) 가 참인 요소까지 Tab(또는 Shift+Tab).
   * 8차 flaky8(R8-WK-MEASURE-BEFORE-FRAME): 목표 요소에 닿으면 사용자가 보는 프레임(nextFrames — rAF 2회)까지 기다린 뒤 다시 재서
   * 그 값으로 점검한다(초점 링·화면 안·가림). WebKit 은 Tab 초점 뒤 '보이게 스크롤'을 레이아웃 뒤로 미뤄, 키 직후에 재면 부하 때
   * 아직 스크롤 전 위치가 잡혔다(부하 탐침: 키 직후 화면 밖 6건 모두 첫 프레임이 그려지기 전에 화면 안 — docs/QA.md §12.10.3).
   * 조건(화면 안·링 보임·가리지 않음)은 그대로다. 기다리는 동안 초점이 다른 요소로 가면 오류로 실패한다.
   */
  const tabTo = async (what, pred, { shift = false, max = MAX_TABS } = {}) => {
    for (let i = 0; i < max; i++) {
      await kb.press(shift ? 'Shift+Tab' : 'Tab');
      sc.extra.tabPresses++;
      const f0 = await focusInfo(page);
      if (pred(f0)) {
        const fr = await nextFrames(page);
        const f = await focusInfo(page);
        if (!pred(f)) throw new Error(`${what}: 프레임을 기다리는 동안 초점이 옮겨 갔다(${f0.name} → ${f.tag} ${f.name})`);
        if (f0.inViewport !== f.inViewport) (sc.extra.inViewportAtKey ??= []).push({ what, atKey: f0.inViewport, atFrame: f.inViewport, frameMs: fr.ms });
        const ringOk = f.type === 'radio' || f.type === 'checkbox' ? f.labelRing || f.ring : f.ring;
        sc.extra.focusStops.push({ what, presses: i + 1, shift, tag: f.tag, name: f.name, ring: ringOk, how: f.svgRing ? 'svg 고리' : f.labelRing ? 'label 고리' : f.outline ?? f.boxShadow, focusVisible: f.focusVisible, inViewport: f.inViewport, obscuredBy: f.obscuredBy });
        sc.check(`초점 링 보임: ${what}`, ringOk, f);
        return f;
      }
    }
    throw new Error(`${what} 에 ${max}번 ${shift ? 'Shift+Tab' : 'Tab'} 안에 닿지 못했다`);
  };

  /** 키를 누르고 영수증 확인 + 초점 유실 관찰 */
  const keyCmd = async (what, key, type) => {
    const since = mon.received.length;
    await kb.press(key);
    const r = await waitReceipt(mon, since, type);
    if (r.status !== 'committed') throw new Error(`${type} ${r.status} ${r.error?.message ?? ''}`);
    await sleep(150);
    sc.extra.commands = (sc.extra.commands ?? 0) + 1;
    const f = await focusInfo(page);
    if (f.tag === 'body') sc.extra.focusLoss.push(what);
    else (sc.extra.focusAfter ??= []).push({ what, tag: f.tag, name: f.name.slice(0, 40), ring: f.ring });
    return r;
  };

  try {
    await page.goto(env.baseUrl, { waitUntil: 'networkidle' });

    await sc.step('로비: Tab → 역할 radio, → 화살표로 미래 선택, ← 로 과거로 되돌림', async () => {
      await tabTo('역할 radio', (f) => f.type === 'radio');
      await kb.press('ArrowRight');
      let f = await focusInfo(page);
      if (!(f.type === 'radio' && f.checked && /미래/.test(f.name))) throw new Error(`→ 뒤: ${JSON.stringify(f)}`);
      await kb.press('ArrowLeft');
      f = await focusInfo(page);
      if (!(f.type === 'radio' && f.checked && /과거/.test(f.name))) throw new Error(`← 뒤: ${JSON.stringify(f)}`);
    }, { pages });
    await sc.shot(page, 'lobby-radio-focus');

    await sc.step('로비: Tab → "1인 연습 시작" → Enter', async () => {
      await tabTo('1인 연습 시작', (f) => /1인 연습/.test(f.name) && f.tag === 'button');
      await sc.shot(page, 'lobby-practice-focus');
      await kb.press('Enter');
      await page.waitForSelector('[data-testid="past-screen"], main.theme-past', { timeout: 15000 });
    }, { pages });

    await sc.step('과거: Tab → "심지를 새장 안쪽에 문지르기" → Space', async () => {
      await tabTo('흔적 버튼', (f) => /새장 안쪽에 문지르기/.test(f.name) && f.tag === 'button');
      await sc.shot(page, 'past-trace-focus');
      await keyCmd('흔적', 'Space', 'makeTrace');
    }, { pages });

    await sc.step('과거: Shift+Tab → 지도 칸(좁은 통로) → Enter', async () => {
      await tabTo('지도 칸 좁은 통로', (f) => f.node === 'tunnel' && f.role === 'button', { shift: true });
      await sc.shot(page, 'past-map-node-focus');
      await keyCmd('지도 이동(통로)', 'Enter', 'move');
    }, { pages });

    await sc.step('과거: Tab → 지도 칸(어두운 갈림길) → Enter', async () => {
      // 이동 뒤 초점이 어디 있든 앞/뒤로 찾아간다
      try {
        await tabTo('지도 칸 어두운 갈림길', (f) => f.node === 'crossroads' && f.role === 'button', { max: 40 });
      } catch {
        await tabTo('지도 칸 어두운 갈림길(뒤로)', (f) => f.node === 'crossroads' && f.role === 'button', { shift: true });
      }
      await keyCmd('지도 이동(갈림길)', 'Enter', 'move');
    }, { pages });

    {
      // [E2E-5] 데스크톱 1280 폭 과거 화면: 이동 목록 등 버튼 글자가 낱말 중간에서 끊기지 않는다(2차: '→ 화로 방으로 이 / 동')
      const mw = await auditMidWordBreaks(page);
      const moves = await page.locator('nav[aria-label="이동"] button, [data-testid^="past-move-"]').evaluateAll((els) =>
        els.filter((e) => e.getBoundingClientRect().width > 2).map((e) => ({ text: e.textContent.trim().replace(/\s+/g, ' '), w: Math.round(e.getBoundingClientRect().width), h: Math.round(e.getBoundingClientRect().height) })),
      );
      sc.extra.midWordPast = { ...mw, moves };
      sc.check(`[E2E-5] 1280×800 과거 화면 버튼 ${mw.checked}개 낱말 중간 줄바꿈 ${mw.count}곳 (이동 버튼 ${moves.length}개)`, mw.count === 0, { breaks: mw.breaks, moves });
      // [E2E-3] 넓고 높은 화면: 상단 막대 sticky + html scroll-padding-top ≥ 막대 높이
      const tb = await topbarInfo(page);
      sc.extra.topbar = tb;
      sc.check(`[E2E-3] 1280×800 상단 막대 ${tb?.position}·높이 ${tb?.height}px, scroll-padding-top ${tb?.scrollPaddingTop}`, tb?.position === 'sticky' && parseFloat(tb.scrollPaddingTop) >= tb.height, tb);
    }
    await sc.shot(page, 'past-moves-1280');

    await sc.step('과거: Tab → "갈림길 옆 받침대에 물건 올려 두기" → Enter', async () => {
      await tabTo('받침대 버튼', (f) => /받침대에 물건 올려 두기/.test(f.name) && f.tag === 'button');
      await keyCmd('받침대', 'Enter', 'placeOnStand');
    }, { pages });

    await sc.step('좌석 교대: Shift+Tab → "⌕ 미래" → Enter', async () => {
      await tabTo('좌석 교대(미래)', (f) => f.tag === 'button' && /미래/.test(f.name) && f.name.length <= 6, { shift: true, max: 200 });
      await kb.press('Enter');
      await page.waitForSelector('main.theme-future, [data-testid="future-screen"]', { timeout: 10000 });
    }, { pages });

    const stagePred = (f) => f.role === 'group' && /화살표 키로 돌립니다/.test(f.name);
    const investigate = async (partName, arrows) => {
      // 조사 뒤 초점은 방금 누른 부위 버튼에 남는다(E2E-2 해결) — 무대는 그 앞이라 Shift+Tab 으로 되돌아간다
      const cur = await focusInfo(page);
      if (cur.tag === 'button' && /돋보기로 조사/.test(cur.name))
        await tabTo('유물 돌리기 무대(뒤로)', stagePred, { shift: true, max: 15 }).catch(async () => tabTo('유물 돌리기 무대', stagePred, { max: 80 }));
      else await tabTo('유물 돌리기 무대', stagePred, { max: 60 }).catch(async () => tabTo('유물 돌리기 무대(뒤로)', stagePred, { shift: true, max: 80 }));
      for (const k of arrows) await kb.press(k);
      const f = await focusInfo(page);
      await tabTo(`부위 ${partName}`, (x) => x.tag === 'button' && x.name.startsWith(`${partName} 돋보기로 조사`), { max: 20 });
      await keyCmd(`조사 ${partName}`, 'Enter', 'investigate');
      return f.name;
    };
    await sc.step('미래: 무대에서 화살표로 면 돌리기 → 부위 Enter 조사(빗장·안쪽 바닥·출토 맥락)', async () => {
      const a = await investigate('빗장', []);
      await sc.shot(page, 'future-part-focus');
      const b = await investigate('안쪽 바닥', ['ArrowRight']);
      const c = await investigate('출토 맥락', ['ArrowLeft', 'ArrowLeft']);
      return [a, b, c].map((s) => s.split('—')[1]?.split('.')[0]?.trim()).join(' / ');
    }, { pages });

    await sc.step('미래: Tab → 증거 체크박스마다 Space(인용 3개)', async () => {
      let n = 0;
      for (let k = 0; k < 3; k++) {
        await tabTo(`인용 체크박스 ${k + 1}`, (f) => f.type === 'checkbox' && !f.checked, { max: 60 });
        await kb.press('Space');
        const f = await focusInfo(page);
        if (f.checked) n++;
      }
      if (n !== 3) throw new Error(`체크 ${n}개`);
    }, { pages });

    await sc.step('미래: Tab → 과거형 문장 입력(키보드 타자)', async () => {
      await tabTo('과거형 문장 textarea', (f) => f.tag === 'textarea', { max: 60 });
      await kb.type('광부들은 이 새장에 어둠을 잡아두었다');
      await page.waitForFunction(() => /해석 후보/.test(document.querySelector('.fx-parse')?.textContent ?? ''), null, { timeout: 5000 });
    }, { pages });
    await sc.shot(page, 'future-textarea-focus');
    {
      const t = await tickAudit(page);
      sc.check(`[E2E-4] 미래 화면(증거 보드)에 영문 'tick' 없음, '시각 N' ${t.sigak}곳`, t.tickCount === 0 && t.sigak > 0, t);
    }

    await sc.step('미래: Tab → "초안 저장(새 논문)" → Enter → 논문 목록에 1편', async () => {
      await tabTo('초안 저장', (f) => f.tag === 'button' && /초안 저장/.test(f.name), { max: 60 });
      await keyCmd('초안 저장', 'Enter', 'draftPaper');
      await page.waitForFunction(() => /paper\.1/.test(document.querySelector('.fx-papers')?.textContent ?? ''), null, { timeout: 5000 });
    }, { pages });

    await sc.step('미래: Tab → "심사 받기" → Enter → 심사서 승인', async () => {
      await tabTo('심사 받기', (f) => f.tag === 'button' && /^심사 받기/.test(f.name), { max: 80 });
      await keyCmd('심사', 'Enter', 'reviewPaper');
      await page.waitForFunction(() => /승인/.test(document.querySelector('.fx-verdict-main')?.textContent ?? ''), null, { timeout: 5000 });
    }, { pages });
    await sc.shot(page, 'future-reviewed');

    sc.check(`[E2E-2] 명령 뒤 초점 유지(body 로 빠지지 않음) — 명령 ${sc.extra.commands ?? '?'}개 중 유실 ${sc.extra.focusLoss.length}`, sc.extra.focusLoss.length === 0, sc.extra.focusLoss);
    const hiddenStops = sc.extra.focusStops.filter((s) => s.inViewport === false);
    sc.check(`초점이 간 요소가 화면 안으로 스크롤됨 (초점 정지 ${sc.extra.focusStops.length}곳)`, hiddenStops.length === 0, hiddenStops);
    const obscured = sc.extra.focusStops.filter((s) => s.obscuredBy);
    sc.check(`[E2E-3] 초점 요소가 고정 상단 막대 등에 가려지지 않음(WCAG 2.4.11, ${sc.extra.focusStops.length}곳)`, obscured.length === 0, obscured.map((s) => `${s.what} ← ${s.obscuredBy}`));
  } catch (e) {
    err = e;
  } finally {
    consoleErrorsCheck(sc, [mon]);
    await ctx.close().catch(() => {});
  }
  return sc.finish(err);
}
