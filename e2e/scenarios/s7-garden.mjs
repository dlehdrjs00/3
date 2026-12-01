/**
 * S7 3장(정원) 관문 · 도록 마지막 면 — 4차 신설.
 *
 * 1·2장을 화면으로 매번 다 진행하면 시간이 오래 걸리므로, **WS 봇 두 좌석**(e2e/lib/ch3-prep.ts — 리플레이 러너와 같은 봇 부품)이
 * 방 하나를 3장 시험·관문 직전(과거가 신호대에 서 있고 문양이 드러난 상태)까지 진행하고 소켓을 닫는다.
 * 그다음 브라우저 컨텍스트(= 기기 하나)가 그 좌석 표를 저장해 둔 기기처럼 로비 '이어하기'로 과거 좌석에 들어가 잰다.
 * 관문 통과와 도록 확인은 브라우저 조작(tap/click)으로 한다.
 *
 *  방 ① ACE — 2장 공명: 관문 라벨 '◎ 청동판을 울려 ○쪽 기둥으로 마지막 신호 내기'      · 관문은 데스크톱이 click
 *  방 ② ADF — 2장 반사: 관문 라벨 '◇ 청동판으로 빛을 던져 ○쪽 기둥으로 마지막 신호 내기' · 관문은 휴대폰 360×740 이 tap
 *
 * 프로필(엔진은 모두 실행 엔진 — 기본 Chromium, --engine webkit 이면 WebKit): 휴대폰 세로 360×740(Galaxy S8, DPR 3, isMobile·hasTouch), 390×844(iPhone 13 UA·DPR 3,
 * 화면 크기 뷰포트, isMobile·hasTouch), 데스크톱 1280×800.
 * 잰다: 관문 버튼마다 낱말 중간 줄바꿈 0(auditMidWordBreaks), 가로 넘침 0(auditOverflow), 버튼 ≥44×44, 라벨 줄 수·버튼 높이(기록).
 * 도록: 3장 엔트리 사건이 과거형(마지막 신호 '울렸다'/'던졌다', 현재형 '울린다'/'던진다' 없음), 마지막 면 3장 시설에
 * '청동판(공명|반사)', 맺음말 = 2장 기능 일기 + '학계에서는 이것을 새장으로 본다.'
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  Scenario,
  auditMidWordBreaks,
  auditOverflow,
  auditTouchTargets,
  consoleErrorsCheck,
  deviceProfile,
  monitor,
  pick,
  press,
  scrollTop,
} from '../lib/helpers.mjs';
import { lobbyButton, pastScreen } from '../lib/flows.mjs';

const TICKETS_KEY = 'cage-scholars:tickets:v1';

/** 2장 고착 기능별 기대 문구(공개 규칙표 FINAL_SIGNAL_TEXT 와 같은 글자 — 바뀌면 여기서 실패해 알린다) */
const FINAL = {
  resonate: { icon: '◎', choice: '청동판을 울려', action: '청동판을 신호대에 매달아 울렸다', present: '울린다', facility: '청동판(공명)', diary: '저녁 무렵 청동판 소리가 정원 끝까지 갔다.' },
  reflect: { icon: '◇', choice: '청동판으로 빛을 던져', action: '청동판으로 노을빛을 던졌다', present: '던진다', facility: '청동판(반사)', diary: '저녁 무렵 청동판 빛이 먼 망루에 닿았다.' },
};
const CLOSING_TAIL = '학계에서는 이것을 새장으로 본다.';

export const PROFILES7 = {
  P360: { qa: 'M-phone-360', label: '휴대폰 세로 360×740', device: 'Galaxy S8', viewport: { width: 360, height: 740 } },
  P390: { qa: 'M-phone-390', label: '휴대폰 세로 390×844', device: 'iPhone 13', viewport: { width: 390, height: 844 } },
  D1280: { qa: 'desktop-1280', label: '데스크톱 1280×800', device: null, viewport: { width: 1280, height: 800 } },
};

const ROOMS = [
  { route: 'ACE', fn: 'resonate', order: ['P390', 'P360', 'D1280'], gateBy: 'D1280' },
  { route: 'ADF', fn: 'reflect', order: ['D1280', 'P390', 'P360'], gateBy: 'P360' },
];

/** WS 봇으로 3장 관문 직전까지 — tsx 자식 프로세스, 마지막 줄 JSON */
function prepRoom(root, wsUrl, route, timeoutMs = 90000) {
  return new Promise((resolve) => {
    const tsx = join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs');
    const file = existsSync(tsx) ? process.execPath : process.platform === 'win32' ? 'npx.cmd' : 'npx';
    const args = existsSync(tsx) ? [tsx, 'e2e/lib/ch3-prep.ts', wsUrl, route] : ['tsx', 'e2e/lib/ch3-prep.ts', wsUrl, route];
    const child = spawn(file, args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, FORCE_COLOR: '0' } });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.on('exit', (code) => {
      clearTimeout(timer);
      const line = out.trim().split('\n').filter(Boolean).at(-1) ?? '';
      try {
        resolve({ code, ...JSON.parse(line) });
      } catch {
        resolve({ code, ok: false, error: `준비 출력 해석 실패: ${line.slice(0, 300)} ${err.slice(-600)}` });
      }
    });
  });
}

function contextOptions(env, prof) {
  if (!prof.device) return { viewport: prof.viewport, deviceScaleFactor: 1, isMobile: false, hasTouch: false, locale: 'ko-KR' };
  const { name: _n, engineNote, ...opts } = deviceProfile(env.devices, prof.device);
  return { ...opts, viewport: prof.viewport, screen: prof.viewport, locale: 'ko-KR', _engineNote: engineNote };
}

/** 관문 버튼들: 크기·라벨 줄 수·글꼴 — 화면을 바꾸지 않는 측정 */
async function gateButtons(page) {
  return page.evaluate(() => {
    const vis = (el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 2 && r.height > 2 && cs.display !== 'none' && cs.visibility !== 'hidden';
    };
    /** 글자 하나씩 잰 줄 top 들(4px 안은 같은 줄) */
    const linesOf = (el) => {
      if (!el) return 0;
      const tops = [];
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = walker.nextNode())) {
        const t = n.textContent ?? '';
        for (let i = 0; i < t.length; i++) {
          if (!t[i].trim()) continue;
          const r = document.createRange();
          r.setStart(n, i);
          r.setEnd(n, i + 1);
          const rc = r.getClientRects()[0];
          if (!rc) continue;
          if (!tops.some((x) => Math.abs(x - rc.top) <= 4)) tops.push(rc.top);
        }
      }
      return tops.length;
    };
    return [...document.querySelectorAll('[data-testid="past-action-pressGate"]')].filter(vis).map((b) => {
      const r = b.getBoundingClientRect();
      const textEl = b.querySelector('.pa-btn-text');
      const reasonEl = b.querySelector('.pa-btn-reason');
      return {
        label: b.getAttribute('aria-label'),
        text: (textEl?.textContent ?? '').trim(),
        payload: b.getAttribute('data-payload'),
        enabled: b.getAttribute('aria-disabled') !== 'true',
        w: Math.round(r.width),
        h: Math.round(r.height),
        left: Math.round(r.left),
        right: Math.round(r.right),
        labelLines: linesOf(textEl),
        reasonLines: linesOf(reasonEl),
        fontPx: textEl ? parseFloat(getComputedStyle(textEl).fontSize) : null,
        vw: window.innerWidth,
      };
    });
  });
}

/**
 * 과거형 판정: 괄호를 떼고 '—'·'.' 로 나눈 마디마다 끝이 '…다' 이면 '다' 앞 음절 받침이 ㅆ 인가(울렸다·닿았다·있었다).
 * '있다'(지금 상태)는 현재형으로 본다. '…다' 로 끝나지 않는 마디(명사구)는 세지 않는다.
 */
export function tenseAudit(sentences) {
  const present = [];
  let clauses = 0;
  for (const s of sentences) {
    const plain = s.replace(/\([^)]*\)/g, ' ');
    for (const seg of plain.split(/—|\.|·/)) {
      const t = seg.trim().replace(/[\s'"’”!?,]+$/u, '');
      if (!t.endsWith('다') || t.length < 2) continue;
      clauses++;
      const prev = t[t.length - 2];
      const code = prev.codePointAt(0) - 0xac00;
      const hasSsang = code >= 0 && code < 11172 && code % 28 === 20;
      if (!hasSsang || prev === '있') present.push(t.slice(-24));
    }
  }
  return { clauses, present };
}

/** 도록 화면: 엔트리별 사건·시설, 마지막 면 경로·시설·맺음말 */
async function catalogInfo(page) {
  return page.evaluate(() => {
    const entries = [...document.querySelectorAll('.cat-entry')].map((sec) => {
      const heads = [...sec.querySelectorAll('h3.cat-h')];
      const listAfter = (word) => {
        const h = heads.find((x) => x.textContent.includes(word));
        const ol = h?.nextElementSibling;
        return ol ? [...ol.querySelectorAll('li')].map((li) => li.textContent.trim().replace(/\s+/g, ' ')) : [];
      };
      return {
        plate: sec.querySelector('.cat-plate')?.textContent?.trim()?.replace(/\s+/g, ' ') ?? '',
        title: sec.querySelector('.cat-entry-title')?.textContent?.trim() ?? '',
        sentence: sec.querySelector('.cat-sentence')?.textContent?.trim() ?? '',
        facilities: listAfter('사용 시설'),
        events: listAfter('그날의 사건'),
        diary: (sec.querySelector('.cat-diary')?.textContent ?? '').replace('아이의 일기', '').trim(),
      };
    });
    const last = document.querySelector('.cat-last');
    return {
      entries,
      route: last ? [...last.querySelectorAll('.cat-route li')].map((li) => li.textContent.trim().replace(/\s+/g, ' ')) : [],
      closing: last?.querySelector('.cat-closing')?.textContent?.trim() ?? '',
      lastHeading: last?.querySelector('h2')?.textContent?.trim() ?? '',
    };
  });
}

export async function run(env) {
  const sc = new Scenario('S7', '3장(정원) 관문 긴 버튼 · 도록 마지막 면 (WS 봇 준비 → 브라우저 이어하기)', env);
  sc.extra = { rooms: [], profiles: Object.fromEntries(Object.entries(PROFILES7).map(([k, p]) => [k, { qa: p.qa, label: p.label, device: p.device, viewport: p.viewport }])) };
  const mons = [];
  let err = null;
  const wsUrl = `${env.baseUrl.replace(/^http/, 'ws')}/ws`;
  try {
    for (const room of ROOMS) {
      const fin = FINAL[room.fn];
      const rec = { route: room.route, finalFunction: room.fn, prep: null, measures: [], gate: null, catalog: null };
      sc.extra.rooms.push(rec);
      let prep;
      await sc.step(`${room.route} 준비: WS 봇 두 좌석이 1·2장을 마치고 3장 관문 직전까지(신호대·문양 드러남)`, async () => {
        prep = await prepRoom(env.root, wsUrl, room.route);
        rec.prep = prep.ok
          ? { roomCode: prep.roomCode, choice: prep.choice, pattern: prep.pattern, position: prep.position, gate: prep.gate, trialEvents: prep.trialEvents, commands: prep.commands, ms: prep.ms }
          : { error: prep.error };
        if (!prep.ok) throw new Error(`준비 실패: ${prep.error}`);
        return `방 ${prep.roomCode}, 명령 과거 ${prep.commands.past}·미래 ${prep.commands.future}, ${prep.ms}ms, 맞는 기둥 ${prep.choice}`;
      });
      sc.check(
        `${room.route} 준비: 관문 선택지 3개 모두 '${fin.icon} ${fin.choice} … 기둥으로 마지막 신호 내기', 활성 1개`,
        prep.gate.length === 3 && prep.gate.every((g) => g.label.startsWith(`${fin.icon} ${fin.choice} `) && /기둥으로 마지막 신호 내기$/.test(g.label)) && prep.gate.filter((g) => g.enabled).length === 1,
        prep.gate,
      );
      {
        const t = tenseAudit(prep.trialEvents ?? []);
        sc.check(`${room.route} 3장 시험 사건(관문 전, ${prep.trialEvents.length}개) 과거형 — 현재형 마디 ${t.present.length}`, t.present.length === 0, { events: prep.trialEvents, present: t.present });
      }

      for (const key of room.order) {
        const prof = PROFILES7[key];
        const isGate = room.gateBy === key;
        const how = prof.device ? 'tap' : 'click';
        const { _engineNote, ...ctxOpts } = contextOptions(env, prof);
        const ctx = await env.browser.newContext(ctxOpts);
        // 이 기기가 전에 그 좌석에 앉았던 것처럼 저장된 좌석 표(로비 '이어하기' 목록)를 둔다
        await ctx.addInitScript(([k, t]) => {
          try {
            if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify([t]));
          } catch {
            /* 저장소 없음 */
          }
        }, [TICKETS_KEY, prep.tickets.past]);
        const page = await ctx.newPage();
        const mon = monitor(page, `${room.route}-${prof.qa}`);
        mons.push(mon);
        const pages = [[`${room.route}-${prof.qa}`, page]];
        const m = { profile: prof.qa, label: prof.label, viewport: prof.viewport, dpr: ctxOpts.deviceScaleFactor, isMobile: !!ctxOpts.isMobile, hasTouch: !!ctxOpts.hasTouch, userAgent: ctxOpts.userAgent ?? `(${env.engineLabel ?? 'Chromium'} 기본)`, profileDefaultEngine: _engineNote ?? 'chromium', engineUsed: env.engine ?? 'chromium' };
        rec.measures.push(m);
        try {
          await sc.step(`${room.route} ${prof.qa}: 로비 '이어하기'(저장된 좌석 표) → 3장 과거 화면`, async () => {
            await page.goto(env.baseUrl, { waitUntil: 'domcontentloaded' });
            const list = await pick('lobby-tickets', [
              { how: 'testid', loc: page.locator('[data-testid="lobby-tickets"]') },
              { how: 'role', loc: page.getByRole('region', { name: '이어하기' }) },
            ]);
            const t = await list.innerText();
            if (!t.includes(prep.roomCode)) throw new Error(`이어하기 목록에 방 ${prep.roomCode} 없음: ${t.slice(0, 120)}`);
            const btn = await lobbyButton(page, 'resume');
            if (how === 'tap') await btn.tap();
            else await btn.click();
            await pastScreen(page);
            await page.locator('[data-testid="past-action-pressGate"]').first().waitFor({ state: 'visible', timeout: 10000 });
            const joined = mon.received.find((f) => f.msg.t === 'joined');
            const v = joined?.msg.result.view;
            m.resume = { sent: mon.sent.find((f) => f.msg.t === 'resume' || f.msg.t === 'join')?.msg.t ?? null, seat: joined?.msg.result.seatId, chapter: v?.common?.chapter?.id, phase: v?.common?.chapter?.phase, position: v?.map?.position };
            if (m.resume.sent !== 'resume' || m.resume.seat !== 'past' || m.resume.chapter !== 'garden' || m.resume.phase !== 'trial') throw new Error(`복귀 상태 이상: ${JSON.stringify(m.resume)}`);
            return `resume → 3장 ${m.resume.phase}, 위치 ${m.resume.position}`;
          }, { pages });

          // ── 관문 버튼 측정 ──
          await scrollTop(page);
          await page.locator('[data-testid="past-action-pressGate"]').first().scrollIntoViewIfNeeded();
          await page.waitForTimeout(200);
          const gb = await gateButtons(page);
          const mw = await auditMidWordBreaks(page, '[data-testid="past-action-pressGate"]');
          const mwAll = await auditMidWordBreaks(page);
          const ov = await auditOverflow(page);
          const tt = await auditTouchTargets(page);
          m.gateButtons = gb;
          m.midWordGate = mw;
          m.midWordAllButtons = { checked: mwAll.checked, count: mwAll.count, breaks: mwAll.breaks };
          m.overflow = { scrollWidth: ov.scrollWidth, innerWidth: ov.innerWidth, offenders: ov.offenders };
          m.touch = { total: tt.total, small: tt.small };
          m.screenshot = await sc.shot(page, `${room.route}-${prof.qa}-gate`);
          const tag = `${room.route} ${prof.qa}`;
          sc.check(`${tag}: 관문 버튼 3개 보임, 라벨 '${fin.icon} ${fin.choice} …'`, gb.length === 3 && gb.every((b) => b.label?.startsWith(`${fin.icon} ${fin.choice} `)), gb.map((b) => b.label));
          sc.check(`${tag}: [E2E-ch3] 관문 버튼 낱말 중간 줄바꿈 0 (버튼 ${mw.checked}개, ${mw.count}곳)`, mw.checked === 3 && mw.count === 0, mw.breaks);
          sc.check(`${tag}: 화면 버튼 ${mwAll.checked}개 낱말 중간 줄바꿈 ${mwAll.count}곳`, mwAll.count === 0, mwAll.breaks);
          sc.check(`${tag}: [E2E-ch3] 가로 넘침 0 (scrollWidth ${ov.scrollWidth} ≤ ${ov.innerWidth}, 관문 버튼 right ≤ ${ov.innerWidth})`, !ov.docOverflow && ov.offenderCount === 0 && gb.every((b) => b.right <= b.vw && b.left >= 0), ov.offenders);
          sc.check(
            `${tag}: [E2E-ch3] 관문 버튼 터치 ≥44×44 (${gb.map((b) => `${b.w}×${b.h}`).join(', ')})`,
            gb.length === 3 && gb.every((b) => b.w >= 44 && b.h >= 44),
            gb.map((b) => ({ w: b.w, h: b.h })),
          );
          sc.check(`${tag}: 화면 조작 요소 ${tt.total}개 터치 ≥44×44 (미달 ${tt.smallCount})`, tt.smallCount === 0, tt.small);
          sc.note(`${tag}: 관문 버튼 라벨 줄 수 ${gb.map((b) => b.labelLines).join('·')}, 높이 ${gb.map((b) => b.h).join('·')}px, 폭 ${gb[0]?.w}px, 글꼴 ${gb[0]?.fontPx}px`);

          if (isGate) {
            // ── 관문 통과 → 도록 ──
            await sc.step(`${room.route} ${prof.qa}: 맞는 기둥(${prep.choice}) 관문 버튼 ${how} → 영수증 committed → 도록`, async () => {
              const b = page.locator(`[data-testid="past-action-pressGate"][data-payload='${JSON.stringify({ choice: prep.choice })}']`).first();
              const r = await press(b, mon, 'pressGate', how);
              await pick('catalog', [
                { how: 'testid', loc: page.locator('[data-testid="catalog"]') },
                { how: 'css', loc: page.locator('main.catalog') },
              ], { timeout: 10000 });
              rec.gate = { by: prof.qa, how, choice: prep.choice, version: r.version ?? null };
              return `관문 통과(${how}) → 도록`;
            }, { pages });
            await page.waitForTimeout(250);
            const scrollY = await page.evaluate(() => Math.round(window.scrollY));
            const ci = await catalogInfo(page);
            rec.catalog = { ...ci, scrollYOnArrive: scrollY };
            const e3 = ci.entries[2];
            sc.check(`${room.route} 도록: 엔트리 3개(도판 1~3), 3장 도판 '정원'`, ci.entries.length === 3 && /도판 3/.test(e3?.plate ?? '') && /정원/.test(e3?.plate ?? ''), ci.entries.map((e) => e.plate));
            const t3 = tenseAudit(e3?.events ?? []);
            sc.check(
              `${room.route} 도록: [TENSE] 3장 사건 ${e3?.events.length ?? 0}개 과거형(마디 ${t3.clauses}개 중 현재형 ${t3.present.length}) · 마지막 신호 '${fin.action}' 있음 · '${fin.present}' 없음`,
              !!e3 && e3.events.length > 0 && t3.present.length === 0 && e3.events.some((s) => s.includes(fin.action)) && !e3.events.some((s) => s.includes(fin.present)) && !e3.events.some((s) => /기 —/.test(s)),
              { events: e3?.events, present: t3.present },
            );
            const t12 = tenseAudit(ci.entries.slice(0, 2).flatMap((e) => e.events));
            sc.check(`${room.route} 도록: 1·2장 사건도 과거형(현재형 마디 ${t12.present.length})`, t12.present.length === 0, t12.present, 'warn');
            sc.check(`${room.route} 도록: 3장 사용 시설에 '${fin.facility}'`, (e3?.facilities ?? []).includes(fin.facility), e3?.facilities);
            const r3 = ci.route[2] ?? '';
            sc.check(`${room.route} 도록 마지막 면: 3장 경로 줄에 시설 '${fin.facility}' ("${r3.slice(0, 80)}")`, /마지막 면/.test(ci.lastHeading) && ci.route.length === 3 && r3.includes(fin.facility), ci.route);
            sc.check(`${room.route} 도록 마지막 면: 맺음말 = '${fin.diary}' … '${CLOSING_TAIL}'`, ci.closing.startsWith(fin.diary) && ci.closing.endsWith(CLOSING_TAIL), ci.closing);
            sc.check(`${room.route} 도록: 관문 → 도록이 맨 위에서 시작 (scrollY ${scrollY})`, scrollY === 0, { scrollY });
            const cov = await auditOverflow(page);
            const ctt = await auditTouchTargets(page);
            const cmw = await auditMidWordBreaks(page);
            rec.catalog.audit = { overflow: { scrollWidth: cov.scrollWidth, offenders: cov.offenders }, touch: { total: ctt.total, small: ctt.small }, midWord: { checked: cmw.checked, count: cmw.count } };
            sc.check(`${room.route} ${prof.qa} 도록: 가로 넘침 0·터치 미달 0·낱말 중간 줄바꿈 0 (조작 ${ctt.total}개, 버튼 ${cmw.checked}개)`, !cov.docOverflow && cov.offenderCount === 0 && ctt.smallCount === 0 && cmw.count === 0, { ov: cov.offenders, small: ctt.small, breaks: cmw.breaks });
            await sc.shot(page, `${room.route}-${prof.qa}-catalog-top`);
            await page.locator('.cat-last').scrollIntoViewIfNeeded().catch(() => {});
            await sc.shot(page, `${room.route}-${prof.qa}-catalog-last`);
          }
        } finally {
          await ctx.close().catch(() => {});
        }
      }
    }
  } catch (e) {
    err = e;
  } finally {
    consoleErrorsCheck(sc, mons);
  }
  return sc.finish(err);
}
