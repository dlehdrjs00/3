#!/usr/bin/env node
/**
 * E2E·모바일 검수(전역 Playwright, Chromium만). 실제 서버 + 실제 화면 + 두 기기 에뮬레이션.
 *
 *   npm run e2e                    # npm run build 후 E1~E18 전부
 *   npm run e2e -- --no-build      # dist가 이미 최신이면 빌드 건너뛰기
 *   npm run e2e -- --only=E1,E4    # 일부만
 *
 * - 서버: e2e/harness.ts(tsx)가 startServer({host:'127.0.0.1', dbPath:':memory:', clock: 조작 가능한 시계, tickMs:200,
 *   allowDictOverride:true})를 띄우고, 별도 127.0.0.1 제어 포트로 시계 앞당기기·tickNow·방 상태 요약을 준다(운영 코드 무변경).
 * - 브라우저: Chromium 하나. Android(Pixel 7)·iPad(iPad Pro 11) 모두 Chromium 에뮬레이션이다(WebKit 아님, 실기기 아님).
 * - 결과: 마지막에 시나리오별 PASS/FAIL 표, e2e/out/results.json, e2e/out/golden-moments.json, 스크린샷 e2e/out/*.png.
 *   실패가 하나라도 있으면 exit 1. 시작할 때 e2e/out을 통째로 지우고 새로 쓴다(--only로 일부만 돌려도 이전 결과는 사라진다).
 */
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  MiniLedger,
  OUT,
  PW_VERSION,
  ROOT,
  Scenario,
  ZWSP,
  boxes,
  chooseSense,
  chromium,
  createRoom,
  axNodes,
  dropConnection,
  expectPockets,
  fakeError,
  focusDesc,
  focusLost,
  heapCount,
  inViewport,
  isSendCmd,
  joinByLink,
  mmssToSec,
  tabTo,
  mustPoll,
  noHorizontalScroll,
  normMoved,
  pollUntil,
  press,
  readLog,
  readPockets,
  readSpyInit,
  roomIdOf,
  sameJson,
  sendCmds,
  sendResults,
  sendText,
  setupRoom,
  sleep,
  sortedMoves,
  startBoth,
  startHarness,
} from './lib.mjs';

const args = process.argv.slice(2);
const noBuild = args.includes('--no-build');
const onlyArg = args.find((a) => a.startsWith('--only='));
const ONLY = onlyArg
  ? new Set(
      onlyArg
        .slice('--only='.length)
        .split(',')
        .map((x) => x.trim().toUpperCase())
        .filter(Boolean),
    )
  : null;
const T0 = Date.now();
const GLOBAL_BUDGET_MS = 14 * 60 * 1000;

const GOLDEN = { generatedAt: null, dictVersion: null, note: '', cards: [] };

const fmtMoves = (moves) => (moves ?? []).map((m) => `${m.lexemeId}×${m.count}`).join(' · ') || '이동 없음';
const mv = (pairs) => pairs.map(([lexemeId, count]) => ({ lexemeId, count }));

async function forceSendAttempts(page) {
  const btn = page.locator('.send-btn');
  if (page.__touch) await btn.tap({ force: true, timeout: 2000 }).catch(() => {});
  await btn.click({ force: true, timeout: 2000 }).catch(() => {});
  await page.locator('#chat-input').press('Enter').catch(() => {});
}

async function endNow(P) {
  await press(P, P.locator('.chat-head').getByRole('button', { name: '지금 끝내기' }));
  const dlg = P.locator('dialog[open]');
  await dlg.waitFor();
  await press(P, dlg.getByRole('button', { name: '지금 끝내기' }));
}

/** 서버가 제한으로 닫을 때 쓰는 close 코드(1008 정책·프레임 홍수, 1009 메시지 너무 큼, 1013 연결 수 상한) */
const LIMIT_CLOSES = [1008, 1009, 1013];

async function consoleCheck(s, allow = null) {
  const errs = allow ? s.consoleErrors.filter((e) => !allow.test(e)) : s.consoleErrors;
  s.ok(errs.length === 0 && s.pageErrors.length === 0, '브라우저 콘솔 오류·페이지 예외 없음', [...s.pageErrors, ...errs].join(' | ') || undefined);
  // 이 시나리오의 모든 화면에서 서버가 먼저 닫은 연결 가운데 제한 끊김이 없어야 한다(정상 놀이는 프레임 홍수·maxPayload·ping 버킷에 닿지 않음)
  const all = s.pages.flatMap((p) => (p.__rec?.serverCloses ?? []).map((c) => `${p.__name}:${c.code}`));
  const limited = s.pages.flatMap((p) => (p.__rec?.serverCloses ?? []).filter((c) => LIMIT_CLOSES.includes(c.code)).map((c) => `${p.__name}:${c.code}`));
  s.ok(limited.length === 0, `서버가 제한(1008·1009·1013)으로 끊은 연결 0개(서버 쪽에서 닫힌 연결 ${all.length}개 — 시험이 일부러 끊은 것 포함, 코드 ${[...new Set(all.map((x) => x.split(':').pop()))].join('·') || '-'})`, limited.join(', ') || undefined);
}

// ===========================================================================
// E1 두 기기 한 판 + 기준 대화 여섯 단계(ARCHITECTURE 6장)
// ===========================================================================

function baselineSteps(alt) {
  return [
    { n: '①', seat: 'A', text: '저녁 먹었어?', moves: [['저녁', 1], ['먹다', 1]], table: { 저녁: [0, 2], 먹다: [0, 2] } },
    { n: '②', seat: 'B', text: '응, 방금 먹었어', moves: [['먹다', 1]], table: { 저녁: [0, 2], 먹다: [1, 1] } },
    { n: '③', seat: 'A', text: '조금만 더 기다려', moves: [['조금', 1], ['기다리다', 1]], table: { 조금: [0, 2], 기다리다: [0, 2] } },
    { n: '④', seat: 'B', text: '내가 얼마나 더 기다려야 해?', moves: [['기다리다', 1]], table: { 기다리다: [1, 1], 조금: [0, 2] }, moreCheck: true },
    { n: '⑤', seat: 'A', text: '미안해', moves: [['미안', 1]], table: { 미안: [0, 2] } },
    alt
      ? { n: '⑤대안', seat: 'B', text: '다 알아. 이리 와', moves: [['다', 1], ['알다', 1], ['오다', 1]], table: { 미안: [0, 2], 다: [2, 0], 알다: [2, 0], 오다: [2, 0] } }
      : { n: '⑤', seat: 'B', text: '아직도 뭐가 미안한지 몰라?', moves: [['아직', 1], ['미안', 1], ['모르다', 1]], table: { 미안: [1, 1], 아직: [2, 0], 모르다: [2, 0] } },
    { n: '⑥', seat: 'B', text: '사랑해', moves: [['사랑', 1]], table: { 사랑: [2, 0] }, sixBefore: true },
    { n: '⑥', seat: 'A', text: '사랑해, 진짜 사랑해', moves: [['사랑', 2]], table: { 사랑: [0, 2] } },
  ];
}

async function sixRejected(s, srv, A, B, roomId, tag) {
  const text = '사랑해, 진짜 사랑해';
  await A.locator('#chat-input').fill(text);
  const short = A.locator('.morph-row .st-short');
  await short.first().waitFor({ timeout: 3000 });
  const shortTexts = await short.allInnerTexts();
  const useTexts = await A.locator('.morph-row .st-use').allInnerTexts();
  s.ok(
    shortTexts.length === 1 && shortTexts[0].startsWith('✕') && shortTexts[0].includes('부족') && useTexts.length === 1 && useTexts[0].includes('1개 사용'),
    `${tag}⑥ A(사랑 1개) "${text}" → 첫째 '● 1개 사용', 둘째 '✕ 부족' 칩`,
    JSON.stringify({ shortTexts, useTexts }),
  );
  const btn = A.locator('.send-btn');
  s.ok(await btn.isDisabled(), `${tag}⑥ 보내기 버튼 비활성(보낼 수 없음)`);
  const prev = await A.locator('#chat-preview').innerText();
  s.ok(prev.includes('모자라요') && prev.includes('사랑(필요 2 · 있음 1)'), `${tag}⑥ 미리보기: "${prev}"`, prev);
  await s.shot(A, `${tag ? 'alt-' : ''}6-short-pixel7`);
  const snap = async () => ({ a: await A.locator('.msg').count(), b: await B.locator('.msg').count(), cmds: sendCmds(A).length, db: (await srv.room(roomId)).messageCount });
  const before = await snap();
  await forceSendAttempts(A);
  await sleep(700);
  const after = await snap();
  s.ok(sameJson(before, after), `${tag}⑥ 강제 탭·클릭·Enter 해도 메시지·send 명령 없음(양쪽 화면·서버)`, JSON.stringify({ before, after }));
  s.ok((await A.locator('#chat-input').inputValue()) === text, `${tag}⑥ 거절 뒤 초안 그대로`);
}

async function baseline(s, srv, A, B, roomId, alt, nLex) {
  const tag = alt ? '[대안 방] ' : '';
  const L = new MiniLedger();
  const sentTexts = [];
  for (const st of baselineSteps(alt)) {
    if (st.sixBefore) await sixRejected(s, srv, A, B, roomId, tag);
    const P = st.seat === 'A' ? A : B;
    const Q = P === A ? B : A;
    const partner = st.seat === 'A' ? '하람' : '서진';
    const exp = sortedMoves(mv(st.moves));
    const r = await sendText(P, Q, st.text);
    sentTexts.push(st.text);
    const accepted = r.response.outcome.status === 'accepted';
    s.ok(
      accepted && sameJson(sortedMoves(r.receipt.moves), exp),
      `${tag}${st.n} ${st.seat} "${st.text}" → 서버 수락, 영수증 ${fmtMoves(exp)}`,
      JSON.stringify(r.response.outcome),
    );
    if (!accepted) continue;
    const expPreview = `보내면 ${partner}에게: ${st.moves.map(([id, c]) => `${id} ${c}개`).join(' · ')}`;
    s.ok(
      r.previewText.startsWith(expPreview) && sameJson(sortedMoves(r.payload?.preview?.moves), sortedMoves(r.receipt.moves)),
      `${tag}${st.n} 보내기 전 미리보기 "${expPreview}" = 보낸 preview = 서버 영수증`,
      r.previewText,
    );
    const line = await Q.locator('.msg.theirs').last().locator('.msg-receipt').innerText();
    const expLine = `→ ${st.moves.map(([id, c]) => `${id} ${c}`).join(' · ')}`;
    s.ok(line === expLine, `${tag}${st.n} 받은 쪽 영수증 줄 "${expLine}"`, line);
    const afterOk = Object.entries(st.table)
      .filter(([id]) => r.receipt.after[id])
      .every(([id, [a, b]]) => r.receipt.after[id].A === a && r.receipt.after[id].B === b);
    s.ok(afterOk, `${tag}${st.n} 영수증 after 잔액 = 6장 표`, JSON.stringify(r.receipt.after));
    L.apply(st.seat, exp);
    await expectPockets(s, A, B, st.table, `${tag}${st.n} 뒤 6장 표`);
    const room = await srv.room(roomId);
    s.ok(sameJson(normMoved(room.moved), L.moved()), `${tag}${st.n} 뒤 서버 잔액(1:1 아닌 줄 전체) = 독립 계산`, JSON.stringify({ server: room.moved, expected: L.moved() }));
    if (st.moreCheck) {
      await A.locator('#chat-input').fill('더 기다려');
      const use = await A.locator('.morph-row .st-use').count();
      const shortN = await A.locator('.morph-row .st-short').count();
      const en = !(await A.locator('.send-btn').isDisabled());
      const pv = await A.locator('#chat-preview').innerText();
      s.ok(use === 1 && shortN === 0 && en && pv.startsWith('보내면 하람에게: 기다리다 1개'), `${tag}④ 뒤 A는 "더 기다려" 가능(● 1개 사용, 버튼 활성)`, pv);
      await A.locator('#chat-input').fill('');
    }
    if (st.sixBefore) {
      // A의 초안(거절됐던 문장)이 [사랑] 2개를 받은 뒤 보낼 수 있게 바뀐다
      await A.locator('#chat-input').fill('사랑해, 진짜 사랑해');
      const ok2 = await pollUntil(async () => (await A.locator('.morph-row .st-use').count()) === 2 && (await A.locator('.morph-row .st-short').count()) === 0 && !(await A.locator('.send-btn').isDisabled()), 3000);
      s.ok(ok2, `${tag}⑥ [사랑] 2개가 된 뒤 같은 초안은 '● 1개 사용' 2개, 버튼 활성`);
    }
  }
  const room = await srv.room(roomId);
  s.ok(room.balanceRows === nLex && room.messageCount === sentTexts.length, `${tag}서버: 잔액 행 ${room.balanceRows}개(사전 ${nLex}개), 메시지 ${room.messageCount}개`);
  const totalOk = Object.values(room.moved).every((b) => b.A + b.B === 2 && b.A >= 0 && b.B >= 0);
  s.ok(totalOk, `${tag}표제어별 합계 2, 음수 없음`);
  return sentTexts;
}

async function E1({ s, srv, dict }) {
  s.note('A = Pixel 7 세로(Android Chrome 에뮬레이션), B = iPad Pro 11 세로(뷰포트·UA·터치). 둘 다 Chromium — WebKit 아님, Chromium 에뮬레이션');
  const ctxA = await s.context('pixel7');
  const ctxB = await s.context('ipad');
  const A = await s.page(ctxA, 'A');
  const B = await s.page(ctxB, 'B');
  const r1 = await setupRoom(s, srv, A, B, { viaForm: true, card: 'apology-night', cardBy: 'A', label: '기준 방' });
  await s.shot(A, 'chat-start-pixel7');
  const texts1 = await baseline(s, srv, A, B, r1.roomId, false, dict.moving.length);
  await s.shot(A, 'baseline-end-pixel7');
  await s.shot(B, 'baseline-end-ipad');
  const r2 = await setupRoom(s, srv, A, B, { viaForm: false, card: 'free-talk', cardBy: 'B', label: '대안 방' });
  const texts2 = await baseline(s, srv, A, B, r2.roomId, true, dict.moving.length);
  // H9: 홈 문구가 실제 [지금 끝내기] 위치(대화 화면 위쪽 머리 줄)와 맞는가. 로비에는 그 버튼이 없다
  const endInHead = await A.locator('.chat-head').getByRole('button', { name: '지금 끝내기' }).count();
  await A.goto(`${srv.base}/#/`);
  const hint = await A.locator('.end-hint').innerText();
  await A.goto(`${srv.base}/#/room/${r2.roomId}`);
  await A.locator('.chat-layout').waitFor();
  const ctxL = await s.context('pixel7');
  const L = await s.page(ctxL, 'L-lobby');
  await createRoom(srv, L);
  const endInLobby = await L.getByRole('button', { name: '지금 끝내기' }).count();
  s.ok(
    endInHead === 1 && endInLobby === 0 && hint.includes('대화가 시작되면') && hint.includes('대화 화면 위쪽') && hint.includes('[지금 끝내기]'),
    `H9 홈 문구 "${hint}" — 대화 화면 머리 줄에 [지금 끝내기] ${endInHead}개, 로비에는 ${endInLobby}개`,
  );
  await ctxL.close();
  const log = (await srv.log()).lines.join('\n');
  const leaked = [...texts1, ...texts2].filter((t) => log.includes(t));
  s.ok(leaked.length === 0, `서버 로그에 메시지 본문 없음(로그 ${log.split('\n').length}줄 확인)`, leaked.join(' | '));
  await consoleCheck(s);
}

// ===========================================================================
// E2 IME 조합 · NFD 붙여넣기 · 제로폭 붙여넣기
// ===========================================================================

async function paste(page, sel, text) {
  await page.locator(sel).focus();
  try {
    await page.evaluate((t) => navigator.clipboard.writeText(t), text);
    await page.keyboard.press('ControlOrMeta+V');
    await sleep(100);
    if ((await page.locator(sel).inputValue()).length > 0) return '클립보드 + Ctrl+V(실제 붙여넣기)';
  } catch {
    // 아래 대체
  }
  await page.keyboard.insertText(text);
  return 'insertText(붙여넣기 대체)';
}

async function E2({ s, srv }) {
  s.note('A = 데스크톱 Chromium: CDP Input.imeSetComposition/insertText로 한국어 IME 조합을 흉내, 클립보드 권한으로 실제 Ctrl+V 붙여넣기. B = Pixel 7 세로');
  const ctxA = await s.context('desktop');
  await ctxA.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: srv.base });
  const ctxB = await s.context('pixel7');
  const A = await s.page(ctxA, 'A');
  const B = await s.page(ctxB, 'B');
  const { roomId } = await setupRoom(s, srv, A, B, {});
  const input = A.locator('#chat-input');
  const notice = A.locator('.composer .notice');

  // (1) 분해형(NFD) 붙여넣기
  const nfd = '사랑해'.normalize('NFD');
  s.ok(nfd !== '사랑해' && nfd.length === 7, `분해형 문자열 준비: 자모 ${nfd.length}개(완성형 3글자와 다름)`);
  await input.fill('');
  const how1 = await paste(A, '#chat-input', nfd);
  s.note(`붙여넣기 방법: ${how1}`);
  const v1 = await input.inputValue();
  s.ok(v1 === '사랑해' && v1.length === 3, `NFD 붙여넣기 → 입력칸이 완성형 "사랑해"(3글자)로 바뀜`, JSON.stringify([...v1].map((c) => c.codePointAt(0).toString(16))));
  s.ok((await notice.isVisible()) && (await notice.innerText()).includes('풀어 쓴 한글을 완성형 글자로 합쳤어요'), `안내: "${await notice.innerText().catch(() => '')}"`);
  const chips1 = await A.locator('.morph-row .st-use').allInnerTexts();
  const free1 = await A.locator('.morph-row .st-free').allInnerTexts();
  s.ok(chips1.length === 1 && chips1[0] === '● 사랑 1개 사용' && free1.length === 1 && free1[0].startsWith('○ 해'), `[사랑] 1개 표시: ${[...chips1, ...free1].join(' / ')}`);
  const r1 = await sendText(A, B, '사랑해(NFD)', { fill: false });
  s.ok(
    r1.response.outcome.status === 'accepted' && sameJson(sortedMoves(r1.receipt.moves), [{ lexemeId: '사랑', count: 1 }]) && sameJson(sortedMoves(r1.payload.preview.moves), sortedMoves(r1.receipt.moves)),
    `NFD: 미리보기 "${r1.previewText}" = 보낸 preview = 서버 영수증 ${fmtMoves(r1.receipt?.moves)}`,
  );
  s.ok(r1.payload.text === '사랑해' && (await B.locator('.msg.theirs .msg-text').last().innerText()) === '사랑해', 'NFD: 보낸 원문·받은 화면 모두 완성형 "사랑해"');
  await sendText(B, A, '사랑해');

  // (2) 제로폭 문자 끼운 붙여넣기
  const zw = `사${ZWSP}랑해`;
  await input.fill('');
  const how2 = await paste(A, '#chat-input', zw);
  s.note(`붙여넣기 방법: ${how2}`);
  const v2 = await input.inputValue();
  s.ok(v2 === '사랑해' && !v2.includes(ZWSP), '제로폭 붙여넣기 → 입력칸 "사랑해"(U+200B 없음)', JSON.stringify(v2));
  s.ok((await notice.isVisible()) && (await notice.innerText()).includes('보이지 않는 문자를 지웠어요'), `안내: "${await notice.innerText().catch(() => '')}"`);
  const chips2 = await A.locator('.morph-row .chip').allInnerTexts();
  const r2 = await sendText(A, B, '사랑해(제로폭)', { fill: false });
  s.ok(sameJson(chips2, r1.chips) && r2.previewText === r1.previewText, `제로폭: 칩·이동 미리보기가 NFD 때와 같음("${r2.previewText}")`, JSON.stringify({ chips2, chips1: r1.chips }));
  s.ok(
    r2.response.outcome.status === 'accepted' && sameJson(sortedMoves(r2.receipt.moves), sortedMoves(r1.receipt.moves)) && sameJson(sortedMoves(r2.payload.preview.moves), sortedMoves(r2.receipt.moves)),
    `제로폭: 서버 영수증 이동 ${fmtMoves(r2.receipt?.moves)} = 미리보기 = NFD 때`,
  );
  const shown = await B.locator('.msg.theirs .msg-text').last().evaluate((el) => el.textContent);
  s.ok(shown === '사랑해' && !shown.includes(ZWSP), '받은 화면 원문에도 제로폭 없음');

  // (3) IME 조합
  const cdp = await ctxA.newCDPSession(A);
  await input.fill('');
  await input.focus();
  const base = { msgs: await A.locator('.msg').count(), cmds: sendCmds(A).length };
  for (const t of ['ㄱ', '고', '곰', '고마', '고마워']) await cdp.send('Input.imeSetComposition', { text: t, selectionStart: t.length, selectionEnd: t.length });
  const flagOn = await A.locator('.ime-flag').isVisible();
  const pv = await A.locator('#chat-preview').innerText();
  const tentative = await A.locator('.morph-row .chip.tentative').count();
  s.ok(flagOn && (await A.locator('.ime-flag').innerText()) === '입력 중 · 참고용', "조합 중 '입력 중 · 참고용' 표시");
  s.ok(pv.startsWith('입력 중 · 참고용 — '), `조합 중 미리보기도 참고용: "${pv}"`);
  s.ok(tentative >= 1, `조합 중 칩 ${tentative}개는 참고용(tentative) 모양`);
  await s.shot(A, 'ime-composing-desktop');
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 229, nativeVirtualKeyCode: 229 });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 229, nativeVirtualKeyCode: 229 });
  await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
  await sleep(400);
  s.ok((await A.locator('.msg').count()) === base.msgs && sendCmds(A).length === base.cmds && (await A.locator('.ime-flag').isVisible()), '조합 중 Enter(keyCode 229, 13 모두)로 발송하지 않음');
  await cdp.send('Input.insertText', { text: '고마워' });
  await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
  await sleep(400);
  s.ok((await A.locator('.msg').count()) === base.msgs && sendCmds(A).length === base.cmds, '조합 확정 직후(120ms 안) Enter 로도 오발송 없음');
  const chips3 = await A.locator('.morph-row .chip').allInnerTexts();
  s.ok(
    (await A.locator('.ime-flag').isHidden()) && (await input.inputValue()) === '고마워' && (await A.locator('.morph-row .chip.tentative').count()) === 0 && chips3.length === 1 && chips3[0] === '● 고마워 1개 사용',
    `확정 뒤: 참고용 표시 사라짐, 칩 "${chips3.join(' / ')}"`,
  );
  const nRes = sendResults(A).length;
  const pv2 = await A.locator('#chat-preview').innerText();
  await input.press('Enter');
  const res = await mustPoll(() => sendResults(A)[nRes], 8000, 'IME 뒤 Enter 발송');
  const payload = sendCmds(A)[base.cmds]?.env?.payload;
  s.ok(
    res.response.outcome.status === 'accepted' && sameJson(sortedMoves(res.response.outcome.receipt.moves), [{ lexemeId: '고맙다', count: 1 }]) && sameJson(sortedMoves(payload?.preview?.moves), sortedMoves(res.response.outcome.receipt.moves)),
    `확정 뒤 Enter 로 발송: 미리보기 "${pv2}" = 서버 영수증 ${fmtMoves(res.response.outcome.receipt?.moves)}`,
  );
  await B.locator('.msg.theirs .msg-text', { hasText: '고마워' }).waitFor();
  s.ok(sendCmds(A).length === base.cmds + 1, 'IME 과정 전체에서 send 명령은 확정 뒤 Enter 한 번뿐');
  const room = await srv.room(roomId);
  s.ok(room.messageCount === 4 && room.commands.filter((c) => c.type === 'send').length === 4, `서버: 메시지 ${room.messageCount}개·send 명령 ${room.commands.filter((c) => c.type === 'send').length}개(오발송 없음)`);

  // (4) C14 조합 중에 [보내기] 버튼: iOS 처럼 버튼을 눌러도 입력칸 포커스·조합이 그대로인 경우(포커스를 옮기지 않는 click())
  await input.fill('');
  await input.focus();
  for (const t of ['ㅁ', '미', '미아', '미안', '미안해']) await cdp.send('Input.imeSetComposition', { text: t, selectionStart: t.length, selectionEnd: t.length });
  const composing = await A.locator('.ime-flag').isVisible();
  const nRes4 = sendResults(A).length;
  const nCmd4 = sendCmds(A).length;
  await A.evaluate(() => document.querySelector('.send-btn').click());
  const res4 = await mustPoll(() => sendResults(A)[nRes4], 8000, '조합 중 [보내기] 버튼');
  await sleep(400);
  const payload4 = sendCmds(A)[nCmd4]?.env?.payload;
  const after4 = await input.inputValue();
  s.ok(
    composing && res4.response.outcome.status === 'accepted' && payload4?.text === '미안해' && after4 === '' && (await A.locator('.ime-flag').isHidden()) && sendCmds(A).length === nCmd4 + 1,
    `C14 조합 중 [보내기] → 먼저 조합 확정(입력칸 놓기) 뒤 "미안해" 한 번 보냄, 보낸 뒤 입력칸 "${after4}"(조합 글자가 다시 들어오지 않음)`,
  );

  // (5) C14 늦은 재입력 막기: 손가락(터치)으로 조합 중 [보내기] → 보낸 뒤 포커스 없는 입력칸에 방금 조합 글자가 그대로 다시 들어오면 지운다
  //     (실제 iOS IME의 늦은 재입력은 이 환경에서 만들 수 없어, 그 입력 사건을 합성해 넣는다)
  const touchSendComposing = async (steps) => {
    await input.fill('');
    await input.focus();
    for (const t of steps) await cdp.send('Input.imeSetComposition', { text: t, selectionStart: t.length, selectionEnd: t.length });
    const nRes = sendResults(A).length;
    const nCmd = sendCmds(A).length;
    await A.evaluate(() => {
      const b = document.querySelector('.send-btn');
      b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }));
      b.click();
    });
    const res = await mustPoll(() => sendResults(A)[nRes], 8000, '터치 [보내기](조합 중)');
    await sleep(250);
    return { ok: res.response.outcome.status === 'accepted' && sendCmds(A).length === nCmd + 1, text: sendCmds(A)[nCmd]?.env?.payload?.text };
  };
  const r5a = await touchSendComposing(['ㅇ', '으', '응']);
  // 사람이 입력칸을 다시 눌러 같은 글자를 바로 치면(포커스 있음) 건드리지 않는다
  await input.focus();
  await A.keyboard.type('응');
  await sleep(150);
  const typed5 = await input.inputValue();
  const r5b = await touchSendComposing(['ㄱ', '그', '그래']);
  const ghost = await A.evaluate(() => {
    const t = document.querySelector('#chat-input');
    const focusedBefore = document.activeElement === t;
    t.value = '그래';
    t.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertCompositionText', data: '그래' }));
    return { focusedBefore, after: t.value };
  });
  s.ok(
    r5a.ok && r5a.text === '응' && typed5 === '응',
    `C14 터치로 "응"을 보낸 직후 입력칸을 다시 눌러 같은 글자를 치면 그대로 둠("${typed5}")`,
  );
  s.ok(
    r5b.ok && r5b.text === '그래' && !ghost.focusedBefore && ghost.after === '',
    `C14 터치로 "그래"를 보낸 뒤(입력칸 포커스 없음) 같은 조합 글자 재입력(합성 input) → 지움("${ghost.after}"), 보낸 명령 1번`,
  );

  // (6) C14 입력칸을 놓아도 조합 끝 사건이 오지 않는 브라우저(합성 compositionstart만): 막혀 있지 않고 보낸다
  await input.fill('네');
  await A.evaluate(() => document.querySelector('#chat-input').dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' })));
  const nRes6 = sendResults(A).length;
  await A.evaluate(() => document.querySelector('.send-btn').click());
  const res6 = await mustPoll(() => sendResults(A)[nRes6], 8000, 'compositionend 없는 [보내기]');
  await sleep(300);
  s.ok(
    res6.response.outcome.status === 'accepted' && (await input.inputValue()) === '' && (await A.locator('.ime-flag').isHidden()),
    'C14 입력칸을 놓았는데 조합 끝 사건이 없으면 조합이 끝난 것으로 보고 "네"를 보냄(계속 "확정한 뒤 다시 눌러 주세요"로 막히지 않음)',
  );
  await consoleCheck(s);
}

// ===========================================================================
// E3 휴대폰 자동완성 흉내(단어 단위 대치) → 데스크톱과 같은 원장
// ===========================================================================

async function E3({ s, srv }) {
  s.note('A = Pixel 7 세로: (1) Gboard식 — 조합 중 "기다"를 추천어 "기다려"로 확정(CDP imeSetComposition → insertText), (2) 확정된 낱말 선택 후 insertText로 대치. 비교: 데스크톱에서 같은 문장을 그대로 입력');
  const ctxA = await s.context('pixel7');
  const ctxB = await s.context('desktop');
  const A = await s.page(ctxA, 'A-mobile');
  const B = await s.page(ctxB, 'B');
  const X = await setupRoom(s, srv, A, B, { label: '휴대폰 방' });
  const input = A.locator('#chat-input');
  const cdp = await ctxA.newCDPSession(A);
  await press(A, input);
  await A.keyboard.insertText('조금만 더 ');
  await cdp.send('Input.imeSetComposition', { text: '기다', selectionStart: 2, selectionEnd: 2 });
  const errs = await A.locator('.morph-row .st-error').allInnerTexts();
  s.ok(errs.some((t) => t.includes('기다') && t.includes('수정 필요')) && (await A.locator('.ime-flag').isVisible()), `조합 중 "기다" → '! 기다 수정 필요'(참고용): ${errs.join(' / ')}`);
  await cdp.send('Input.insertText', { text: '기다려' });
  await sleep(150);
  const v1 = await input.inputValue();
  const pv1 = await A.locator('#chat-preview').innerText();
  s.ok(
    v1 === '조금만 더 기다려' && (await A.locator('.morph-row .st-error').count()) === 0 && (await A.locator('.morph-row .st-use').count()) === 2 && pv1.startsWith('보내면 하람에게: 조금 1개 · 기다리다 1개'),
    `추천어 확정(조합 대치) → 분석·미리보기 갱신: "${pv1}"`,
  );
  await input.fill('조금만 더 기다');
  s.ok((await A.locator('.morph-row .st-error').count()) === 1 && (await A.locator('.send-btn').isDisabled()), '확정된 "기다"는 수정 필요, 버튼 비활성');
  await A.evaluate(() => {
    const ta = document.querySelector('#chat-input');
    ta.focus();
    ta.setSelectionRange(ta.value.length - 2, ta.value.length);
  });
  await A.keyboard.insertText('기다려 ');
  const v2 = await input.inputValue();
  const pv2 = await A.locator('#chat-preview').innerText();
  s.ok(v2 === '조금만 더 기다려 ' && pv2.startsWith('보내면 하람에게: 조금 1개 · 기다리다 1개') && !(await A.locator('.send-btn').isDisabled()), `낱말 대치(선택 + insertText "기다려 ") → 분석 갱신: "${pv2}"`, JSON.stringify(v2));
  await s.shot(A, 'autocomplete-pixel7');
  const rx = await sendText(A, B, '조금만 더 기다려', { fill: false });
  const tx = await B.locator('.msg.theirs .msg-text').last().innerText();
  // 데스크톱 방
  const ctxD = await s.context('desktop');
  const D = await s.page(ctxD, 'A-desktop');
  const B2 = await s.page(ctxB, 'B2');
  const Y = await setupRoom(s, srv, D, B2, { label: '데스크톱 방' });
  const ry = await sendText(D, B2, '조금만 더 기다려');
  const ty = await B2.locator('.msg.theirs .msg-text').last().innerText();
  s.ok(rx.response.outcome.status === 'accepted' && ry.response.outcome.status === 'accepted', '두 방 모두 서버 수락');
  s.ok(sameJson(sortedMoves(rx.receipt.moves), sortedMoves(ry.receipt.moves)) && sameJson(rx.receipt.after, ry.receipt.after), `영수증 이동·잔액 같음: ${fmtMoves(rx.receipt.moves)}`, JSON.stringify({ rx: rx.receipt, ry: ry.receipt }));
  s.ok(tx === ty && tx === '조금만 더 기다려', `저장된 원문(canonical) 같음: "${tx}"`);
  const sx = await srv.room(X.roomId);
  const sy = await srv.room(Y.roomId);
  const strip = (rows) => rows.map((r) => ({ lexeme_id: r.lexeme_id, count: r.count, from: r.from_seat, to: r.to_seat, dict: r.dict_version }));
  s.ok(sameJson(strip(sx.ledger), strip(sy.ledger)) && sameJson(normMoved(sx.moved), normMoved(sy.moved)), `서버 원장 행·잔액 같음(휴대폰 ${sx.ledger.length}행 = 데스크톱 ${sy.ledger.length}행)`, JSON.stringify({ x: strip(sx.ledger), y: strip(sy.ledger) }));
  await consoleCheck(s);
}

// ===========================================================================
// E4 중복 탭 · 같은 좌석 두 탭 동시 발송
// ===========================================================================

async function E4({ s, srv }) {
  s.note(
    "A = Pixel 7 세로(touchscreen.tap), B = 데스크톱. 4b: 같은 컨텍스트 두 페이지(같은 좌석). 4c: BroadcastChannel 없는 브라우저 흉내 + 두 탭의 send 프레임을 붙잡았다가 함께 서버로. 4c': 상대 좌석과 동시 발송. 4d: 브라우저 시계(context.clock)로 다른 탭 잠금 시간 제한 확인",
  );
  const ctxA = await s.context('pixel7');
  const ctxB = await s.context('desktop');
  const A = await s.page(ctxA, 'A');
  const B = await s.page(ctxB, 'B');
  const { roomId } = await setupRoom(s, srv, A, B, {});

  // 4a 빠른 3번 탭
  await A.locator('#chat-input').fill('저녁 먹었어?');
  await mustPoll(async () => !(await A.locator('.send-btn').isDisabled()), 3000, '버튼 활성');
  const box = await A.locator('.send-btn').boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const c0 = sendCmds(A).length;
  await A.touchscreen.tap(x, y);
  await A.touchscreen.tap(x, y);
  await A.touchscreen.tap(x, y);
  await A.locator('.msg.mine').first().waitFor();
  await B.locator('.msg.theirs').first().waitFor();
  await sleep(800);
  const frames = sendCmds(A).slice(c0);
  s.ok(frames.length === 1, `보내기 버튼 빠르게 3번 탭 → send 명령 프레임 ${frames.length}개`, frames.map((f) => f.env.commandId).join(','));
  s.ok((await A.locator('.msg').count()) === 1 && (await B.locator('.msg').count()) === 1, '양쪽 화면 메시지 1개');
  let st = await srv.room(roomId);
  s.ok(
    st.messageCount === 1 && st.commands.filter((c) => c.type === 'send').length === 1 && st.ledger.length === 2 && sameJson(normMoved(st.moved), { 먹다: { A: 0, B: 2 }, 저녁: { A: 0, B: 2 } }),
    `서버: 메시지 1·send 명령 1·원장 2행, 저녁·먹다 0:2(차감 1번)`,
    JSON.stringify({ m: st.messageCount, moved: st.moved, ledger: st.ledger.length }),
  );
  await expectPockets(s, A, B, { 저녁: [0, 2], 먹다: [0, 2] }, '3번 탭 뒤');

  // 4b 같은 좌석 두 탭(BroadcastChannel 있음): 한 탭이 보내는 중이면 다른 탭은 막힌다
  const A2 = await s.page(ctxA, 'A2');
  await A2.goto(A.url());
  await A2.locator('.chat-layout').waitFor();
  s.ok((await A2.locator('.presence').innerText()).startsWith('하람'), '두 번째 탭도 같은 좌석(서진)으로 복귀');
  await A.locator('#chat-input').fill('조금만 더 기다려');
  await A2.locator('#chat-input').fill('미안해');
  let held = null;
  A.__rec.control.onClientMessage = (j, raw, conn) => {
    if (isSendCmd(j) && !held) {
      held = () => conn.srv.send(raw);
      return 'handled';
    }
    return undefined;
  };
  await press(A, A.locator('.send-btn'));
  await mustPoll(() => held, 3000, '탭1 send 프레임 붙잡음');
  const blocked = await pollUntil(async () => (await A2.locator('#chat-preview').innerText()).includes('다른 탭에서 보내는 중이에요') && (await A2.locator('.send-btn').isDisabled()), 3000);
  s.ok(blocked, "탭1이 보내는 중 → 탭2 버튼 비활성 + '다른 탭에서 보내는 중이에요'", await A2.locator('#chat-preview').innerText());
  await s.shot(A2, '4b-other-tab-pending-pixel7');
  const a2c = sendCmds(A2).length;
  await forceSendAttempts(A2);
  await sleep(300);
  s.ok(sendCmds(A2).length === a2c, '그동안 탭2에서 강제 탭·Enter 해도 send 명령 없음');
  A.__rec.control.onClientMessage = null;
  held();
  await A.locator('.msg.mine').nth(1).waitFor();
  const unblocked = await pollUntil(async () => !(await A2.locator('.send-btn').isDisabled()), 4000);
  s.ok(unblocked && (await A2.locator('#chat-input').inputValue()) === '미안해', '탭1 수락 뒤 탭2 초안 "미안해" 그대로, 다시 보낼 수 있음');
  st = await srv.room(roomId);
  s.ok(st.messageCount === 2, `서버 메시지 ${st.messageCount}개(탭1만 수락)`);
  await A2.close();

  // 4c BroadcastChannel 없는 두 탭이 같은 버전에서 동시에 보냄 → 서버가 하나만 수락
  const state = await ctxA.storageState();
  const ctxC = await s.context('pixel7', { storageState: state });
  await ctxC.addInitScript(() => {
    try {
      delete window.BroadcastChannel;
    } catch {
      // 무시
    }
    window.BroadcastChannel = undefined;
  });
  const C1 = await s.page(ctxC, 'C1');
  const C2 = await s.page(ctxC, 'C2');
  await C1.goto(`${srv.base}/#/room/${roomId}`);
  await C2.goto(`${srv.base}/#/room/${roomId}`);
  await C1.locator('.chat-layout').waitFor();
  await C2.locator('.chat-layout').waitFor();
  await C1.locator('#chat-input').fill('고마워');
  await C2.locator('#chat-input').fill('사랑해');
  await mustPoll(async () => !(await C1.locator('.send-btn').isDisabled()) && !(await C2.locator('.send-btn').isDisabled()), 3000, '두 탭 버튼 활성');
  const gate = [];
  const hold = (name) => (j, raw, conn) => {
    if (isSendCmd(j)) {
      gate.push({ name, go: () => conn.srv.send(raw), v: j.env.expectedVersion });
      return 'handled';
    }
    return undefined;
  };
  C1.__rec.control.onClientMessage = hold('C1');
  C2.__rec.control.onClientMessage = hold('C2');
  await Promise.all([press(C1, C1.locator('.send-btn')), press(C2, C2.locator('.send-btn'))]);
  await mustPoll(() => gate.length >= 2, 3000, '두 탭 send 프레임 모두 붙잡음');
  C1.__rec.control.onClientMessage = null;
  C2.__rec.control.onClientMessage = null;
  s.ok(gate[0].v === gate[1].v, `두 탭이 같은 expectedVersion(${gate[0].v})으로 보냄`);
  gate.find((g) => g.name === 'C1').go();
  await sleep(150);
  gate.find((g) => g.name === 'C2').go();
  const r1 = await mustPoll(() => sendResults(C1)[0], 5000, 'C1 결과');
  const r2 = await mustPoll(() => sendResults(C2)[0], 5000, 'C2 결과');
  s.ok(
    r1.response.outcome.status === 'accepted' && r2.response.outcome.status === 'rejected' && r2.response.outcome.code === 'STALE_VERSION',
    `하나만 수락(C1 ${r1.response.outcome.status}), 다른 쪽 거절(C2 ${r2.response.outcome.code})`,
  );
  const issue = await mustPoll(async () => (await C2.locator('.issue').isVisible()) && (await C2.locator('.issue').innerText()), 3000, 'C2 안내');
  const staleMsg = r2.response.outcome.message ?? '';
  s.ok(
    issue.includes('다른 탭에서 먼저 보냈어요. 바뀐 주머니로 다시 확인해 주세요.') && !issue.includes('상대가 먼저') && (!staleMsg || !issue.includes(staleMsg)),
    `진 탭 안내(같은 좌석의 다른 탭이 먼저 보냄 → '다른 탭에서'): "${issue}" — 서버 문구("${staleMsg}")는 덧붙이지 않음`,
  );
  s.ok((await C2.locator('#chat-input').inputValue()) === '사랑해' && (await C1.locator('#chat-input').inputValue()) === '', '진 탭 초안 "사랑해" 유지, 이긴 탭 초안은 비움');
  await s.shot(C2, '4c-stale-pixel7');
  const r3 = await sendText(C2, B, '사랑해', { fill: false });
  s.ok(r3.response.outcome.status === 'accepted', '진 탭이 바뀐 상태를 보고 다시 누르면 수락');
  st = await srv.room(roomId);
  const sends = st.commands.filter((c) => c.type === 'send');
  s.ok(
    st.messageCount === 4 && sends.filter((c) => c.status === 'accepted').length === 4 && sends.filter((c) => c.code === 'STALE_VERSION').length === 1,
    `서버: 메시지 ${st.messageCount}개, send 수락 ${sends.filter((c) => c.status === 'accepted').length}·STALE_VERSION ${sends.filter((c) => c.code === 'STALE_VERSION').length}`,
  );

  // 4c' 상대(다른 좌석)가 먼저 보내 STALE_VERSION → 지금 문구 '상대가 먼저 보냈어요'
  await C1.locator('#chat-input').fill('이리 와');
  await B.locator('#chat-input').fill('고마워');
  await mustPoll(async () => !(await C1.locator('.send-btn').isDisabled()) && !(await B.locator('.send-btn').isDisabled()), 3000, 'C1·B 버튼 활성');
  const gate2 = [];
  const hold2 = (name) => (j, raw, conn) => {
    if (isSendCmd(j)) {
      gate2.push({ name, go: () => conn.srv.send(raw) });
      return 'handled';
    }
    return undefined;
  };
  C1.__rec.control.onClientMessage = hold2('C1');
  B.__rec.control.onClientMessage = hold2('B');
  const nC1 = sendResults(C1).length;
  const nB = sendResults(B).length;
  await Promise.all([press(C1, C1.locator('.send-btn')), press(B, B.locator('.send-btn'))]);
  await mustPoll(() => gate2.length >= 2, 3000, 'C1·B send 프레임 붙잡음');
  C1.__rec.control.onClientMessage = null;
  B.__rec.control.onClientMessage = null;
  gate2.find((g) => g.name === 'B').go();
  await mustPoll(() => sendResults(B)[nB], 5000, 'B 결과');
  gate2.find((g) => g.name === 'C1').go();
  const rc = await mustPoll(() => sendResults(C1)[nC1], 5000, 'C1 결과');
  const issue2 = await mustPoll(async () => (await C1.locator('.issue').isVisible()) && (await C1.locator('.issue').innerText()), 3000, 'C1 안내');
  s.ok(
    rc.response.outcome.code === 'STALE_VERSION' && issue2.includes('상대가 먼저 보냈어요') && !issue2.includes('다른 탭에서'),
    `상대(하람)가 먼저 보내 진 탭 안내 → '상대가 먼저 보냈어요': "${issue2}"`,
  );
  await C1.locator('#chat-input').fill('');

  // 4d 같은 좌석 다른 탭의 '보내는 중' 잠금이 스스로 풀린다(F1 수정 확인)
  //  (i) 보내던 탭이 열린 채 응답을 못 받음 → 20초(OTHER_TAB_TIMEOUT_MS) 뒤 입력 없이 버튼 활성
  //  (ii) 보내던 탭이 응답 전에 닫힘 → 늦어도 20초 안에 풀림
  const ctxD = await s.context('pixel7', { storageState: state });
  await ctxD.clock.install();
  const D1 = await s.page(ctxD, 'D1');
  const D2 = await s.page(ctxD, 'D2');
  await D1.goto(`${srv.base}/#/room/${roomId}`);
  await D2.goto(`${srv.base}/#/room/${roomId}`);
  await D1.locator('.chat-layout').waitFor();
  await D2.locator('.chat-layout').waitFor();
  await D1.locator('#chat-input').fill('미안해');
  await D2.locator('#chat-input').fill('미안해');
  await mustPoll(async () => !(await D1.locator('.send-btn').isDisabled()), 3000, 'D1 버튼 활성');
  D1.__rec.control.onClientMessage = (j) => (isSendCmd(j) ? 'handled' : undefined); // 응답이 오지 않는 채로
  await press(D1, D1.locator('.send-btn'));
  const locked = async (P) => (await P.locator('.send-btn').isDisabled()) && (await P.locator('#chat-preview').innerText()).includes('다른 탭에서 보내는 중이에요');
  const lockOn = await pollUntil(() => locked(D2), 3000);
  s.ok(!!lockOn, "4d(i) 탭1이 응답 없이 보내는 중 → 탭2 '다른 탭에서 보내는 중이에요', 버튼 비활성");
  await ctxD.clock.fastForward(19_000);
  await sleep(300);
  s.ok(await locked(D2), '4d(i) 19초 뒤에도 잠금 유지(시간 제한 20초 전)');
  await ctxD.clock.fastForward(1_500);
  const freed = await pollUntil(async () => !(await locked(D2)) && !(await D2.locator('.send-btn').isDisabled()), 3000);
  const draftSame = (await D2.locator('#chat-input').inputValue()) === '미안해';
  s.ok(!!freed && draftSame, '4d(i) 20초가 지나면 입력칸을 건드리지 않아도 탭2 버튼이 스스로 활성(초안 그대로)', await D2.locator('#chat-preview').innerText());
  STUCK_LOCK.observed = !freed;
  // (ii) 새 탭 D3 이 보내는 중에 닫힘
  await D2.locator('#chat-input').fill('');
  const D3 = await s.page(ctxD, 'D3');
  await D3.goto(`${srv.base}/#/room/${roomId}`);
  await D3.locator('.chat-layout').waitFor();
  await D3.locator('#chat-input').fill('고마워');
  await mustPoll(async () => !(await D3.locator('.send-btn').isDisabled()), 3000, 'D3 버튼 활성');
  await D2.locator('#chat-input').fill('고마워');
  D3.__rec.control.onClientMessage = (j) => (isSendCmd(j) ? 'handled' : undefined);
  await press(D3, D3.locator('.send-btn'));
  s.ok(!!(await pollUntil(() => locked(D2), 3000)), '4d(ii) 탭3이 보내는 중 → 탭2 잠금');
  await D3.close();
  const quick = await pollUntil(async () => !(await locked(D2)), 1500);
  let how = '닫히는 순간(pagehide 알림)';
  if (!quick) {
    await ctxD.clock.fastForward(20_500);
    how = '시간 제한(20초)';
  }
  const freed2 = await pollUntil(async () => !(await D2.locator('.send-btn').isDisabled()), 3000);
  s.ok(!!freed2, `4d(ii) 보내던 탭이 닫히면 탭2 잠금이 풀림 — ${how}`);
  const r4 = await sendText(D2, B, '고마워', { fill: false });
  s.ok(r4.response.outcome.status === 'accepted', '4d 풀린 탭2에서 보내기 수락');
  await consoleCheck(s);
}

const STUCK_LOCK = { observed: null };

// ===========================================================================
// E5 연결 복귀
// ===========================================================================

async function E5({ s, srv }) {
  s.note('A = Pixel 7 세로(page.routeWebSocket으로 send 직후 소켓을 끊고, 1.2초 동안 재연결을 거절), B = iPad Pro 11 세로');
  const ctxA = await s.context('pixel7');
  const ctxB = await s.context('ipad');
  const A = await s.page(ctxA, 'A');
  const B = await s.page(ctxB, 'B');
  const { roomId } = await setupRoom(s, srv, A, B, {});
  let dropped = false;
  A.__rec.control.onClientMessage = (j, raw, conn) => {
    if (isSendCmd(j) && !dropped) {
      dropped = true;
      conn.srv.send(raw); // 서버에는 도착한다
      A.__rec.control.refuse = true;
      dropConnection(A); // 응답이 오기 전에 끊는다
      return 'handled';
    }
    return undefined;
  };
  await A.locator('#chat-input').fill('저녁 먹었어?');
  await press(A, A.locator('.send-btn'));
  await mustPoll(() => dropped, 3000, 'send 직후 끊기');
  const banner = await pollUntil(async () => !(await A.locator('.conn-banner').isHidden()) && (await A.locator('.conn-banner').innerText()), 3000);
  s.ok(!!banner && banner.includes('연결'), `끊김 안내: "${banner}"`);
  const pending = await A.locator('.send-btn').innerText();
  s.ok(pending.includes('보내는 중'), `끊긴 동안 버튼 "${pending}"(중복 탭 막음)`);
  await s.shot(A, 'disconnected-pixel7');
  const off = await pollUntil(async () => (await B.locator('.presence').innerText()).includes('연결 끊김'), 4000);
  s.ok(off, 'B 화면: "서진 ✕ 연결 끊김"');
  const st0 = await srv.room(roomId);
  s.ok(st0.messageCount === 1, '서버는 끊기기 전 도착한 명령을 이미 처리(메시지 1)');
  await sleep(1200);
  A.__rec.control.refuse = false;
  await A.locator('.msg.mine').first().waitFor({ timeout: 15000 });
  await sleep(300);
  const ids = sendCmds(A).map((f) => f.env.commandId);
  s.ok(ids.length === 2 && ids[0] === ids[1], `재연결 뒤 같은 commandId 로 재전송: ${ids.join(', ')}`);
  const results = sendResults(A);
  s.ok(results.length === 1 && results[0].response.duplicate === true && results[0].response.outcome.status === 'accepted', '재전송 응답 = 저장된 결과(duplicate=true, accepted)');
  s.ok(A.__rec.refused >= 1 && A.__rec.conns.length >= 2, `재연결 시도 ${A.__rec.refused}번 거절 뒤 연결(소켓 ${A.__rec.conns.length}개)`);
  const st1 = await srv.room(roomId);
  s.ok(st1.messageCount === 1 && st1.commands.filter((c) => c.type === 'send').length === 1 && st1.ledger.length === 2, `영수증 1개: 서버 메시지 ${st1.messageCount}·send 명령 ${st1.commands.filter((c) => c.type === 'send').length}·원장 ${st1.ledger.length}행`);
  s.ok((await A.locator('.msg').count()) === 1 && (await B.locator('.msg').count()) === 1 && (await A.locator('#chat-input').inputValue()) === '', '양쪽 메시지 1개, A 초안 비움');
  const back = await pollUntil(async () => (await A.locator('.conn-banner').isHidden()) && (await B.locator('.presence').innerText()).includes('접속 중'), 5000);
  s.ok(back, '재연결 뒤 배너 사라짐, B 화면 "서진 ● 접속 중"');

  // 컨텍스트를 닫았다가 새 페이지로 #/room/ID 재방문
  const state = await ctxA.storageState();
  await ctxA.close();
  const off2 = await pollUntil(async () => (await B.locator('.presence').innerText()).includes('연결 끊김'), 4000);
  s.ok(off2, '휴대폰 컨텍스트를 닫음 → B 화면 "연결 끊김"');
  const ctxA2 = await s.context('pixel7', { storageState: state });
  const A2 = await s.page(ctxA2, 'A2');
  await A2.goto(`${srv.base}/#/room/${roomId}`);
  await A2.locator('.chat-layout').waitFor();
  const pres = await A2.locator('.presence').innerText();
  s.ok(pres.startsWith('하람') && (await A2.locator('.msg.mine .msg-text').first().innerText()) === '저녁 먹었어?', `storageState로 새 컨텍스트 → 같은 좌석(서진) 복귀, 내 메시지 보임 ("${pres}")`);
  const pk = await readPockets(A2, ['저녁', '먹다']);
  s.ok(pk.저녁.mine === 0 && pk.저녁.theirs === 2 && pk.먹다.mine === 0, '복귀한 화면의 주머니 저녁 0:2, 먹다 0:2');
  const on2 = await pollUntil(async () => (await B.locator('.presence').innerText()).includes('접속 중'), 5000);
  s.ok(on2, 'B 화면 "서진 ● 접속 중"');
  const r = await sendText(A2, B, '고마워');
  s.ok(r.response.outcome.status === 'accepted', '복귀한 좌석에서 보내기 수락');
  const ctxX = await s.context('pixel7');
  const X = await s.page(ctxX, 'X');
  await X.goto(`${srv.base}/#/room/${roomId}`);
  const noSeat = await pollUntil(() => X.getByRole('heading', { name: '이 기기에는 이 방의 좌석 정보가 없어요' }).isVisible(), 4000);
  s.ok(noSeat, '좌석 키가 없는 다른 기기는 방 주소만으로 좌석을 차지하지 못함');
  await consoleCheck(s);
}

// ===========================================================================
// E6 종료 직전 재접속 · 만료 · 24시간 삭제
// ===========================================================================

async function E6({ s, H }) {
  const srvT = await H.newServer();
  s.note(`시간 시나리오 전용 서버 #${srvT.id}(다른 방이 만료되지 않게). 서버 시계(하니스)와 브라우저 시계(context.clock.fastForward)를 같은 양만큼 앞당긴다`);
  const ctxA = await s.context('pixel7');
  await ctxA.clock.install();
  const ctxB = await s.context('ipad');
  await ctxB.clock.install();
  const A = await s.page(ctxA, 'A');
  const B = await s.page(ctxB, 'B');
  const { roomId } = await setupRoom(s, srvT, A, B, {});
  await sendText(A, B, '저녁 먹었어?');
  await sendText(B, A, '응, 방금 먹었어');
  const adv = async (ms) => {
    await srvT.advance(ms);
    await Promise.all([ctxA.clock.fastForward(ms), ctxB.clock.fastForward(ms)]);
  };
  const t0 = mmssToSec(await A.locator('.timer-num').innerText());
  s.ok(t0 >= 19 * 60 + 40 && t0 <= 20 * 60, `시작 직후 남은 시간 ${await A.locator('.timer-num').innerText()}(서버 기준 20분)`);
  await adv(19 * 60 * 1000);
  for (const [P, name] of [
    [A, 'A'],
    [B, 'B'],
  ]) {
    await P.locator('.lastcall:not([hidden])').waitFor({ timeout: 4000 });
    const t = await P.locator('.lastcall').innerText();
    s.ok(t.includes('1분 남았어요. 마지막 답장을 보내도 되고, 바로 끝내도 됩니다.'), `${name}: 시계 19분 앞당김 → 남은 1분 안내 "${t.split('\n')[0]}"`);
    const sec = mmssToSec(await P.locator('.timer-num').innerText());
    s.ok(sec > 30 && sec <= 60, `${name}: 남은 시간 ${await P.locator('.timer-num').innerText()}`);
  }
  await s.shot(A, 'lastcall-pixel7');
  await s.shot(B, 'lastcall-ipad');
  const r = await sendText(A, B, '고마워');
  s.ok(r.response.outcome.status === 'accepted' && (await A.locator('#chat-input').count()) === 1, '안내 중에도 보내기 수락(강제 없음)');

  // 끊었다가 다시 접속
  A.__rec.control.refuse = true;
  dropConnection(A);
  const off = await pollUntil(async () => (await B.locator('.presence').innerText()).includes('연결 끊김'), 4000);
  s.ok(off, '남은 1분에 A 연결 끊김 → B 화면 "연결 끊김"');
  await sleep(800);
  A.__rec.control.refuse = false;
  const back = await pollUntil(async () => (await A.locator('.conn-banner').isHidden()) && (await B.locator('.presence').innerText()).includes('접속 중'), 12000);
  s.ok(back, 'A 다시 접속(자동 복귀)');
  await sleep(300);
  const st = await srvT.room(roomId);
  const now = (await srvT.now()).now;
  const expLeft = Math.ceil((st.room.ends_at - now) / 1000);
  const shown = mmssToSec(await A.locator('.timer-num').innerText());
  s.ok(Math.abs(shown - expLeft) <= 3 && shown > 15, `재접속 뒤 남은 시간 유지: 화면 ${shown}초 · 서버 ${expLeft}초`);
  s.ok(await A.locator('.lastcall').isVisible(), '재접속 뒤에도 남은 1분 안내 유지');

  // 만료
  await adv(61 * 1000);
  for (const [P, name] of [
    [A, 'A'],
    [B, 'B'],
  ]) {
    const h = await pollUntil(() => P.getByRole('heading', { name: '대화가 끝났어요(시간 만료)' }).isVisible(), 6000);
    s.ok(h, `${name}: 시계 1분 더 → 서버가 닫음, '대화가 끝났어요(시간 만료)'`);
    s.ok((await P.locator('#chat-input').count()) === 0 && (await P.locator('textarea').count()) === 0 && (await P.locator('.msg-text').count()) === 0, `${name}: 이후 입력칸·원문 없음`);
    const rows = await P.locator('.receipt-table tbody tr[data-lex]').evaluateAll((trs) => trs.map((t) => t.dataset.lex));
    s.ok(['저녁', '먹다', '고맙다'].every((x) => rows.includes(x)), `${name}: 집계 영수증 줄 ${rows.join(', ')}`);
  }
  await s.shot(A, 'expired-pixel7', true);
  await s.shot(B, 'expired-ipad', true);
  const st2 = await srvT.room(roomId);
  s.ok(st2.room.phase === 'ended' && st2.room.end_reason === 'expired' && st2.messageCount === 0 && st2.ledger.length === 0, `서버: phase ended·expired, 원문 ${st2.messageCount}·원장 ${st2.ledger.length}행(즉시 삭제)`);
  // H8: 종료 화면의 대화 시작 시각·대화 시간 = 서버 기록
  const durSec = Math.round((Number(st2.room.ended_at) - Number(st2.room.started_at)) / 1000);
  const expDur = durSec >= 60 ? `${Math.floor(durSec / 60)}분 ${durSec % 60}초` : `${durSec}초`;
  const shownDur = await A.locator('.ended-when .duration').innerText();
  const shownStart = await A.locator('.ended-when .started-at').innerText();
  s.ok(shownDur === expDur && durSec >= 20 * 60 && shownStart.length > 5, `H8 종료 화면: 대화 시작 "${shownStart}", 대화 시간 "${shownDur}"(서버 started_at~ended_at ${durSec}초)`);

  // 24시간 뒤 삭제
  await srvT.advance(24 * 60 * 60 * 1000);
  await srvT.tick();
  for (const [P, name] of [
    [A, 'A'],
    [B, 'B'],
  ]) {
    const g = await pollUntil(() => P.getByRole('heading', { name: '방이 지워졌어요' }).isVisible(), 5000);
    s.ok(g, `${name}: 시계 24시간 → 방 삭제(gone) 화면 '방이 지워졌어요'`);
    const key = await P.evaluate((id) => localStorage.getItem(`wm:seat:${id}`), roomId);
    s.ok(key === null, `${name}: 이 기기의 좌석 키도 지움`);
  }
  await s.shot(A, 'gone-pixel7');
  const st3 = await srvT.room(roomId);
  s.ok(st3.exists === false, '서버: 방·영수증·명령 기록 삭제');
  await srvT.close();
  await consoleCheck(s);
}

// ===========================================================================
// E7 손 내밀기
// ===========================================================================

function soundSpy() {
  window.__sound = { audio: 0, play: 0, vibrate: 0, notification: 0 };
  for (const k of ['AudioContext', 'webkitAudioContext']) {
    const AC = window[k];
    if (typeof AC === 'function') {
      window[k] = class extends AC {
        constructor(...a) {
          super(...a);
          window.__sound.audio += 1;
        }
      };
    }
  }
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...a) {
    window.__sound.play += 1;
    return play.apply(this, a);
  };
  if (typeof navigator.vibrate === 'function') {
    const v = navigator.vibrate.bind(navigator);
    navigator.vibrate = (...a) => {
      window.__sound.vibrate += 1;
      return v(...a);
    };
  }
  if (typeof window.Notification === 'function') {
    const N = window.Notification;
    window.Notification = class extends N {
      constructor(...a) {
        super(...a);
        window.__sound.notification += 1;
      }
    };
  }
}

/** 서버가 보낸 것처럼 명령 거절 결과(cmdResult rejected)를 화면에 보낸다(서버로는 보내지 않음) */
function fakeRejected(conn, j, code, message) {
  const v = j.env.expectedVersion;
  conn.ws.send(
    JSON.stringify({
      t: 'cmdResult',
      reqId: j.reqId,
      response: { outcome: { commandId: j.env.commandId, type: j.env.type, status: 'rejected', code, message, versionAfter: v, at: Date.now() }, duplicate: false, version: v, view: null },
    }),
  );
}

async function E7({ s, srv }) {
  s.note('A = Pixel 7 세로, B = iPad Pro 11 세로. 소리·진동·알림 호출을 addInitScript로 감시. 낭독 기록 = 낭독 영역(aria-live·role=status) 안의 글 변경(e2e/lib.mjs readSpyInit)');
  const ctxA = await s.context('pixel7');
  const ctxB = await s.context('ipad');
  await ctxA.addInitScript(soundSpy);
  await ctxB.addInitScript(soundSpy);
  const A = await s.page(ctxA, 'A');
  const B = await s.page(ctxB, 'B');
  const { code, roomId } = await createRoom(srv, A);
  await joinByLink(srv, B, code);
  await A.locator('.seat-row').nth(1).getByText('● 들어옴').waitFor();
  s.ok(/^[A-HJ-NP-Z2-9]{6}$/.test(code), `A 방 만들기 → B 초대 링크로 입장(코드 ${code})`);

  // 낭독 중복 점검(로비): [링크 복사] 결과·명령 거절 안내는 스스로 읽히는 문단 하나로만 읽힌다(#live에 다시 쓰지 않음)
  await A.evaluate(readSpyInit);
  const copyBtn = A.getByRole('button', { name: '링크 복사' });
  await press(A, copyBtn);
  await pollUntil(async () => (await A.locator('.invite .hint[aria-live]').innerText()) || null, 3000);
  await sleep(200);
  await press(A, copyBtn);
  await sleep(400);
  const copyReads = await readLog(A, /복사/);
  s.ok(
    copyReads.length === 2 && copyReads.every((r) => r.region === '.hint'),
    `로비 [링크 복사] 두 번 → 낭독 ${copyReads.length}번(누를 때마다 한 번, 모두 안내 문단 — #live 중복 없음)`,
    JSON.stringify(copyReads),
  );
  let fakedReady = false;
  A.__rec.control.onClientMessage = (j, raw, conn) => {
    if (j && j.t === 'cmd' && j.env?.type === 'ready' && !fakedReady) {
      fakedReady = true;
      fakeRejected(conn, j, 'STALE_VERSION', '방 상태가 바뀌었어요.');
      return 'handled';
    }
    return undefined;
  };
  await A.evaluate(readSpyInit);
  await press(A, A.locator('.start-btn'));
  await mustPoll(async () => (await A.locator('.seats .form-status').innerText()).startsWith('!'), 4000, '로비 거절 안내');
  await sleep(400);
  A.__rec.control.onClientMessage = null;
  const rejReads = await readLog(A, /방 상태가 바뀌었어요/);
  s.ok(
    rejReads.length === 1 && rejReads[0].region === '.form-status',
    `로비 [시작] 거절(STALE_VERSION 흉내) → 안내 "${await A.locator('.seats .form-status').innerText()}" 낭독 ${rejReads.length}번(안내 문단만)`,
    JSON.stringify(rejReads),
  );
  await startBoth(A, B);
  s.ok(true, '둘 다 [시작] → 양쪽 대화 화면');

  const v0 = (await srv.room(roomId)).version;
  await A.evaluate(readSpyInit);
  await B.evaluate(readSpyInit);
  await press(A, A.getByRole('button', { name: '손 내밀기' }));
  const dlg = A.locator('dialog[open]');
  await dlg.waitFor();
  await dlg.locator('input[type="search"]').fill('미안');
  const item = dlg.locator('.lex-btn').filter({ has: A.locator('.lex-name', { hasText: /^미안$/ }) });
  await press(A, item.first());
  await A.locator('.signal.mine').waitFor();
  const mineText = await A.locator('.signal.mine').innerText();
  s.ok(mineText.includes('[미안]에 손을 내밀었어요') && mineText.includes('잔액은 움직이지 않아요'), `A: "${mineText.replace(/\s+/g, ' ')}"`);
  await B.locator('.signal.theirs').waitFor();
  const theirText = await B.locator('.signal.theirs').innerText();
  s.ok(theirText.includes('서진이 [미안]에 손을 내밀었어요'), `B 화면 표시: "${theirText.replace(/\s+/g, ' ')}"`);
  await sleep(400);
  const aSig = await readLog(A, /손을 내밀었어요/);
  const bSig = await readLog(B, /손을 내밀었어요/);
  s.ok(
    aSig.length === 1 && aSig[0].region === '#live' && bSig.length === 1 && bSig[0].region === '#live' && bSig[0].text.startsWith('서진이 [미안]에 손을 내밀었어요') && (await A.locator('.signals').getAttribute('aria-live')) === null,
    `낭독 중복 점검(대화): 손 내밀기는 A·B 모두 #live 한 번(A ${aSig.length}번, B ${bSig.length}번 — 손 내밀기 줄은 낭독 영역이 아님)`,
    JSON.stringify({ aSig, bSig }),
  );
  const snd = await B.evaluate(() => ({ ...window.__sound, media: document.querySelectorAll('audio, video').length }));
  s.ok(snd.audio === 0 && snd.play === 0 && snd.vibrate === 0 && snd.notification === 0 && snd.media === 0, '소리 없음: AudioContext·play·vibrate·Notification 호출 0, audio/video 요소 0', JSON.stringify(snd));
  await s.shot(A, 'signal-mine-pixel7');
  await s.shot(B, 'signal-theirs-ipad');
  await expectPockets(s, A, B, { 미안: [1, 1] }, '손 내밀기 뒤');
  let st = await srv.room(roomId);
  s.ok(Object.keys(st.moved).length === 0 && st.version === v0, `서버: 잔액 변화 없음, 방 버전 그대로(${st.version})`);
  // B가 무시하고 다른 말을 보냄
  const r = await sendText(B, A, '고마워');
  s.ok(r.response.outcome.status === 'accepted' && sameJson(sortedMoves(r.receipt.moves), [{ lexemeId: '고맙다', count: 1 }]), 'B가 무시하고 "고마워" → [고맙다]만 이동');
  await expectPockets(s, A, B, { 미안: [1, 1], 고맙다: [2, 0] }, 'B가 다른 말을 보낸 뒤 [미안] 이동 없음(강제 양도 없음)');
  // B 숨기기
  await press(B, B.locator('.signal.theirs').getByRole('button', { name: '숨기기' }));
  const hidden = await pollUntil(async () => (await B.locator('.signal.theirs').count()) === 0, 3000);
  await sleep(300);
  const bHide = await readLog(B, /숨겼어요/);
  s.ok(hidden && bHide.length === 1 && bHide[0].region === '#live', `B 숨기기 → B 화면에서 사라짐, 낭독 "${bHide[0]?.text}" ${bHide.length}번`);
  await sleep(500);
  s.ok(await A.locator('.signal.mine').isVisible(), 'A 화면에는 여전히 내 요청 표시(상대의 숨김은 드러나지 않음)');
  st = await srv.room(roomId);
  s.ok(st.signals.length === 1 && st.signals[0].seat === 'A' && st.signals[0].hidden === 1, '서버: A 손 내밀기 hidden=1');
  // A 거두기
  await press(A, A.locator('.signal.mine').getByRole('button', { name: '거두기' }));
  const gone = await pollUntil(async () => (await A.locator('.signal.mine').count()) === 0, 3000);
  await sleep(300);
  const aWd = await readLog(A, /거뒀어요/);
  s.ok(gone && (await B.locator('.signal.theirs').count()) === 0 && aWd.length === 1 && aWd[0].region === '#live', `A 거두기 → 양쪽 표시 없음, A 낭독 "${aWd[0]?.text}" ${aWd.length}번`);
  st = await srv.room(roomId);
  s.ok(st.signals.length === 0 && sameJson(normMoved(st.moved), { 고맙다: { A: 2, B: 0 } }) && st.version === v0 + 1, `서버: 손 내밀기 없음, 잔액은 [고맙다]만 변화, 방 버전 +1(보내기 한 번)뿐`);
  await expectPockets(s, A, B, { 미안: [1, 1] }, '모두 끝난 뒤 [미안]');
  const sigTotal = [(await readLog(A, /손을 내밀었어요/)).length, (await readLog(B, /손을 내밀었어요/)).length];
  s.ok(sigTotal[0] === 1 && sigTotal[1] === 1, `B가 보내기·숨기기, A가 거두기를 하는 동안 손 내밀기 줄을 다시 그려도 '손을 내밀었어요'를 다시 읽지 않음(A ${sigTotal[0]}번, B ${sigTotal[1]}번)`);
  // 명령 안내 줄(.action-status)은 낭독 영역이 아니고 #live로 한 번만 읽힌다(거절 흉내: SIGNAL_ACTIVE)
  A.__rec.control.onClientMessage = (j, raw, conn) => {
    if (j && j.t === 'cmd' && j.env?.type === 'signal') {
      fakeRejected(conn, j, 'SIGNAL_ACTIVE', '이미 손을 내밀었어요.');
      return 'handled';
    }
    return undefined;
  };
  await A.evaluate(readSpyInit);
  await press(A, A.getByRole('button', { name: '손 내밀기' }));
  await dlg.waitFor();
  await dlg.locator('input[type="search"]').fill('미안');
  await press(A, item.first());
  await A.locator('.action-status:not([hidden])').waitFor();
  await sleep(400);
  A.__rec.control.onClientMessage = null;
  const actText = await A.locator('.action-status').innerText();
  const actReads = await readLog(A, /먼저 거둔 뒤/);
  s.ok(
    actText.includes('먼저 거둔 뒤') && actReads.length === 1 && actReads[0].region === '#live' && (await A.locator('.action-status').getAttribute('aria-live')) === null,
    `명령 거절 안내 "${actText}" 낭독 ${actReads.length}번(#live만, 안내 줄은 낭독 영역 아님)`,
    JSON.stringify(actReads),
  );
  await consoleCheck(s);
}

// ===========================================================================
// E8 골든 대화(카드 3종) + 새 판
// ===========================================================================

async function rematchCheck(s, srv, A, B, card, oldRoomId, oldCode, nLex) {
  const tag = `[${card.id}] `;
  await endNow(A);
  await A.locator('.receipt-table').waitFor();
  await B.locator('.receipt-table').waitFor();
  s.ok(
    (await A.getByRole('heading', { name: '대화가 끝났어요(직접 종료)' }).count()) === 1 && (await B.locator('.msg-text').count()) === 0,
    `${tag}지금 끝내기(확인 1회) → 양쪽 집계 영수증, 원문 없음`,
  );
  await press(A, A.getByRole('button', { name: '새 판 열기' }));
  await A.locator('.big-code').waitFor();
  const newCode = (await A.locator('.big-code').innerText()).trim();
  const newRoomId = roomIdOf(A);
  s.ok(newCode !== oldCode && newRoomId !== oldRoomId, `${tag}A '새 판 열기' → 새 코드 ${newCode}`);
  await B.getByText(`상대가 새 판을 열었어요: 코드 ${newCode}`).waitFor();
  await press(B, B.locator('.rematch').getByRole('button', { name: '들어가기' }));
  await B.locator('.big-code').waitFor();
  s.ok((await B.locator('.big-code').innerText()).trim() === newCode, `${tag}B '상대가 새 판을 열었어요' → 들어가기 → 같은 로비`);
  await startBoth(A, B);
  s.ok(
    (await A.locator('.msg').count()) === 0 && (await B.locator('.msg').count()) === 0 && (await A.locator('.msg-list .empty').isVisible()),
    `${tag}2회차 대화 화면: 빈 이력('아직 메시지가 없어요')`,
  );
  const st = await srv.room(newRoomId);
  const old = await srv.room(oldRoomId);
  s.ok(
    st.messageCount === 0 && Object.keys(st.moved).length === 0 && st.balanceRows === nLex && st.room.card_id === card.id && old.room.rematch_code === newCode,
    `${tag}서버: 2회차 메시지 0, 모든 표제어 1:1(${st.balanceRows}행), 카드 유지, 옛 방에 새 판 코드 기록`,
  );
  const tbl = await A.evaluate(() => {
    const out = [];
    for (const td of document.querySelectorAll('.pocket-table td[data-pocket]')) out.push(Number((td.textContent.match(/\d+/) || ['-1'])[0]));
    return out;
  });
  s.ok(tbl.length === nLex * 2 && tbl.every((n) => n === 1), `${tag}2회차 A 화면 전체 주머니 표 ${tbl.length / 2}개 낱말 모두 1:1`);
}

async function E8({ s, srv, dict }) {
  s.note('A = Pixel 7 세로, B = iPad Pro 11 세로. 각 카드 새 방, 골든 턴을 화면 입력(fill)·뜻 선택 버튼·보내기 탭으로');
  GOLDEN.generatedAt = new Date().toISOString();
  GOLDEN.dictVersion = dict.version;
  GOLDEN.note = 'E2E(화면 입력 → 서버 영수증). giveup = 단어가 부족해 그 문장을 포기한 순간(보내기 불가·초안 남음), rephrase = 다른 낱말로 바꿔 써서 수락된 순간.';
  const ctxA = await s.context('pixel7');
  const ctxB = await s.context('ipad');
  const A = await s.page(ctxA, 'A');
  const B = await s.page(ctxB, 'B');
  for (const card of dict.cards) {
    const tag = `[${card.id}] `;
    const { roomId, code } = await setupRoom(s, srv, A, B, { card: card.id, cardBy: 'A', label: card.id });
    const L = new MiniLedger();
    let accepted = 0;
    const moments = [];
    const turns = [];
    for (const [i, t] of card.golden.entries()) {
      const P = t.seat === 'A' ? A : B;
      const Q = P === A ? B : A;
      const label = `${tag}#${i + 1} ${t.seat} "${t.text}"`;
      if (t.expectReject) {
        await P.locator('#chat-input').fill(t.text);
        for (const c of t.choices ?? []) await chooseSense(P, c.surface, c.lexemeId);
        await sleep(50);
        const disabled = await P.locator('.send-btn').isDisabled();
        const shortChips = await P.locator('.morph-row .st-short').allInnerTexts();
        const preview = await P.locator('#chat-preview').innerText();
        const nCmd = sendCmds(P).length;
        const nP = await P.locator('.msg').count();
        const nQ = await Q.locator('.msg').count();
        await forceSendAttempts(P);
        await sleep(500);
        const sent = sendCmds(P).length - nCmd;
        let serverCode = null;
        let issue = null;
        if (sent > 0) {
          const id = sendCmds(P)[nCmd].env.commandId;
          const res = await pollUntil(() => sendResults(P).find((x) => x.response.outcome.commandId === id), 5000);
          serverCode = res?.response?.outcome?.code ?? null;
          issue = (await P.locator('.issue').innerText().catch(() => null)) || null;
        }
        const draft = await P.locator('#chat-input').inputValue();
        const noMsg = (await P.locator('.msg').count()) === nP && (await Q.locator('.msg').count()) === nQ;
        const how = disabled && sent === 0 ? '버튼 비활성, 강제 탭·Enter에도 명령 없음' : `서버 거절 ${serverCode}`;
        s.ok(((disabled && sent === 0) || serverCode === t.expectReject) && noMsg, `${label} → 보낼 수 없음(${how}), 메시지 없음${t.moment ? ` [${t.moment}]` : ''}`);
        s.ok(draft === t.text, `${label} 거절 뒤 초안 남음`, draft);
        if (t.expectReject === 'INSUFFICIENT') s.ok(shortChips.length > 0 && preview.includes('모자라요'), `${label} ✕ 부족 칩: ${shortChips.join(' / ')}`, preview);
        const rec = {
          card: card.id,
          index: i + 1,
          seat: t.seat,
          text: t.text,
          moment: t.moment ?? null,
          outcome: 'rejected',
          expectReject: t.expectReject,
          observed: { buttonDisabled: disabled, shortChips, preview, sentCommands: sent, serverCode, issue, draftKept: draft === t.text },
          note: t.note ?? null,
        };
        turns.push(rec);
        if (t.moment) moments.push(rec);
        await P.locator('#chat-input').fill('');
        continue;
      }
      let r;
      try {
        r = await sendText(P, Q, t.text, { choices: t.choices });
      } catch (e) {
        s.ok(false, `${label} 보내기`, e.message);
        await P.locator('#chat-input').fill('');
        continue;
      }
      const ok = r.response.outcome.status === 'accepted';
      const choiceNote = t.choices ? ` (뜻 선택 버튼: ${t.choices.map((c) => `${c.surface}→${c.lexemeId}`).join(', ')})` : '';
      s.ok(ok, `${label}${choiceNote} → 서버 영수증 seq ${r.receipt?.seq}: ${fmtMoves(r.receipt?.moves)}`, ok ? undefined : `${r.response.outcome.code} ${r.response.outcome.message}`);
      if (t.choices) {
        const sent = r.payload?.choices ?? [];
        s.ok(t.choices.every((c) => sent.some((x) => x.surface === c.surface && x.lexemeId === c.lexemeId)), `${label} 보낸 뜻 선택이 골든 choices와 같음`, JSON.stringify(sent));
      }
      if (!ok) continue;
      accepted += 1;
      L.apply(t.seat, r.receipt.moves);
      const rec = {
        card: card.id,
        index: i + 1,
        seat: t.seat,
        text: t.text,
        moment: t.moment ?? null,
        outcome: 'accepted',
        previewText: r.previewText,
        receipt: { seq: r.receipt.seq, moves: r.receipt.moves, after: r.receipt.after, dictVersion: r.receipt.dictVersion },
        note: t.note ?? null,
      };
      turns.push(rec);
      if (t.moment) moments.push(rec);
    }
    s.ok(accepted === 16, `${tag}수락 턴 ${accepted}/16 (모두 서버 영수증까지)`);
    const st = await srv.room(roomId);
    s.ok(sameJson(normMoved(st.moved), L.moved()) && st.messageCount === accepted, `${tag}서버 잔액 = 영수증으로 다시 계산한 잔액, 메시지 ${st.messageCount}개`, JSON.stringify({ server: st.moved, replay: L.moved() }));
    const exp = Object.fromEntries(Object.entries(L.moved()).map(([k, v]) => [k, [v.A, v.B]]));
    await expectPockets(s, A, B, exp, `${tag}16턴 뒤 양쪽 화면`);
    await s.shot(A, `${card.id}-chat-pixel7`);
    await s.shot(B, `${card.id}-chat-ipad`);
    GOLDEN.cards.push({ id: card.id, title: card.title, acceptedTurns: accepted, moments, turns });
    await rematchCheck(s, srv, A, B, card, roomId, code, dict.moving.length);
  }
  const allMoments = GOLDEN.cards.flatMap((c) => c.moments);
  s.ok(
    GOLDEN.cards.length === 3 && GOLDEN.cards.every((c) => c.moments.some((m) => m.moment === 'giveup') && c.moments.some((m) => m.moment === 'rephrase')),
    `카드마다 포기(giveup)·바꿔 씀(rephrase) 순간 기록: ${allMoments.map((m) => `${m.card}#${m.index}:${m.moment}`).join(', ')}`,
  );
  await consoleCheck(s);
}

// ===========================================================================
// E9 레이아웃
// ===========================================================================

const MAIN_TARGETS = {
  home: ['.home .big-actions .btn', '.join-form .btn', '#join-code'],
  lobby: ['.start-btn', '.link-row .btn', '.start-card'],
  chat: ['.send-btn', '.composer .actions .btn', '.chat-head .btn', '#chat-input'],
  ended: ['.ended .big-actions .btn', '.rematch .btn'],
};
const SMALL_TARGETS = [];
const MSG_AREA = [];

async function layoutChecks(s, p, vp, screen) {
  const full = screen !== 'chat';
  await s.shot(p, `${vp}-${screen}`, full);
  s.ok(await noHorizontalScroll(p), `${vp} ${screen}: 가로 스크롤 없음`, String(await p.evaluate(() => `${document.documentElement.scrollWidth} > ${window.innerWidth}`)));
  const bad = [];
  let found = 0;
  for (const sel of MAIN_TARGETS[screen]) {
    const bs = await boxes(p, sel);
    found += bs.length;
    for (const b of bs) if (b.w < 44 || b.h < 44) bad.push(`${sel} "${b.text}" ${b.w}x${b.h}`);
  }
  s.ok(found > 0 && bad.length === 0, `${vp} ${screen}: 주요 버튼 ${found}개 모두 44x44 이상`, bad.join(' | ') || `찾은 수 ${found}`);
  const all = await boxes(p, 'button, a[href]:not(.skip-link), input[type="text"], input[type="search"], textarea, summary, label.toggle');
  const small = all.filter((b) => b.w < 44 || b.h < 44);
  for (const b of small) SMALL_TARGETS.push({ viewport: vp, screen, ...b });
}

async function E9({ s, srv }) {
  s.note('Pixel 7 세로/가로, iPad Pro 11 세로/가로, 360x740, 1280x800 — 모두 Chromium 에뮬레이션. 같은 좌석을 storageState로 각 장치 컨텍스트에 복사해 같은 방을 연다');
  const ctxA = await s.context('desktop');
  const ctxB = await s.context('desktop');
  const AL = await s.page(ctxA, 'A-lobby');
  const BL = await s.page(ctxB, 'B-lobby');
  const lobby = await createRoom(srv, AL);
  await joinByLink(srv, BL, lobby.code);
  const A = await s.page(ctxA, 'A-chat');
  const B = await s.page(ctxB, 'B-chat');
  const R = await setupRoom(s, srv, A, B, { label: '대화방' });
  const script = [
    ['A', '저녁 먹었어?'],
    ['B', '응, 방금 먹었어'],
    ['A', '조금만 더 기다려'],
    ['B', '내가 얼마나 더 기다려야 해?'],
    ['A', '미안해'],
    ['B', '아직도 뭐가 미안한지 몰라?'],
    ['A', '다 알아. 이리 와'],
    ['B', '고마워'],
    ['A', '응 ㅋㅋ'],
    ['B', '그래 ㅎㅎ'],
    ['A', '내일 봐'],
    ['B', '내일 봐'],
  ];
  for (const [seat, text] of script) await sendText(seat === 'A' ? A : B, seat === 'A' ? B : A, text);
  s.ok((await A.locator('.msg').count()) === script.length, `대화방 메시지 ${script.length}개 준비`);
  const state = await ctxA.storageState();
  const VPS = ['pixel7', 'pixel7-land', 'ipad', 'ipad-land', 'phone360', 'desktop'];
  const pages = [];
  for (const vp of VPS) {
    const ctx = await s.context(vp, { storageState: state });
    const p = await s.page(ctx, vp);
    pages.push([vp, p]);
    await p.goto(`${srv.base}/#/`);
    await p.getByRole('button', { name: '방 만들기' }).waitFor();
    await layoutChecks(s, p, vp, 'home');
    await p.goto(`${srv.base}/#/room/${lobby.roomId}`);
    await p.locator('.big-code').waitFor();
    await layoutChecks(s, p, vp, 'lobby');
    await p.goto(`${srv.base}/#/room/${R.roomId}`);
    await p.locator('.chat-layout').waitFor();
    await p.locator('.msg').nth(script.length - 1).waitFor();
    await sleep(200);
    await layoutChecks(s, p, vp, 'chat');
    if (vp === 'pixel7') {
      // C2 맨 아래에 있던 휴대폰 세로 화면이 두 줄 넘는 메시지를 받으면 맨 아래로 따라간다(넣기 전에 '맨 아래 근처'를 잰다)
      const line = freeLine(70);
      await sendText(B, p, line);
      await sleep(250);
      const pos = await p.evaluate(() => {
        const sc = document.querySelector('.messages');
        const last = [...document.querySelectorAll('.msg')].at(-1).getBoundingClientRect();
        const r = sc.getBoundingClientRect();
        return { gap: Math.round(sc.scrollHeight - sc.scrollTop - sc.clientHeight), lastBottom: Math.round(last.bottom), areaBottom: Math.round(r.bottom), h: Math.round(last.height) };
      });
      s.ok(pos.gap <= 2 && pos.lastBottom <= pos.areaBottom + 1, `${vp} chat: C2 ${line.length}자(${pos.h}px) 메시지를 받으면 맨 아래로 따라감(남은 거리 ${pos.gap}px, 수정 전 149px)`, JSON.stringify(pos));
    }
    const comp = await inViewport(p, '.composer-wrap');
    const btnV = await inViewport(p, '.send-btn');
    const taV = await inViewport(p, '#chat-input');
    s.ok(comp.ok && btnV.ok && taV.ok, `${vp} chat: 작성기(입력칸·보내기)가 화면 안에 보임`, JSON.stringify({ comp, btnV, taV }));
    // 메시지 영역 높이 ≥ 화면 높이의 40%(F3: 휴대폰 가로 863x360에서 141px이던 것). 빈 초안 상태 + (휴대폰 가로) 입력 중 상태
    const msgArea = () =>
      p.evaluate(() => {
        const el = document.querySelector('.messages');
        const r = el ? el.getBoundingClientRect() : null;
        return r ? { h: Math.round(r.height), vh: window.innerHeight } : null;
      });
    const area = await msgArea();
    if (area) {
      const pct = Math.round((area.h / area.vh) * 100);
      MSG_AREA.push({ viewport: vp, state: '빈 초안', ...area, pct });
      s.ok(area.h >= area.vh * 0.4, `${vp} chat: 메시지 영역 ${area.h}px / 화면 ${area.vh}px = ${pct}% (기준 40% 이상, 빈 초안)`);
    } else s.ok(false, `${vp} chat: 메시지 영역(.messages) 없음`);
    if (vp === 'pixel7-land') {
      await p.locator('#chat-input').fill('저녁 먹었어?');
      await p.locator('.morph-row .chip').first().waitFor();
      const typing = await msgArea();
      const pct = Math.round((typing.h / typing.vh) * 100);
      MSG_AREA.push({ viewport: vp, state: '입력 중(칩·미리보기 표시)', ...typing, pct });
      s.ok(typing.h >= typing.vh * 0.4, `${vp} chat: 입력 중(형태 칩·미리보기 표시)에도 메시지 영역 ${typing.h}px = ${pct}% (기준 40% 이상)`);
      const head = await p.evaluate(() => {
        const hd = document.querySelector('.chat-head')?.getBoundingClientRect();
        const side = document.querySelector('.side')?.getBoundingClientRect();
        const col = document.querySelector('.chat-col')?.getBoundingClientRect();
        return hd && side && col ? { headLeft: Math.round(hd.left), sideLeft: Math.round(side.left), colRight: Math.round(col.right) } : null;
      });
      s.ok(!!head && head.headLeft >= head.colRight - 1 && Math.abs(head.headLeft - head.sideLeft) <= 1, `${vp} chat: 머리 줄은 오른쪽 열(주머니 위)로, 왼쪽 열은 메시지·작성기만`, JSON.stringify(head));
      await s.shot(p, `${vp}-chat-typing`);
      await p.locator('#chat-input').fill('');
    }
    // 탭 키만으로 보내기
    await p.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
    let n = 0;
    for (; n < 80; n++) {
      await p.keyboard.press('Tab');
      if (await p.evaluate(() => document.activeElement?.id === 'chat-input')) break;
    }
    await p.keyboard.type('응');
    let m = 0;
    for (; m < 12; m++) {
      await p.keyboard.press('Tab');
      if (await p.evaluate(() => document.activeElement?.classList.contains('send-btn'))) break;
    }
    const before = await p.locator('.msg.mine').count();
    await p.keyboard.press('Enter');
    const sentOk = await pollUntil(async () => (await p.locator('.msg.mine').count()) > before, 5000);
    s.ok(n < 80 && m < 12 && sentOk, `${vp} chat: Tab ${n + 1}번 → 입력칸, "응" 입력, Tab ${m + 1}번 → 보내기, Enter → 전송`);
  }
  await endNow(A);
  for (const [vp, p] of pages) {
    await p.locator('.receipt-table').waitFor();
    await layoutChecks(s, p, vp, 'ended');
  }
  const uniq = new Map();
  for (const t of SMALL_TARGETS) {
    const k = `${t.screen}|${t.text}`;
    if (!uniq.has(k)) uniq.set(k, { ...t, viewports: [t.viewport] });
    else uniq.get(k).viewports.push(t.viewport);
  }
  s.note(`주요 버튼 밖의 44px 미만 대화형 요소(참고): ${[...uniq.values()].map((t) => `${t.screen} "${t.text}" ${t.w}x${t.h}`).join(' | ') || '없음'}`);
  await consoleCheck(s);
}

// ===========================================================================
// E10 60초 연습
// ===========================================================================

async function E10({ s, srv, dict }) {
  s.note('Pixel 7 세로, 브라우저 시계 context.clock(install + fastForward). 서버 없이 미리 쓴 답장으로 왕복');
  const ctx = await s.context('pixel7');
  await ctx.clock.install();
  const P = await s.page(ctx, 'P');
  await P.goto(`${srv.base}/#/practice`);
  await P.locator('#practice-input').waitFor();
  const BADGE = '연습용 미리 쓴 답장 · 사람 아님';
  s.ok((await P.locator('.chat-head .badge').innerText()) === BADGE, `머리에 '${BADGE}' 배지`);
  const turns = dict.practice.turns;
  for (const [i, t] of turns.entries()) {
    const draft = await P.locator('#practice-input').inputValue();
    s.ok(draft === t.you, `연습 ${i + 1}: 제안 문장 "${t.you}"이 초안에`, draft);
    await mustPoll(async () => !(await P.locator('.send-btn').isDisabled()), 3000, '연습 보내기 활성');
    await press(P, P.locator('.send-btn'));
    await P.locator('.msg.mine').nth(i).waitFor();
    await ctx.clock.fastForward(1100);
    await P.locator('.msg.theirs').nth(i).waitFor({ timeout: 4000 });
    const m = P.locator('.msg.theirs').nth(i);
    s.ok((await m.locator('.msg-text').innerText()) === t.partner && (await m.locator('.badge').innerText()) === BADGE, `연습 ${i + 1}: 미리 쓴 답장 "${t.partner}" + 배지`);
  }
  s.ok((await P.locator('.msg.mine').count()) === turns.length && (await P.locator('.msg.theirs').count()) === turns.length, `왕복 전체 ${turns.length}회`);
  const expected = { 저녁: [0, 2], 먹다: [1, 1], 조금: [0, 2], 기다리다: [1, 1], 알다: [2, 0], 고맙다: [1, 1] };
  await expectPockets(s, P, null, expected, `연습 ${turns.length}왕복 뒤(나 : 연습 상대)`);
  await s.shot(P, 'practice-turns-pixel7');
  const left = mmssToSec(await P.locator('.timer-num').innerText());
  s.ok(left > 5 && left < 60, `남은 연습 시간 ${left}초`);
  await ctx.clock.fastForward(Math.max(0, left - 3) * 1000);
  await sleep(300);
  s.ok((await P.locator('.practice-summary').count()) === 0, '60초가 되기 전에는 끝나지 않음');
  await ctx.clock.fastForward(5000);
  await P.locator('.practice-summary').waitFor({ timeout: 4000 });
  const sum = await P.locator('.practice-summary').innerText();
  s.ok(sum.includes('연습이 끝났어요') && sum.includes(`메시지 ${turns.length * 2}개`), `60초 뒤 종료 집계: "${sum.split('\n').slice(0, 1).join('')} … 메시지 ${turns.length * 2}개"`);
  const rows = await P.locator('.practice-summary tbody tr').count();
  s.ok(rows === Object.keys(expected).length, `집계 표 ${rows}줄(움직인 낱말 ${Object.keys(expected).length}개)`);
  s.ok((await P.locator('.timer-num').innerText()) === '00:00' && (await P.locator('.send-btn').isDisabled()) && (await P.locator('#practice-input').evaluate((el) => el.readOnly)), '끝난 뒤 타이머 00:00, 보내기 막힘');
  await s.shot(P, 'practice-ended-pixel7', true);

  // C5 화면을 20번 오가도 떨어져 나간 화면(입력칸·주머니 찾기 칸)이 메모리에 쌓이지 않는다(CDP Runtime.queryObjects, 가비지 수집 뒤)
  const ctxM = await s.context('desktop');
  const M = await s.page(ctxM, 'M-leak');
  const cdp = await ctxM.newCDPSession(M);
  await M.goto(`${srv.base}/#/practice`);
  await M.locator('#practice-input').waitFor();
  await M.evaluate(() => {
    location.hash = '#/';
  });
  await M.locator('.home').waitFor();
  const count = async () => ({ textarea: await heapCount(cdp, 'HTMLTextAreaElement'), input: await heapCount(cdp, 'HTMLInputElement'), label: await heapCount(cdp, 'HTMLLabelElement') });
  const c0 = await count();
  for (let i = 0; i < 20; i++) {
    await M.evaluate(() => {
      location.hash = '#/practice';
    });
    await M.locator('#practice-input').waitFor();
    await M.evaluate(() => {
      location.hash = '#/';
    });
    await M.locator('.home').waitFor();
  }
  await sleep(300);
  const c1 = await count();
  s.ok(c1.textarea <= c0.textarea && c1.input <= c0.input + 1 && c1.label <= c0.label + 1, `C5 홈↔연습 20번 뒤 객체 수 그대로: textarea ${c0.textarea}→${c1.textarea}, input ${c0.input}→${c1.input}, label ${c0.label}→${c1.label}(수정 전 input 2→82)`);
  await cdp.detach().catch(() => {});
  await consoleCheck(s);
}

// ===========================================================================
// E11 사전 버전 고정
// ===========================================================================

async function wsClient(url) {
  const ws = new WebSocket(url);
  const inbox = [];
  ws.onmessage = (ev) => {
    try {
      inbox.push(JSON.parse(String(ev.data)));
    } catch {
      // 무시
    }
  };
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = () => rej(new Error('ws 연결 실패'));
  });
  return { ws, inbox };
}

async function E11({ s, srv, dict, H }) {
  const v1 = await H.dict('wm-dict-1');
  s.note("클라이언트에는 사전 버전을 고르는 화면이 없다 → Node WebSocket으로 직접 create(options.dictVersion:'wm-dict-1') 후 그 좌석 키를 브라우저 localStorage에 넣어 resume");
  const { ws, inbox } = await wsClient(`ws://127.0.0.1:${srv.port}/ws`);
  ws.send(JSON.stringify({ t: 'create', reqId: 'e2e.c1', gameId: 'word-mass', options: { dictVersion: 'wm-dict-1' } }));
  const joined = await mustPoll(() => inbox.find((j) => j.reqId === 'e2e.c1'), 5000, 'create 응답');
  s.ok(joined.t === 'joined' && joined.result.view.dictVersion === 'wm-dict-1', `ws create(dictVersion 'wm-dict-1') → 방 ${joined.result?.view?.code}, 사전 ${joined.result?.view?.dictVersion}`);
  const { roomId, reconnectKey, seatId } = joined.result;
  const code = joined.result.view.code;
  const ctxA = await s.context('desktop');
  const ctxB = await s.context('pixel7');
  const A = await s.page(ctxA, 'A');
  const B = await s.page(ctxB, 'B');
  await A.goto(`${srv.base}/#/`);
  await A.evaluate(([k, v]) => localStorage.setItem(k, v), [`wm:seat:${roomId}`, JSON.stringify({ roomId, seatId, reconnectKey, code })]);
  await A.goto(`${srv.base}/#/room/${roomId}`);
  await A.locator('.big-code').waitFor();
  s.ok((await A.locator('.big-code').innerText()).trim() === code, '브라우저가 그 좌석으로 resume(로비)');
  await joinByLink(srv, B, code);
  await startBoth(A, B);
  await A.locator('#chat-input').fill('택시 타고 갈게');
  const errs = await A.locator('.morph-row .st-error').allInnerTexts();
  const uses = await A.locator('.morph-row .st-use').allInnerTexts();
  s.ok(errs.length === 1 && errs[0].includes('택시') && errs[0].includes('수정 필요') && uses.length === 2, `v1 방: "택시 타고 갈게" → ${errs.join('')} / ${uses.join(' / ')}`);
  s.ok((await A.locator('.send-btn').isDisabled()) && (await A.locator('#chat-preview').innerText()).includes('고칠 곳'), 'v1 방: 보내기 비활성, "고칠 곳" 안내');
  await s.shot(A, 'v1-taxi-desktop');
  const c0 = sendCmds(A).length;
  await forceSendAttempts(A);
  await sleep(300);
  s.ok(sendCmds(A).length === c0, 'v1 방: 강제 클릭·Enter 해도 명령 없음');
  s.ok((await A.locator('.pocket-table tr[data-lex="택시"]').count()) === 0 && (await A.locator('.pocket-table tbody tr[data-lex]').count()) === v1.moving.length, `v1 방 주머니 표: ${v1.moving.length}개 낱말, [택시] 없음`);
  // 서버도 같은 판정인가: 묶인 ws 좌석(A)에서 직접 보낸다
  await sleep(200);
  const ver = Math.max(joined.result.version, ...inbox.filter((j) => j.t === 'view').map((j) => j.version));
  ws.send(
    JSON.stringify({
      t: 'cmd',
      reqId: 'e2e.c2',
      env: {
        gameId: 'word-mass',
        roomId,
        commandId: 'e2e-taxi-v1',
        expectedVersion: ver,
        type: 'send',
        payload: { text: '택시 타고 갈게', choices: [], preview: { canonical: '택시 타고 갈게', moves: [{ lexemeId: '가다', count: 1 }, { lexemeId: '타다', count: 1 }] } },
      },
    }),
  );
  const cr = await mustPoll(() => inbox.find((j) => j.reqId === 'e2e.c2'), 5000, 'ws send 응답');
  const o = cr.response?.outcome;
  s.ok(o?.status === 'rejected' && o.code === 'ANALYSIS_ERROR' && o.detail?.errors?.[0]?.code === 'UNREGISTERED', `서버도 v1 방에서 거절: ${o?.code} ${JSON.stringify(o?.detail)}`);
  ws.close();
  const st1 = await srv.room(roomId);
  s.ok(st1.room.dict_version === 'wm-dict-1' && st1.balanceRows === v1.moving.length && Object.keys(st1.moved).length === 0 && st1.messageCount === 0, `서버: v1 방 사전 ${st1.room.dict_version}, 잔액 행 ${st1.balanceRows}, 변화 없음`);
  // 현재 버전 방
  const r2 = await setupRoom(s, srv, A, B, { label: '현재 버전 방' });
  await A.locator('#chat-input').fill('택시 타고 갈게');
  const uses2 = await A.locator('.morph-row .st-use').allInnerTexts();
  s.ok(uses2.length === 3 && uses2[0] === '● 택시 1개 사용' && (await A.locator('.morph-row .st-error').count()) === 0, `현재(${dict.current}) 방: ${uses2.join(' / ')}`);
  await s.shot(A, 'v1_1-taxi-desktop');
  const r = await sendText(A, B, '택시 타고 갈게', { fill: false });
  s.ok(
    r.response.outcome.status === 'accepted' &&
      sameJson(sortedMoves(r.receipt.moves), sortedMoves([{ lexemeId: '택시', count: 1 }, { lexemeId: '타다', count: 1 }, { lexemeId: '가다', count: 1 }])) &&
      r.receipt.dictVersion === dict.current,
    `현재 방: 수락, 영수증 ${fmtMoves(r.receipt?.moves)} (사전 ${r.receipt?.dictVersion})`,
  );
  const st2 = await srv.room(r2.roomId);
  s.ok(st2.room.dict_version === dict.current && st2.balanceRows === dict.moving.length, `서버: 현재 방 사전 ${st2.room.dict_version}, 잔액 행 ${st2.balanceRows}`);

  // 사전 내용 지문(dictHash): 번들과 서버가 같으면 안내 없음, 다르면 새로 고침 안내(발송은 막지 않음)
  const hashes = (P) => P.__rec.recv.filter((j) => j && j.t === 'view').map((j) => j.view?.dictHash);
  s.ok(
    (await A.locator('.dict-banner:not([hidden])').count()) === 0 && (await B.locator('.dict-banner:not([hidden])').count()) === 0,
    `지문이 같으면 안내 없음(v1 방·현재 방 모두, 서버 dictHash ${[...new Set(hashes(A))].join('/')})`,
  );
  const FAKE = 'ffffffffffffffff';
  const A3 = await s.page(ctxA, 'A3-hash');
  A3.__rec.control.onServerMessage = (j) => {
    if (!j) return undefined;
    const v = j.t === 'view' ? j.view : j.t === 'joined' ? j.result?.view : j.t === 'cmdResult' ? j.response?.view : null;
    if (!v || typeof v.dictHash !== 'string') return undefined;
    v.dictHash = FAKE;
    return JSON.stringify(j);
  };
  await A3.addInitScript(readSpyInit);
  await A3.goto(`${srv.base}/#/room/${r2.roomId}`);
  await A3.locator('.chat-layout').waitFor();
  const banner = A3.locator('.dict-banner');
  const shown = await pollUntil(() => banner.isVisible(), 3000);
  const btext = shown ? await banner.innerText() : '';
  await sleep(300);
  // 낭독 중복 점검: 안내 띠는 낭독 영역이 아니고(숨김→보임 순간에 스스로 읽힌다는 보장이 없음), 문서에 늘 있는 #live로 한 번만 알린다
  const dictReads = await readLog(A3, /사전이 서버와 달라요/);
  s.ok(
    shown &&
      btext.includes('화면의 사전이 서버와 달라요. 새로 고침해 주세요') &&
      (await banner.getAttribute('aria-live')) === null &&
      (await banner.getAttribute('role')) === null &&
      dictReads.length === 1 &&
      dictReads[0].region === '#live',
    `routeWebSocket으로 dictHash를 바꾼 뷰 주입 → 안내 띠 "${btext.replace(/\s+/g, ' ')}", 낭독은 #live 한 번(띠는 낭독 영역 아님, 읽힘 ${dictReads.length}번)`,
    JSON.stringify(dictReads),
  );
  const reload = banner.getByRole('button', { name: '새로 고침' });
  const rb = await reload.boundingBox();
  s.ok(!!rb && rb.width >= 44 && rb.height >= 44 && (await A3.locator('.banners .dict-banner').count()) === 1, `[새로 고침] 버튼 ${rb ? `${Math.round(rb.width)}x${Math.round(rb.height)}` : '없음'}, 대화 화면 안내 줄(.banners) 안`);
  const rh = await sendText(A3, B, '고마워');
  s.ok(rh.response.outcome.status === 'accepted', '안내가 떠 있어도 발송은 막지 않음(서버가 최종 권한) → 수락');
  A3.__rec.control.onServerMessage = null;
  await Promise.all([A3.waitForEvent('load'), press(A3, reload)]);
  await A3.locator('.chat-layout').waitFor();
  await sleep(300);
  s.ok((await A3.locator('.dict-banner:not([hidden])').count()) === 0, '[새로 고침] → 다시 불러옴, 서버 지문과 같아져 안내 사라짐');
  await consoleCheck(s);
}

// ===========================================================================
// E12 [낱말로 만들기] 빌더 서랍 · 받은 낱말 칩
// ===========================================================================

/** 정규식 특수 문자를 이스케이프한 정확히 일치 */
const exact = (t) => new RegExp(`^${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);

function taFocusSpy() {
  window.__taFocus = 0;
  document.addEventListener('focusin', (e) => {
    if (e.target && e.target.id === 'chat-input') window.__taFocus += 1;
  });
}

/** 지금 화면의 뜻 고르기 줄마다 눌린 뜻(lexemeId 또는 null) */
async function pressedSenses(P) {
  return P.locator('.sense-row').evaluateAll((rows) => rows.map((r) => r.querySelector('button[aria-pressed="true"]')?.dataset.lex ?? null));
}

/** 서버로 간 cmd 프레임 중 ack 가 아닌 것(받은 낱말 칩은 서버 호출이 없어야 한다) */
const nonAckCmds = (P) => P.__rec.sent.filter((j) => j && j.t === 'cmd' && j.env?.type !== 'ack');

async function E12({ s, srv }) {
  s.note('A = Pixel 7 세로(터치 tap만), B = 데스크톱. 서랍: 낱말 목록 → formOptions 형태 → 초안 삽입, 무료 팔레트, 동형어 뜻 자동 채움(choicesFor), 키보드 없이 문장 완성 후 발송. 받은 낱말 칩: 커서 위치 삽입·잔액 불변·서버 호출 없음');
  const ctxA = await s.context('pixel7');
  const ctxB = await s.context('desktop');
  await ctxA.addInitScript(taFocusSpy);
  const A = await s.page(ctxA, 'A');
  const B = await s.page(ctxB, 'B');
  const { roomId } = await setupRoom(s, srv, A, B, {});
  const builderBtn = A.locator('.composer .actions').getByRole('button', { name: '낱말로 만들기' });
  const dlg = A.locator('dialog[open]');
  const lexBtn = (name) => dlg.locator('#bp-moving .lex-btn').filter({ has: A.locator('.lex-name', { hasText: exact(name) }) }).first();
  const formBtns = dlg.locator('#bp-moving .form-list .form-btn');
  const freeBtn = (t) => dlg.locator('#bp-free .free-btn').filter({ hasText: exact(t) }).first();
  const draftMini = async () => (await dlg.locator('.draft-mini').innerText()).trim();

  // (1) 키보드 없이: 목록에서 낱말 → 형태 → 무료 팔레트 → 발송
  await press(A, builderBtn);
  await dlg.waitFor();
  const titleId = await dlg.getAttribute('aria-labelledby');
  s.ok((await A.locator(`#${titleId}`).innerText()) === '낱말로 만들기' && (await draftMini()).startsWith('초안이 비어 있어요'), '[낱말로 만들기] → 서랍(aria-labelledby 제목) · "초안이 비어 있어요"');
  await press(A, lexBtn('사과(과일)')); // 검색 없이 목록을 내려 누른다(키보드 없음)
  await formBtns.first().waitFor();
  const forms1 = (await formBtns.allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
  s.ok(forms1[0] === '사과 기본형' && forms1.includes('사과를 조사 -를') && forms1.includes('사과예요 서술 -예요'), `[사과(과일)] 형태 선택지 ${forms1.length}개(formOptions): ${forms1.slice(0, 4).join(' / ')} …`);
  await press(A, formBtns.first());
  s.ok((await draftMini()) === '초안: 사과' && (await dlg.locator('.draft-sum').innerText()).startsWith('보내면 하람에게: 사과(과일) 1개'), `형태 "사과" → 초안 "사과", 서랍 아래 "${await dlg.locator('.draft-sum').innerText()}"`);
  s.ok(sameJson(await pressedSenses(A), ['사과#과일']), '동형어 [사과]: 고른 선택지의 뜻(과일)이 choicesFor로 자동 선택됨(뜻 고르기 버튼 눌림)');
  await press(A, lexBtn('먹다'));
  await formBtns.filter({ hasText: '권유' }).first().waitFor();
  s.ok((await dlg.locator('#bp-moving .form-list').count()) === 1, '다른 낱말을 누르면 앞 낱말의 형태 목록은 접힘(하나만 열림)');
  await press(A, formBtns.filter({ hasText: '권유' }).first());
  s.ok((await draftMini()) === '초안: 사과 먹자', '[먹다] 형태 "먹자(권유)" → 초안 "사과 먹자"(앞 낱말과 띄어 씀)');
  await press(A, dlg.getByRole('tab', { name: '무료 낱말' }));
  const freeTab = dlg.getByRole('tab', { name: '무료 낱말' });
  s.ok((await freeTab.getAttribute('aria-selected')) === 'true' && (await dlg.locator('#bp-free').isVisible()) && (await dlg.locator('#bp-moving').isHidden()), '[무료 낱말] 탭 → 무료 팔레트(aria-selected)');
  const groups = await dlg.locator('#bp-free .palette-group h3').allInnerTexts();
  s.ok(groups.length >= 10 && groups.some((g) => g.includes('문장부호')) && groups.some((g) => g.includes('응답')), `무료 팔레트 묶음 ${groups.length}개(freePalette): ${groups.slice(0, 5).join(' · ')} …`);
  await press(A, freeBtn('진짜'));
  s.ok((await draftMini()) === '초안: 사과 먹자 진짜', '무료 "진짜" → 초안 "사과 먹자 진짜"');
  await press(A, dlg.getByRole('button', { name: '⌫ 마지막 낱말 지우기' }));
  s.ok((await draftMini()) === '초안: 사과 먹자', '[⌫ 마지막 낱말 지우기] → "사과 먹자"');
  await press(A, freeBtn('?'));
  s.ok((await draftMini()) === '초안: 사과 먹자?', '무료 "?" → 앞말에 붙어 "사과 먹자?"(공백 없이)');
  await s.shot(A, 'builder-free-pixel7');
  await press(A, dlg.getByRole('button', { name: '다 만들었어요 · 닫기' }));
  await pollUntil(async () => (await A.locator('dialog[open]').count()) === 0, 2000);
  const focusBack = await A.evaluate(() => document.activeElement?.textContent?.trim());
  s.ok((await A.locator('dialog[open]').count()) === 0 && focusBack === '낱말로 만들기', `[다 만들었어요 · 닫기] → 서랍 닫힘, 포커스는 [낱말로 만들기]로("${focusBack}")`);
  const chips = await A.locator('.morph-row .chip').allInnerTexts();
  const pv = await A.locator('#chat-preview').innerText();
  s.ok(
    (await A.locator('#chat-input').inputValue()) === '사과 먹자?' && chips[0] === '● 사과(과일) 1개 사용' && chips[1] === '● 먹자 1개 사용' && pv.startsWith('보내면 하람에게: 사과(과일) 1개 · 먹다 1개'),
    `입력칸 "사과 먹자?", 칩 ${chips.join(' / ')}, 미리보기 "${pv}"`,
  );
  s.ok((await A.evaluate(() => window.__taFocus)) === 0, '여기까지 입력칸에 포커스가 한 번도 가지 않음(휴대폰 화면 키보드 없이 문장 완성)');
  const r1 = await sendText(A, B, '사과 먹자?', { fill: false });
  s.ok(
    r1.response.outcome.status === 'accepted' &&
      r1.payload.text === '사과 먹자?' &&
      sameJson(r1.payload.choices, [{ start: 0, end: 2, surface: '사과', lexemeId: '사과#과일' }]) &&
      sameJson(sortedMoves(r1.receipt.moves), sortedMoves(mv([['사과#과일', 1], ['먹다', 1]]))),
    `[보내기] 탭 → 서버 수락: 뜻 선택 ${JSON.stringify(r1.payload.choices)}, 영수증 ${fmtMoves(r1.receipt?.moves)}`,
  );
  s.ok((await B.locator('.msg.theirs .msg-text').last().innerText()) === '사과 먹자?', 'B 화면에 "사과 먹자?"');
  await expectPockets(s, A, B, { '사과#과일': [0, 2], 먹다: [0, 2] }, '빌더로 만든 문장 발송 뒤');

  // (2) 검색
  await press(A, builderBtn);
  await dlg.waitFor();
  const total = await dlg.locator('#bp-moving .lex-btn').count();
  await dlg.locator('#bp-moving input[type="search"]').fill('기다');
  const found = await dlg.locator('#bp-moving .lex-name').allInnerTexts();
  s.ok(found.includes('기다리다') && found.length >= 1 && found.length < total, `서랍 검색 "기다" → ${found.length}개(${found.join(', ')}) / 전체 ${total}개`);
  await press(A, dlg.locator('.dlg-close'));
  await pollUntil(async () => (await A.locator('dialog[open]').count()) === 0, 2000);

  // (3) 받은 낱말 칩: B가 "응 사과 먹자"(사과=과일) → A의 받은 낱말 [사과(과일)] [먹다]
  await sendText(B, A, '응 사과 먹자', { choices: [{ surface: '사과', lexemeId: '사과#과일' }] });
  const recv = A.locator('.recv-chip');
  await recv.first().waitFor();
  const recvLabels = await recv.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  s.ok(
    recvLabels.length === 2 && recvLabels[0] === '받은 낱말 사과(과일) 초안에 넣기(잔액은 그대로)' && recvLabels[1] === '받은 낱말 먹다 초안에 넣기(잔액은 그대로)',
    `받은 낱말 칩(문장 순서): ${recvLabels.join(' | ')}`,
  );
  const rb = await boxes(A, '.recv-chip');
  s.ok(rb.length === 2 && rb.every((b) => b.w >= 44 && b.h >= 44), `받은 낱말 칩 크기 ${rb.map((b) => `${b.w}x${b.h}`).join(', ')}(44px 이상)`);
  await A.locator('#chat-input').fill('응 그래');
  await A.evaluate(() => {
    const ta = document.querySelector('#chat-input');
    ta.focus();
    ta.setSelectionRange(2, 2); // "응 |그래" 사이를 눌러 커서를 둔 상태
  });
  const pocketsOf = (P) => P.locator('.pocket-table td[data-pocket]').allInnerTexts();
  const pk0 = await pocketsOf(A);
  const cmd0 = nonAckCmds(A).length;
  const st0 = await srv.room(roomId);
  await press(A, recv.nth(0));
  const v1 = await A.locator('#chat-input').inputValue();
  s.ok(v1 === '응 사과 그래', `[사과(과일)] 칩 → 커서 자리에 넣음: "${v1}"`);
  s.ok(sameJson(await pressedSenses(A), ['사과#과일']) && (await A.locator('.morph-row .chip').first().innerText()) !== '', '받은 동형어 칩 → 그 뜻(과일)으로 자동 선택');
  await press(A, recv.nth(1));
  const v2 = await A.locator('#chat-input').inputValue();
  s.ok(v2 === '응 사과 먹어 그래', `[먹다] 칩 → 방금 넣은 낱말 뒤 커서 자리에: "${v2}"(용언은 formOptions 첫째 반말형)`);
  await sleep(400);
  const pk1 = await pocketsOf(A);
  const st1 = await srv.room(roomId);
  s.ok(sameJson(pk0, pk1) && pk0.length > 0, `칩을 눌러도 주머니 그대로(전체 표 ${pk0.length / 2}개 낱말)`);
  s.ok(nonAckCmds(A).length === cmd0 && st1.version === st0.version && st1.commands.length === st0.commands.length, `칩을 눌러도 서버 호출 없음(명령 프레임 0, 방 버전 ${st1.version} 그대로)`);
  const r2 = await sendText(A, B, v2, { fill: false });
  s.ok(
    r2.response.outcome.status === 'accepted' &&
      sameJson(r2.payload.choices, [{ start: 2, end: 4, surface: '사과', lexemeId: '사과#과일' }]) &&
      sameJson(sortedMoves(r2.receipt.moves), sortedMoves(mv([['사과#과일', 1], ['먹다', 1]]))),
    `칩으로 만든 "${v2}" 발송 → 수락, 영수증 ${fmtMoves(r2.receipt?.moves)}`,
  );

  // (4) 동형어 둘: "꺼져"(사람에게)를 넣은 뒤 그 앞에 "꺼져"(불·전등이)를 넣어도 고른 뜻이 제 구간에 남는다
  await A.locator('#chat-input').fill('');
  await press(A, builderBtn);
  await dlg.waitFor();
  await press(A, lexBtn('꺼지다(사람에게)'));
  await press(A, formBtns.filter({ hasText: '반말' }).first());
  await press(A, dlg.getByRole('button', { name: '다 만들었어요 · 닫기' }));
  await A.evaluate(() => {
    const ta = document.querySelector('#chat-input');
    ta.focus();
    ta.setSelectionRange(0, 0);
    ta.blur(); // 맨 앞을 누른 뒤 서랍 버튼으로 이동한 상태
  });
  await press(A, builderBtn);
  await dlg.waitFor();
  await press(A, lexBtn('꺼지다(불·전등이)'));
  await press(A, formBtns.filter({ hasText: '반말' }).first());
  await press(A, dlg.getByRole('button', { name: '다 만들었어요 · 닫기' }));
  const ps = await pressedSenses(A);
  s.ok((await A.locator('#chat-input').inputValue()) === '꺼져 꺼져' && sameJson(ps, ['꺼지다#불', '꺼지다#사람']), `앞에 넣은 "꺼져" = 불·전등이, 뒤(먼저 넣은) "꺼져" = 사람에게 그대로: ${JSON.stringify(ps)}`);
  const r3 = await sendText(A, B, '꺼져 꺼져', { fill: false });
  s.ok(
    r3.response.outcome.status === 'accepted' &&
      sameJson(r3.payload.choices.map((c) => [c.start, c.lexemeId]), [
        [0, '꺼지다#불'],
        [3, '꺼지다#사람'],
      ]),
    `발송 뜻 선택 ${JSON.stringify(r3.payload.choices.map((c) => [c.start, c.lexemeId]))} → 수락`,
  );
  // (5) 같은 일을 붙여 넣기(한 번에 "꺼져 ")로 해도 고른 뜻은 원래 구간에
  await A.locator('#chat-input').fill('꺼져');
  await chooseSense(A, '꺼져', '꺼지다#사람');
  await A.evaluate(() => {
    const ta = document.querySelector('#chat-input');
    ta.focus();
    ta.setSelectionRange(0, 0);
  });
  await A.keyboard.insertText('꺼져 ');
  const ps2 = await pressedSenses(A);
  s.ok((await A.locator('#chat-input').inputValue()) === '꺼져 꺼져' && sameJson(ps2, [null, '꺼지다#사람']), `"꺼져"(사람에게) 앞에 "꺼져 " 붙여 넣기 → 새 것은 뜻 미선택, 원래 것은 사람에게: ${JSON.stringify(ps2)}`);
  // (6) 뜻을 고른 뒤 IME로 조사를 붙여 써도(사과 → 사과ㄹ → 사과르 → 사과를) 고른 뜻이 남는다
  await A.locator('#chat-input').fill('사과');
  await chooseSense(A, '사과', '사과#과일');
  const cdp = await ctxA.newCDPSession(A);
  await A.evaluate(() => {
    const ta = document.querySelector('#chat-input');
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
  });
  const midway = [];
  for (const t of ['ㄹ', '르', '를']) {
    await cdp.send('Input.imeSetComposition', { text: t, selectionStart: t.length, selectionEnd: t.length });
    midway.push(JSON.stringify(await pressedSenses(A)));
  }
  await cdp.send('Input.insertText', { text: '를' });
  await sleep(150);
  const ps3 = await pressedSenses(A);
  s.ok(
    (await A.locator('#chat-input').inputValue()) === '사과를' && sameJson(ps3, ['사과#과일']),
    `"사과"(과일)에 IME로 "를"을 붙여 씀(조합 중 ${midway.join(' → ')}) → 확정 뒤 뜻(과일) 유지: ${JSON.stringify(ps3)}`,
  );
  await A.locator('#chat-input').fill('');
  await consoleCheck(s);
}

// ===========================================================================
// E13 움직임 줄이기 · 낱말 카드 저장 · 대화상자·서랍 접근성
// ===========================================================================

function motionSpy() {
  window.__motion = { animate: 0, fly: 0 };
  const orig = Element.prototype.animate;
  if (typeof orig === 'function') {
    Element.prototype.animate = function (...a) {
      window.__motion.animate += 1;
      if (this.classList && this.classList.contains('fly-chip')) window.__motion.fly += 1;
      return orig.apply(this, a);
    };
  }
}

const motionOf = (P) => P.evaluate(() => ({ ...window.__motion, ghosts: document.querySelectorAll('.fly-chip').length }));
const resetMotion = (P) =>
  P.evaluate(() => {
    window.__motion.animate = 0;
    window.__motion.fly = 0;
  });

async function E13({ s, srv }) {
  s.note('A = Pixel 7 세로(터치), B = 데스크톱, M = Pixel 7 세로 + prefers-reduced-motion: reduce 에뮬레이션(A와 같은 좌석), L = Pixel 7 가로. Element.animate 호출을 addInitScript로 센다');
  const ctxA = await s.context('pixel7');
  const ctxB = await s.context('desktop');
  await ctxA.addInitScript(motionSpy);
  await ctxB.addInitScript(motionSpy);
  const A = await s.page(ctxA, 'A');
  const B = await s.page(ctxB, 'B');
  const { roomId } = await setupRoom(s, srv, A, B, {});
  const state0 = await ctxA.storageState();
  const sent = [];
  const say = async (P, Q, t) => {
    sent.push(t);
    return sendText(P, Q, t);
  };

  // (1) 기본: 날아가는 칩 애니메이션 + 숫자
  await say(A, B, '저녁 먹었어?');
  await sleep(150);
  const m0 = await motionOf(A);
  const d0 = await A.locator('.delta').innerText();
  s.ok(m0.animate > 0 && m0.fly > 0, `움직임 줄이기 꺼짐: 보낸 칩이 날아감(Element.animate ${m0.animate}회, 날아가는 칩 ${m0.fly}개)`);
  s.ok(d0 === '방금 보냄 · 내 주머니 저녁 1→0 · 먹다 1→0', `잔량 숫자 "${d0}"`);

  // (2) 토글(홈 윗줄) → localStorage 저장 → 대화에서 애니메이션 없이 숫자만
  await A.goto(`${srv.base}/#/`);
  const homeToggle = A.locator('.app-bar label.toggle');
  await homeToggle.waitFor();
  const tb = await homeToggle.boundingBox();
  await press(A, homeToggle);
  const stored = await A.evaluate(() => [localStorage.getItem('wm:reduceMotion'), document.documentElement.classList.contains('reduce-motion')]);
  s.ok(
    (await A.locator('.app-bar .toggle-input').isChecked()) && stored[0] === '1' && stored[1] === true && tb.height >= 44,
    `홈 윗줄 [움직임 줄이기] 탭(${Math.round(tb.width)}x${Math.round(tb.height)}) → 켜짐, localStorage wm:reduceMotion="${stored[0]}", <html class="reduce-motion">`,
  );
  await A.reload();
  await A.locator('.app-bar .toggle-input').waitFor();
  s.ok((await A.locator('.app-bar .toggle-input').isChecked()) && (await A.evaluate(() => document.documentElement.classList.contains('reduce-motion'))), '새로 고침 뒤에도 켜짐(이 기기에 저장)');
  await A.goto(`${srv.base}/#/room/${roomId}`);
  await A.locator('.chat-layout').waitFor();
  await resetMotion(A);
  await say(B, A, '응, 방금 먹었어');
  await sleep(150);
  const d1 = await A.locator('.delta').innerText();
  await say(A, B, '고마워');
  await sleep(150);
  const d2 = await A.locator('.delta').innerText();
  const m1 = await motionOf(A);
  const anim = await A.evaluate(() => {
    const el = document.querySelector('.pchip.changed');
    return el ? getComputedStyle(el).animationName : 'no-changed-chip';
  });
  s.note(`보낸 직후 강조된 칩: ${await A.locator('.pchip.changed').count()}개`);
  s.ok(m1.animate === 0 && m1.fly === 0 && m1.ghosts === 0, `켜짐: 받기·보내기 모두 Element.animate 0회, 날아가는 칩 0개`, JSON.stringify(m1));
  s.ok(d1 === '방금 받음 · 내 주머니 먹다 0→1' && d2 === '방금 보냄 · 내 주머니 고맙다 1→0', `애니메이션 대신 숫자: "${d1}" / "${d2}"`);
  s.ok(anim === 'none', `바뀐 칩의 CSS 깜박임(animation)도 꺼짐: animation-name ${anim}`);

  // (3) 넓은 화면은 대화 화면 오른쪽 열 아래에 토글이 있다(데스크톱 B)
  const sideToggle = B.locator('.side-foot label.toggle');
  s.ok(await sideToggle.isVisible(), '데스크톱 대화 화면: 오른쪽 열 아래 [움직임 줄이기] 보임');
  const mB0 = await motionOf(B);
  await press(B, sideToggle);
  await resetMotion(B);
  await say(A, B, '미안해');
  await sleep(150);
  const mB1 = await motionOf(B);
  s.ok(mB0.animate > 0 && mB1.animate === 0 && (await B.evaluate(() => localStorage.getItem('wm:reduceMotion'))) === '1', `B: 켜기 전 animate ${mB0.animate}회 → 대화 화면에서 켠 뒤 받은 칩 animate 0회`);

  // (4) prefers-reduced-motion 에뮬레이션(설정 토글은 꺼진 상태의 같은 좌석)
  const ctxM = await s.context('pixel7', { storageState: state0, reducedMotion: 'reduce' });
  await ctxM.addInitScript(motionSpy);
  const M = await s.page(ctxM, 'M-reduced');
  await M.goto(`${srv.base}/#/`);
  await M.locator('.app-bar .toggle-input').waitFor();
  const mq = await M.evaluate(() => [matchMedia('(prefers-reduced-motion: reduce)').matches, localStorage.getItem('wm:reduceMotion')]);
  const note = await M.locator('.app-bar .toggle-note').innerText().catch(() => '');
  s.ok(
    mq[0] === true && mq[1] === null && (await M.locator('.app-bar .toggle-input').isChecked()) && (await M.locator('.app-bar .toggle-input').isDisabled()) && note.includes('기기 설정으로 켜짐'),
    `기기 설정(prefers-reduced-motion) 켜짐·이 기기 토글 저장 없음 → 토글은 켜진 채 잠김 "${note.trim()}"`,
  );
  await M.goto(`${srv.base}/#/room/${roomId}`);
  await M.locator('.chat-layout').waitFor();
  await say(B, M, '고마워');
  await sleep(150);
  const mM = await motionOf(M);
  const dM = await M.locator('.delta').innerText();
  s.ok(mM.animate === 0 && mM.fly === 0 && dM === '방금 받음 · 내 주머니 고맙다 0→1', `기기 설정만으로도 애니메이션 없이 숫자: "${dM}"`, JSON.stringify(mM));
  await ctxM.close();

  // (5) 대화상자·서랍 접근성: Esc 닫기 · 포커스 복귀 · 44px
  const dlg = A.locator('dialog[open]');
  const focusText = () => A.evaluate(() => (document.activeElement === document.body ? '<body>' : (document.activeElement?.textContent || document.activeElement?.getAttribute('aria-label') || '').trim()));
  const inDialog = () => A.evaluate(() => !!document.activeElement?.closest('dialog[open]'));
  const smallIn = async () => (await boxes(A, 'dialog[open] button, dialog[open] input')).filter((b) => b.w < 44 || b.h < 44);
  // 서랍: 낱말로 만들기
  const builderBtn = A.locator('.composer .actions').getByRole('button', { name: '낱말로 만들기' });
  await press(A, builderBtn);
  await dlg.waitFor();
  const small1 = await smallIn();
  await press(A, dlg.locator('#bp-moving .lex-btn').first());
  await dlg.locator('#bp-moving .form-list .form-btn').first().waitFor();
  const small2 = await smallIn();
  await press(A, dlg.getByRole('tab', { name: '무료 낱말' }));
  const small3 = await smallIn();
  const nCtl = (await boxes(A, 'dialog[open] button, dialog[open] input')).length;
  s.ok((await inDialog()) && small1.length + small2.length + small3.length === 0, `[낱말로 만들기] 서랍: 포커스가 서랍 안, 이동어 목록·형태·무료 팔레트의 버튼·입력칸 ${nCtl}개 모두 44px 이상`, JSON.stringify([...small1, ...small2, ...small3].slice(0, 5)));
  await A.keyboard.press('Escape');
  await pollUntil(async () => (await A.locator('dialog[open]').count()) === 0, 2000);
  s.ok((await A.locator('dialog[open]').count()) === 0 && (await focusText()) === '낱말로 만들기', `Esc → 서랍 닫힘, 포커스 [낱말로 만들기]로 복귀`);
  // 손 내밀기 고르기
  const signalBtn = A.locator('.composer .actions').getByRole('button', { name: '손 내밀기' });
  await press(A, signalBtn);
  await dlg.waitFor();
  const onSearch = await A.evaluate(() => document.activeElement?.matches('dialog[open] input[type="search"]'));
  const small4 = await smallIn();
  await A.keyboard.press('Escape');
  await pollUntil(async () => (await A.locator('dialog[open]').count()) === 0, 2000);
  s.ok(onSearch && small4.length === 0 && (await A.locator('dialog[open]').count()) === 0 && (await focusText()) === '손 내밀기', '[손 내밀기] 고르기: 처음 포커스 = 찾기 칸, 44px, Esc → 닫힘·포커스 [손 내밀기]', JSON.stringify(small4.slice(0, 3)));
  await press(A, signalBtn);
  await dlg.waitFor();
  await A.keyboard.type('미안');
  await A.keyboard.press('Escape');
  await sleep(150);
  const afterOne = await A.locator('dialog[open]').count();
  if (afterOne) await A.keyboard.press('Escape');
  await pollUntil(async () => (await A.locator('dialog[open]').count()) === 0, 2000);
  s.ok((await A.locator('dialog[open]').count()) === 0, `찾기 칸에 글자가 있으면 Esc 첫 번째는 ${afterOne ? '찾기 글자만 지움(Chromium 검색 칸 기본 동작), 두 번째에 닫힘' : '바로 닫힘'}`);
  await press(A, signalBtn);
  await dlg.waitFor();
  await dlg.locator('input[type="search"]').fill('미안');
  await press(A, dlg.locator('.lex-btn').filter({ has: A.locator('.lex-name', { hasText: /^미안$/ }) }).first());
  await A.locator('.signal.mine').waitFor();
  await sleep(200);
  const f1 = await focusText();
  s.ok(f1 === '거두기', `낱말을 골라 손을 내밀면 [손 내밀기]가 비활성이 되므로 포커스는 [거두기]로("${f1}", <body>로 사라지지 않음)`);
  await A.keyboard.press('Enter');
  await pollUntil(async () => (await A.locator('.signal.mine').count()) === 0, 3000);
  await sleep(200);
  const f2 = await focusText();
  s.ok(f2 === '손 내밀기', `[거두기](키보드 Enter) → 표시가 사라진 뒤 포커스는 [손 내밀기]로("${f2}")`);
  // 확인 대화상자: 지금 끝내기
  const endBtn = A.locator('.chat-head').getByRole('button', { name: '지금 끝내기' });
  await press(A, endBtn);
  await dlg.waitFor();
  const f3 = await focusText();
  const small5 = await smallIn();
  await A.keyboard.press('Escape');
  await pollUntil(async () => (await A.locator('dialog[open]').count()) === 0, 2000);
  const st = await srv.room(roomId);
  s.ok(f3 === '계속 대화하기' && small5.length === 0 && (await focusText()) === '지금 끝내기' && st.room.phase === 'active', `[지금 끝내기] 확인: 처음 포커스 [계속 대화하기], 44px, Esc → 닫힘·포커스 복귀, 방은 그대로(${st.room.phase})`);
  // 가로 휴대폰에서 서랍(F3 관련: 목록이 0px이던 것)
  const ctxL = await s.context('pixel7-land', { storageState: await ctxA.storageState() });
  const L = await s.page(ctxL, 'L-land');
  await L.goto(`${srv.base}/#/room/${roomId}`);
  await L.locator('.chat-layout').waitFor();
  await press(L, L.locator('.composer .actions').getByRole('button', { name: '낱말로 만들기' }));
  await L.locator('dialog[open]').waitFor();
  await sleep(150);
  const land = await L.evaluate(() => {
    const sc = document.querySelector('dialog[open] .builder-scroll')?.getBoundingClientRect();
    const items = [...document.querySelectorAll('dialog[open] .lex-btn')].filter((b) => {
      const r = b.getBoundingClientRect();
      return r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight;
    }).length;
    const done = document.querySelector('dialog[open] .dlg-foot .btn.primary')?.getBoundingClientRect();
    return { scroll: sc ? Math.round(sc.height) : 0, items, doneVisible: !!done && done.bottom <= window.innerHeight + 1, vh: window.innerHeight };
  });
  await s.shot(L, 'builder-pixel7-land');
  s.ok(land.scroll >= 150 && land.items >= 3 && land.doneVisible, `가로 휴대폰(863x360) 서랍: 낱말 목록 ${land.scroll}px, 보이는 낱말 ${land.items}개, [다 만들었어요] 보임`, JSON.stringify(land));
  await L.keyboard.press('Escape');
  await ctxL.close();

  // (6) 끝내기 → 낱말 카드 저장(원문 없는 SVG 내려받기 + localStorage wm:cards)
  await press(A, endBtn);
  await dlg.waitFor();
  await press(A, dlg.getByRole('button', { name: '지금 끝내기' }));
  await A.locator('.receipt-table').waitFor();
  // H8 대화 시작 시각·대화 시간
  const when = { start: await A.locator('.ended-when .started-at').innerText(), dur: await A.locator('.ended-when .duration').innerText() };
  s.ok(when.start.length > 5 && /^(\d+분 )?\d+초$/.test(when.dur), `H8 종료 화면에 대화 시작 "${when.start}" · 대화 시간 "${when.dur}"`);
  // C5 종료 뒤 떨어져 나간 원문 문단(.msg-text)이 메모리에 남지 않는다(움직임 토글 리스너 누수 수정)
  const cdpA = await ctxA.newCDPSession(A);
  await sleep(300);
  const detached = await heapCount(cdpA, 'HTMLParagraphElement', 'function(){return this.filter(p=>!p.isConnected && p.classList.contains("msg-text")).length}');
  await cdpA.detach().catch(() => {});
  s.ok(detached === 0, `C5 종료 뒤 힙에 남은 분리된 원문 문단(.msg-text) ${detached}개(가비지 수집 뒤)`);
  // 종료 화면 문구에 평가 문구가 없는가(표제어 이름 칸은 사전 낱말이라 뺀다: 예 [용서]는 이동어)
  const endedText = await A.evaluate(() => {
    const main = document.querySelector('main')?.cloneNode(true);
    if (!main) return '';
    for (const el of main.querySelectorAll('.receipt-table tbody th, .totals dd')) el.remove();
    return main.textContent || '';
  });
  const EVAL = ['화해', '용서', '점수', '승패', '승리', '패배', '이겼', '잘했', '사랑 점수'];
  s.ok(endedText.length > 50 && EVAL.every((w) => !endedText.includes(w)), `종료 화면 문구에 평가 문구(${EVAL.join('·')}) 없음`, EVAL.filter((w) => endedText.includes(w)).join(','));
  const saveBtn = A.getByRole('button', { name: '낱말 카드 저장' });
  const [dl] = await Promise.all([A.waitForEvent('download'), press(A, saveBtn)]);
  const name = dl.suggestedFilename();
  const svg = readFileSync(await dl.path(), 'utf8');
  const leaked = sent.filter((t) => svg.includes(t));
  s.ok(/^word-card-\d{8}-\d{4}\.svg$/.test(name) && svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"') && svg.includes('낱말 카드') && !/<script/i.test(svg), `SVG 내려받기 "${name}"(${svg.length}바이트, 스크립트 없음)`);
  s.ok(['저녁', '먹다', '고맙다', '미안'].every((w) => svg.includes(`>${w}<`)) && leaked.length === 0, `SVG에는 표제어·숫자만: 저녁·먹다·고맙다·미안 있음, 보낸 원문 ${sent.length}개 중 ${leaked.length}개 포함`, leaked.join(' | '));
  const cards = await A.evaluate(() => JSON.parse(localStorage.getItem('wm:cards') || 'null'));
  const KEYS = ['dictVersion', 'endedAt', 'lines', 'messageCount', 'roleNames', 'savedAt', 'totalMoved'];
  const cardJson = JSON.stringify(cards);
  s.ok(
    Array.isArray(cards) && cards.length === 1 && sameJson(Object.keys(cards[0]).sort(), KEYS) && cards[0].lines.some((l) => l.headword === '저녁') && sent.every((t) => !cardJson.includes(t)),
    `localStorage wm:cards 1장, 키 ${Object.keys(cards?.[0] ?? {}).sort().join('·')}, 원문 없음`,
  );
  const status = await A.locator('.form-status').innerText();
  s.ok(status.includes('낱말 카드를 이 기기에 저장했어요(모두 1장)'), `안내 "${status}"`);
  await press(A, saveBtn).catch(() => {});
  await sleep(300);
  const n2 = await A.evaluate(() => JSON.parse(localStorage.getItem('wm:cards') || '[]').length);
  s.ok(n2 === 1, '같은 판을 다시 저장해도 1장(겹치지 않음)');
  await A.goto(`${srv.base}/#/`);
  const saved = A.locator('.saved-cards');
  await saved.waitFor();
  const savedText = await saved.innerText();
  s.ok(savedText.includes('이 기기에 저장한 낱말 카드') && savedText.includes('저녁') && sent.every((t) => !savedText.includes(t)), `홈에 저장한 카드 목록: "${savedText.split('\n').slice(1, 2).join('')}"`);
  // C12 망가진 저장 카드는 줄 단위로 검사해 버리고, 홈은 그대로 그린다
  await A.evaluate(() => {
    const v = JSON.parse(localStorage.getItem('wm:cards') || '[]');
    v.unshift({ endedAt: 1, lines: [null] });
    v.push({ savedAt: 1, endedAt: 2, dictVersion: 'x', roleNames: { A: 'a', B: 'b' }, messageCount: { A: 0, B: 0 }, totalMoved: { AtoB: 0, BtoA: 0 }, lines: [{ headword: 1 }] });
    localStorage.setItem('wm:cards', JSON.stringify(v));
  });
  await A.reload();
  await A.locator('.home').waitFor();
  const nLi = await A.locator('.saved-cards li').count();
  const broken1 = await A.getByText('화면을 그리지 못했어요').count();
  await A.evaluate(() => localStorage.setItem('wm:cards', JSON.stringify([{ endedAt: 1, lines: [null] }])));
  await A.reload();
  await A.locator('.home').waitFor();
  const broken2 = await A.getByText('화면을 그리지 못했어요').count();
  s.ok(
    nLi === 1 && broken1 === 0 && broken2 === 0 && (await A.locator('.saved-cards').isHidden()) && (await A.locator('.home .big-actions button.primary').isVisible()),
    `C12 망가진 카드 2장 + 정상 1장 → 홈은 그려지고 정상 카드 ${nLi}장만, 망가진 카드뿐이면 카드 칸만 숨김(수정 전: "화면을 그리지 못했어요" 영구)`,
  );
  await consoleCheck(s);
}

// ===========================================================================
// E14 연결·화면 전환 견고성(C1·C3·C4·C8·C9·C11·C13·C15·C16·N1~N5) · 제한 끊김 백오프 · 새 오류 코드
// ===========================================================================

const homeCreateBtn = (P) => P.locator('.home .big-actions button.primary');
const seatKeys = (P) => P.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('wm:seat:')));
const sentOf = (P, t) => P.__rec.sent.filter((j) => j && j.t === t);
const homeStatus = (P) => P.locator('.actions-card .form-status').innerText();
/** 6단계 새 판 요청 표시('wm:rematchAsk:*') 키 수. 7단계부터 쓰지 않고 앱 시작 때 지운다(storage.ts clearLegacyRematchAsk) */
const legacyAskCount = (P) => P.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('wm:rematchAsk:')).length);

// ---------------------------------------------------------------------------
// 좌석 복구(7단계, 좌석 복구 계약 v2) 보조 — E14·E17·E18.
// 요청 키·재접속 키 원문은 확인 문구·세부(detail)에 넣지 않는다(같은지만 비교, 저장소 값은 화면 안에서 비교).
// ---------------------------------------------------------------------------

const REQ_KEY_RE = /^[A-Za-z0-9_-]{43}$/;
/** 요청을 보낸 뒤 연결이 끊겨 다시 연결되기를 기다리는 동안의 상태 문장(home.ts RESENDING_TEXT)의 일부 */
const RESENDING_PART = '다시 연결되면 같은 요청으로 이어서 보내요';
/** 저장소를 못 쓰는 브라우저 안내(home.ts NO_STORAGE_TEXT)의 앞부분 */
const NO_STORAGE_PART = '이 브라우저에서는 새로 고치거나 탭을 닫으면 좌석으로 돌아오지 못할 수 있어요';
/** 보류 기록에 있어도 되는 필드(R6: 원문 없음) */
const REQ_FIELDS = new Set(['at', 'gameId', 'key', 'kind', 'owner', 'params', 'purpose', 'released', 'touchedAt']);
const norm = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();

/** 이 기기 보류 요청 기록('wm:req:*') 요약(키 원문은 꺼내지 않음). 저장소가 막혀 있으면 null */
const reqRecs = (P) =>
  P.evaluate(() => {
    try {
      return Object.keys(localStorage)
        .filter((k) => k.startsWith('wm:req:'))
        .map((k) => {
          const v = JSON.parse(localStorage.getItem(k) || '{}');
          return { purpose: v.purpose, kind: v.kind, released: v.released === true, keyOk: /^[A-Za-z0-9_-]{43}$/.test(v.key || ''), fields: Object.keys(v).sort() };
        });
    } catch {
      return null;
    }
  });
/** 이 기기에 저장된 좌석(재접속 키 없이). 저장소가 막혀 있으면 null */
const seatsOf = (P) =>
  P.evaluate(() => {
    try {
      return Object.keys(localStorage)
        .filter((k) => k.startsWith('wm:seat:'))
        .map((k) => {
          const v = JSON.parse(localStorage.getItem(k) || '{}');
          return { roomId: v.roomId, seatId: v.seatId, code: v.code };
        });
    } catch {
      return null;
    }
  });
const seatIn = async (P, roomId) => (await seatsOf(P))?.find((x) => x.roomId === roomId) ?? null;
/** 저장된 좌석의 재접속 키가 그 요청 키와 같은가(R1: 요청 키 = 좌석 키). 키는 화면 안에서만 비교한다 */
const seatKeyIs = (P, roomId, key) =>
  typeof key !== 'string'
    ? Promise.resolve(false)
    : P.evaluate(
        ([id, k]) => {
          try {
            return JSON.parse(localStorage.getItem(`wm:seat:${id}`) || '{}').reconnectKey === k;
          } catch {
            return false;
          }
        },
        [roomId, key],
      );
/** 화면이 보낸 create·join·recover 프레임(서버에 닿았는지와 무관) */
const seatReqs = (P, t) => P.__rec.sent.filter((j) => j && j.t === t);
/** 모두 형식이 맞는 같은 요청 키인가 */
const sameKeys = (frames) => frames.length > 0 && frames.every((f) => REQ_KEY_RE.test(f.requestKey ?? '') && f.requestKey === frames[0].requestKey);
/** 서버가 그 reqId에 보낸 joined(화면에 전달했는지와 무관) */
const joinedOf = (P, reqId) => P.__rec.recv.filter((j) => j && j.t === 'joined' && j.reqId === reqId);
const errorsOf = (P, code) => P.__rec.recv.filter((j) => j && j.t === 'error' && j.code === code);
const endedStatus = (P) => P.locator('.page.ended .form-status').innerText().catch(() => '');

/**
 * 그 종류(create·join) 요청에 서버가 보낸 첫 joined를 화면에 주지 않는다(서버는 이미 커밋 = 응답만 유실). 반환 st.lost = {reqId, roomId, seatId, raw, conn}.
 * o.drop(기본 true): 곧바로 연결을 끊는다. o.refuseMs: 끊은 뒤 그만큼 다시 연결을 거절(기본 1000, 0이면 거절 안 함, null이면 풀 때까지).
 * drop=false면 끊지 않고 응답만 붙잡는다(st.deliver()로 늦게 화면에 줄 수 있다)
 */
function loseFirstJoined(P, t, o = {}) {
  const drop = o.drop !== false;
  const refuseMs = o.refuseMs === undefined ? 1000 : o.refuseMs;
  const st = { reqIds: new Set(), lost: null };
  P.__rec.control.onClientMessage = (j) => {
    if (j && j.t === t) st.reqIds.add(j.reqId);
    return undefined;
  };
  P.__rec.control.onServerMessage = (j, raw, conn) => {
    if (j && j.t === 'joined' && st.reqIds.has(j.reqId) && !st.lost) {
      st.lost = { reqId: j.reqId, roomId: j.result.roomId, seatId: j.result.seatId, raw, conn };
      if (drop) {
        if (refuseMs !== 0) P.__rec.control.refuse = true;
        setTimeout(() => dropConnection(P), 0);
        if (refuseMs) setTimeout(() => (P.__rec.control.refuse = false), refuseMs);
      }
      return 'handled';
    }
    return undefined;
  };
  st.deliver = () => st.lost.conn.ws.send(st.lost.raw);
  return st;
}

/** 그 종류 요청의 첫 프레임을 서버에 보내지 않고 붙잡는다. held.release()로 그 연결의 서버 쪽에 늦게 보낸다. keepServer면 화면 쪽이 닫혀도 서버 쪽 연결을 살려 둔다 */
function holdFirst(P, t, keepServer = false) {
  const held = { raw: null, srv: null, reqId: null };
  P.__rec.control.onClientMessage = (j, raw, conn) => {
    if (j && j.t === t && !held.raw) {
      held.raw = raw;
      held.srv = conn.srv;
      held.reqId = j.reqId;
      if (keepServer) conn.keepServer = true;
      return 'handled';
    }
    return undefined;
  };
  held.release = () => held.srv.send(held.raw);
  return held;
}

/** 가로채기 처리기를 모두 풀고 재연결 거절도 푼다 */
function clearTap(P) {
  P.__rec.control.onClientMessage = null;
  P.__rec.control.onServerMessage = null;
  P.__rec.control.refuse = false;
}

/**
 * 종료 화면 새 판 상자의 글자 변화를 window.__boxHist에 모은다(지금 글자부터, 60자까지).
 * 같은 순서로 window.__boxBtns에 그때 상자 안 단추 이름('|'로 이음, 없으면 '')을 남긴다('확인 중' 상자에 [들어가기]가 없는지 보려고)
 */
function boxSpy() {
  window.__boxHist = [];
  window.__boxBtns = [];
  const box = document.querySelector('.ended .rematch');
  let last = null;
  const tick = () => {
    const t = (box?.textContent || '').replace(/\s+/g, ' ').slice(0, 60);
    if (t === last) return;
    window.__boxHist.push((last = t));
    window.__boxBtns.push([...(box?.querySelectorAll('button') ?? [])].map((b) => (b.textContent || '').trim()).join('|'));
  };
  tick();
  new MutationObserver(tick).observe(box, { childList: true, subtree: true, characterData: true });
}
const boxHist = (P) => P.evaluate(() => window.__boxHist ?? []);
const boxBtns = (P) => P.evaluate(() => window.__boxBtns ?? []);

/** 부분 시나리오: 예외가 나도 실패 확인 하나로 남기고 다음 부분으로 넘어간다(수정 전 빌드에서 어느 확인이 깨지는지 모두 보이게) */
async function part(s, label, fn) {
  try {
    await fn();
  } catch (e) {
    s.ok(false, `${label} 예외: ${(e && e.message ? e.message : String(e)).split('\n')[0]}`);
  }
}

/** 이 시나리오 화면들이 보낸 요청 키가 서버 로그에 하나도 없는가(키·해시는 로그에 남기지 않는다, R8) */
async function keysNotInLog(s, srvs) {
  const keys = new Set();
  for (const p of s.pages) for (const j of p.__rec?.sent ?? []) if (j && typeof j.requestKey === 'string') keys.add(j.requestKey);
  let lines = [];
  for (const x of srvs) lines = lines.concat((await x.log().catch(() => ({ lines: [] }))).lines);
  const text = lines.join('\n');
  const leaked = [...keys].filter((k) => text.includes(k)).length;
  s.ok(keys.size > 0 && leaked === 0, `서버 로그 ${lines.length}줄에 이 시나리오의 요청 키(= 좌석 재접속 키) ${keys.size}개 중 ${leaked}개(키 원문 노출 없음)`);
}

/** 선택자에 맞는 요소(낭독 영역)의 글자 변경을 기록한다(window[key] = [바뀐 글자, …]). 빈 글자로 비우는 것은 세지 않는다 */
const liveSpy = (P, selector, key) =>
  P.evaluate(
    ([sel, k]) => {
      window[k] = [];
      const el = document.querySelector(sel);
      if (!el) return false;
      let last = el.textContent;
      new MutationObserver(() => {
        const t = el.textContent;
        if (t === last) return;
        last = t;
        if (t) window[k].push(t.slice(0, 60));
      }).observe(el, { childList: true, characterData: true, subtree: true });
      return true;
    },
    [selector, key],
  );
const liveLog = (P, key) => P.evaluate((k) => window[k] ?? [], key);
const FREE_WORDS = ['응', '그리고', '진짜', '정말', '지금', '오늘', '방금', '근데', '그래서', '하지만', '그래도', '그럼', '또', '더'];
/** 무료어로만 된 긴 문장(이동 없음, 200자 이하) */
function freeLine(n) {
  let out = '';
  for (let i = 0; out.length < n; i++) out += (out ? ' ' : '') + FREE_WORDS[i % FREE_WORDS.length];
  return out.slice(0, 200).trim();
}

/** 연결 배너의 [지금 다시 연결]을 누른다. 자동 재연결이 먼저 붙어 배너가 이미 사라졌으면 누르지 않는다(경합으로 click 시간 초과가 나지 않게) */
async function reconnectNow(P) {
  const btn = P.locator('.conn-banner:not([hidden]) button');
  if ((await btn.count()) === 0) return;
  await press(P, btn, { timeout: 2000 }).catch(() => {});
}

/** 화면의 작성기 거절 안내(.issue)가 보일 때까지 */
async function issueText(P, timeout = 4000) {
  return pollUntil(async () => (await P.locator('.composer .issue').isVisible()) && (await P.locator('.composer .issue').innerText()), timeout);
}

async function E14({ s, srv, H }) {
  s.note('데스크톱·Pixel 7 Chromium. page.routeWebSocket으로 연결 실패(refuse)·열리자마자 닫힘(flap)·응답 버리기·서버 대신 오류 프레임을 흉내. 시간은 context.clock·하니스 시계');

  // (1) C1 — 연결이 안 되는 동안 누른 [방 만들기]는 화면을 떠나면 취소된다
  const ctxP = await s.context('desktop');
  const P = await s.page(ctxP, 'P-offline');
  P.__rec.control.refuse = true;
  await P.goto(`${srv.base}/#/`);
  await liveSpy(P, '.actions-card .form-status', '__homeLive');
  await liveSpy(P, '#live', '__liveRegion');
  const nAtt1 = P.__rec.attempts.length;
  await homeCreateBtn(P).click();
  const st1 = await pollUntil(async () => {
    const t = await homeStatus(P);
    return t.includes('서버에 연결') ? t : null;
  }, 4000);
  s.ok(!!st1 && (await homeCreateBtn(P).getAttribute('aria-disabled')) === 'true', `C1 연결 실패 중 [방 만들기] → 홈에 연결 상태 "${st1}"(버튼은 aria-disabled)`);
  await sleep(3500);
  const homeLive = await liveLog(P, '__homeLive');
  const liveRegion1 = await liveLog(P, '__liveRegion');
  s.ok(
    P.__rec.attempts.length - nAtt1 >= 3 && homeLive.length === 1 && liveRegion1.length === 0,
    `N1 연결 시도 ${P.__rec.attempts.length - nAtt1}번 동안 홈 상태 문장(role=status) 변경 ${homeLive.length}번("연결 중"·"재연결 대기"를 한 문장으로), #live 중복 ${liveRegion1.length}번`,
    JSON.stringify(homeLive),
  );
  const attemptsBefore = P.__rec.attempts.length;
  await P.getByRole('link', { name: '60초 혼자 연습' }).click();
  await P.locator('#practice-input').waitFor();
  P.__rec.control.refuse = false;
  await sleep(3000);
  const attemptsAfter = P.__rec.attempts.length;
  s.ok(
    P.url().endsWith('#/practice') && (await seatKeys(P)).length === 0 && sentOf(P, 'create').length === 0 && P.__rec.conns.length === 0 && attemptsAfter - attemptsBefore <= 1 && (await reqRecs(P)).length === 0,
    `C1 화면을 떠나면 보내지 못한 방 만들기 취소: 연결이 돌아와도 #/practice 그대로, 좌석 저장 0, create 프레임 0, 연결 시도 멈춤(${attemptsBefore} → 3초 뒤 ${attemptsAfter}), 한 번도 싣지 않은 요청의 보류 기록 0(R6)`,
  );

  // (2) C1 — 입장도 같다(몰래 좌석 차지 없음)
  const ctxA = await s.context('desktop');
  const ctxB = await s.context('desktop');
  const A = await s.page(ctxA, 'A');
  const B = await s.page(ctxB, 'B');
  const { code, roomId } = await createRoom(srv, A);
  const ctxQ = await s.context('pixel7');
  const Q = await s.page(ctxQ, 'Q-offline');
  Q.__rec.control.refuse = true;
  await Q.goto(`${srv.base}/#/join/${code}`);
  const jt = await pollUntil(async () => {
    const t = await Q.locator('main [role="status"]').innerText();
    return t.includes('서버에 연결') ? t : null;
  }, 4000);
  await liveSpy(Q, 'main [role="status"]', '__joinLive');
  const nAttQ = Q.__rec.attempts.length;
  await sleep(4500);
  const joinLive = await liveLog(Q, '__joinLive');
  s.ok(!!jt && Q.__rec.attempts.length - nAttQ >= 2 && joinLive.length === 0, `C1·N1 입장 화면에도 연결 상태: "${jt}", 그 뒤 연결 시도 ${Q.__rec.attempts.length - nAttQ}번 동안 문장 변경 ${joinLive.length}번`);
  await press(Q, Q.getByRole('link', { name: '그만두고 처음 화면으로' }));
  await homeCreateBtn(Q).waitFor();
  Q.__rec.control.refuse = false;
  await sleep(2500);
  const seatRow = (await A.locator('.seat-row').nth(1).innerText()).replace(/\s+/g, ' ');
  s.ok(
    seatRow.includes('아직 안 들어옴') && sentOf(Q, 'join').length === 0 && (await seatKeys(Q)).length === 0 && (await reqRecs(Q)).length === 0,
    `C1 입장을 그만두면 연결이 돌아와도 좌석을 차지하지 않음(A 로비 "${seatRow}", join 프레임 0, 보류 기록 0)`,
  );

  // (3) C1 — 15초 안에 연결되지 않으면 실패로 알리고 재연결을 멈춘다(브라우저 시계)
  const ctxT = await s.context('desktop');
  const T = await s.page(ctxT, 'T-timeout');
  await T.clock.install();
  T.__rec.control.refuse = true;
  await T.goto(`${srv.base}/#/`);
  await liveSpy(T, '.actions-card .form-status', '__homeLive');
  await liveSpy(T, '#live', '__liveRegion');
  await homeCreateBtn(T).click();
  await sleep(300);
  await T.clock.runFor(16_000);
  const tmsg = await pollUntil(async () => {
    const t = await homeStatus(T);
    return t.includes('연결을 확인한 뒤 다시 눌러 주세요') ? t : null;
  }, 4000);
  await sleep(300);
  const n0 = T.__rec.attempts.length;
  await T.clock.runFor(30_000);
  await sleep(500);
  const n1 = T.__rec.attempts.length;
  s.ok(
    !!tmsg && (await homeCreateBtn(T).getAttribute('aria-disabled')) === null && n1 === n0 && sentOf(T, 'create').length === 0,
    `C1 15초 안에 연결되지 않으면 "${tmsg}", [방 만들기] 다시 누를 수 있음, 그 뒤 30초 동안 재연결 시도 없음(${n0} → ${n1})`,
  );
  const tLive = await liveLog(T, '__homeLive');
  const tRegion = await liveLog(T, '__liveRegion');
  s.ok(
    tLive.length === 2 && tRegion.length === 0,
    `N1 15초 동안 상태 문장 변경 ${tLive.length}번(연결 중 → 실패), 실패 안내를 #live 에 다시 쓰지 않음(${tRegion.length}번, 두 번 읽힘 없음)`,
    JSON.stringify({ tLive, tRegion }),
  );
  await ctxT.close();

  // 대화방 R
  await joinByLink(srv, B, code);
  await A.locator('.seat-row').nth(1).getByText('● 들어옴').waitFor();
  await startBoth(A, B);
  s.ok(true, '대화방 R: 둘 다 [시작]');
  const roomUrl = `${srv.base}/#/room/${roomId}`;

  // (3b) N3 — 이 기기에 그 코드의 좌석이 있는 #/join/CODE(좌석 복귀 경로)도 15초 안에 복귀하지 못하면 실패 화면 [다시 시도]
  const BQ = await s.page(ctxB, 'B-join-known');
  await BQ.clock.install();
  BQ.__rec.control.refuse = true;
  await BQ.goto(`${srv.base}/#/join/${code}`);
  const kt = await mustPoll(async () => {
    const t = await BQ.locator('main [role="status"]').innerText().catch(() => '');
    return t.includes('좌석으로 돌아가는 중') ? t : null;
  }, 4000, '복귀 경로 상태 문장');
  await liveSpy(BQ, 'main [role="status"]', '__knownLive');
  const nK0 = BQ.__rec.attempts.length;
  await sleep(5000);
  const knownLive = await liveLog(BQ, '__knownLive');
  const nK1 = BQ.__rec.attempts.length;
  await BQ.clock.runFor(11_000);
  await BQ.getByRole('heading', { name: '들어가지 못했어요' }).waitFor({ timeout: 4000 });
  const kBody = await BQ.locator('main').innerText();
  await sleep(200);
  const nK2 = BQ.__rec.attempts.length;
  await BQ.clock.runFor(30_000);
  await sleep(300);
  const nK3 = BQ.__rec.attempts.length;
  s.ok(
    nK1 - nK0 >= 2 && knownLive.length === 0 && kBody.includes('서버에 연결하지 못했어요') && (await BQ.getByRole('button', { name: '다시 시도' }).count()) === 1 && nK3 === nK2,
    `N3 좌석 복귀 경로: "${kt}" → 연결 시도 ${nK1 - nK0}번 동안 문장 그대로 → 15초 뒤 "들어가지 못했어요"+[다시 시도], 그 뒤 30초 재연결 시도 ${nK3 - nK2}번`,
  );
  BQ.__rec.control.refuse = false;
  await press(BQ, BQ.getByRole('button', { name: '다시 시도' }));
  await BQ.locator('.chat-layout').waitFor({ timeout: 8000 });
  s.ok(BQ.url().includes(`#/room/${roomId}`), 'N3 연결이 돌아온 뒤 [다시 시도] → 같은 좌석으로 복귀(대화 화면)');
  await BQ.close();

  // (4) C8 — 연결 배너: 상태 문장은 상태가 바뀔 때만, 초 읽기는 aria-hidden, [지금 다시 연결] 재사용
  const A2 = await s.page(ctxA, 'A2-banner');
  await A2.goto(roomUrl);
  await A2.locator('.chat-layout').waitFor();
  await A2.evaluate(() => {
    window.__bannerMuts = 0;
    window.__countMuts = 0;
    const st = document.querySelector('.conn-banner [role="status"]');
    const cnt = document.querySelector('.conn-banner .conn-count');
    new MutationObserver(() => (window.__bannerMuts += 1)).observe(st, { childList: true, characterData: true, subtree: true });
    new MutationObserver(() => (window.__countMuts += 1)).observe(cnt, { childList: true, characterData: true, subtree: true });
  });
  A2.__rec.control.refuse = true;
  dropConnection(A2);
  const retry = A2.locator('.conn-banner button');
  await retry.waitFor({ timeout: 5000 });
  await retry.focus();
  const retryHandle = await retry.elementHandle();
  await sleep(2200);
  const stillFocused = await A2.evaluate((b) => document.activeElement === b && b.isConnected, retryHandle);
  await sleep(3000);
  const muts = await A2.evaluate(() => ({ status: window.__bannerMuts, count: window.__countMuts }));
  const roleStatusN = await A2.locator('.conn-banner [role="status"]').count();
  const countHidden = await A2.locator('.conn-banner .conn-count').getAttribute('aria-hidden');
  s.ok(
    stillFocused && muts.status <= 2 && muts.count >= 2 && roleStatusN === 1 && countHidden === 'true',
    `C8 끊김 5초: role=status 문장 변경 ${muts.status}번(상태가 바뀔 때만), 초 읽기(aria-hidden) ${muts.count}번, [지금 다시 연결] 같은 버튼에 포커스 유지`,
    JSON.stringify({ stillFocused, muts, roleStatusN, countHidden }),
  );
  A2.__rec.control.refuse = false;
  await A2.keyboard.press('Enter');
  const back2 = await pollUntil(() => A2.locator('.conn-banner').isHidden(), 6000);
  s.ok(back2, '[지금 다시 연결](키보드 Enter) → 다시 연결, 배너 사라짐');
  await A2.close();

  // (5) C9 — 열리자마자 닫히는 연결에서도 지수 백오프, 좌석 복귀가 성공하면 초기화
  const A3 = await s.page(ctxA, 'A3-flap');
  A3.__rec.control.flapMs = 50;
  const t0 = Date.now();
  await A3.goto(roomUrl);
  await sleep(7000);
  const times = A3.__rec.attempts.filter((t) => t >= t0);
  const gaps = times.slice(1).map((t, i) => t - times[i]);
  s.ok(
    times.length >= 3 && times.length <= 6 && gaps.length >= 2 && gaps[gaps.length - 1] >= 1400 && gaps[gaps.length - 1] > gaps[0] * 1.8,
    `C9 열리자마자(50ms) 닫히는 연결: 7초 동안 연결 시도 ${times.length}번, 간격 ${gaps.join(', ')}ms(늘어남, 수정 전 0.5초 고정 약 14번)`,
  );
  A3.__rec.control.flapMs = 0;
  // 막 예약된 자동 재연결이 먼저 붙어 배너가 사라질 수 있다(그때는 누를 단추가 없다): 보일 때만 누른다
  await reconnectNow(A3);
  await A3.locator('.chat-layout').waitFor({ timeout: 8000 });
  await pollUntil(() => A3.locator('.conn-banner').isHidden(), 4000);
  const tDrop = Date.now();
  dropConnection(A3);
  const nextAt = await pollUntil(() => A3.__rec.attempts.find((t) => t > tDrop), 4000);
  s.ok(!!nextAt && nextAt - tDrop < 1000, `C9 좌석 복귀(joined) 뒤 백오프 초기화: 다음 끊김의 첫 재연결 ${nextAt ? nextAt - tDrop : '-'}ms 뒤`);
  await pollUntil(() => A3.locator('.conn-banner').isHidden(), 4000);
  await A3.close();

  // (5b) 서버가 제한으로 닫은 연결(1008 정책·프레임 홍수, 1009 메시지 너무 큼, 1013 연결 수 상한): 곧바로 다시 붙지 않는다.
  //      첫 재연결은 3초 남짓 뒤, 거듭되면 두 배. 좌석 복귀가 성공해도 벌점은 연결이 5초 안정적으로 열려 있어야 풀린다(재연결 폭주 방지)
  const A4 = await s.page(ctxA, 'A4-limit');
  await A4.goto(roomUrl);
  await A4.locator('.chat-layout').waitFor();
  await pollUntil(() => A4.locator('.conn-banner').isHidden(), 4000);
  const limitGap = async (closeCode) => {
    const nConn = A4.__rec.conns.length;
    const tDrop = Date.now();
    dropConnection(A4, closeCode);
    const next = await pollUntil(() => A4.__rec.attempts.find((t) => t > tDrop), 15_000);
    await pollUntil(async () => A4.__rec.conns.length > nConn && (await A4.locator('.conn-banner').isHidden()), 8000);
    return next ? next - tDrop : -1;
  };
  const g1 = await limitGap(1008);
  const g2 = await limitGap(1008);
  s.ok(
    g1 >= 2000 && g2 >= 4000 && g2 > g1 && (await A4.locator('.chat-layout').isVisible()),
    `서버가 1008로 닫으면 첫 재연결 ${g1}ms 뒤, 복귀 직후(5초 안) 또 1008이면 ${g2}ms 뒤(늘어남, 수정 전: 좌석 복귀 뒤 0.5초), 복귀 뒤 대화 화면 그대로`,
  );
  await sleep(5500);
  let held1009 = null;
  A4.__rec.control.onClientMessage = (j) => {
    if (isSendCmd(j) && !held1009) {
      held1009 = j.env.commandId;
      setTimeout(() => dropConnection(A4, 1009), 0);
      return 'handled';
    }
    return undefined;
  };
  const nMsg9 = (await srv.room(roomId)).messageCount;
  const t9 = Date.now();
  await A4.locator('#chat-input').fill('고마워');
  await A4.locator('.send-btn').click();
  const it9 = await issueText(A4, 6000);
  A4.__rec.control.onClientMessage = null;
  await pollUntil(() => A4.locator('.conn-banner').isHidden(), 10_000);
  await sleep(1000);
  const same9 = sendCmds(A4).filter((f) => f.env.commandId === held1009).length;
  const first9 = A4.__rec.attempts.find((t) => t > t9);
  s.ok(
    !!it9 && it9.includes('너무 커서') && (await A4.locator('#chat-input').inputValue()) === '고마워' && same9 === 1 && (await srv.room(roomId)).messageCount === nMsg9 && !!first9 && first9 - t9 >= 2000,
    `서버가 1009(메시지 너무 큼)로 닫으면 답을 못 받은 send를 같은 봉투로 다시 보내지 않고 "${it9}"(초안 유지, 같은 commandId ${same9}번), 재연결 ${first9 ? first9 - t9 : '-'}ms 뒤`,
  );
  await A4.locator('#chat-input').fill('');
  await sleep(5500);
  A4.__rec.control.refuse = true;
  A4.__rec.control.refuseCode = 1013;
  const t13 = Date.now();
  dropConnection(A4, 1013);
  // 벌점 중의 화면 복귀·온라인 사건은 예약된 재연결을 앞당기지 않는다
  await sleep(800);
  await A4.evaluate(() => {
    for (let i = 0; i < 5; i++) {
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('online'));
    }
  });
  await sleep(11_200);
  const att13 = A4.__rec.attempts.filter((t) => t > t13);
  const gaps13 = att13.map((t, i) => t - (i === 0 ? t13 : att13[i - 1]));
  s.ok(
    att13.length === 2 && gaps13[0] >= 2000 && gaps13[1] >= 4000,
    `서버가 연결마다 1013(연결 수 상한)으로 닫아도 12초 동안 연결 시도 ${att13.length}번, 간격 ${gaps13.join(', ')}ms — 0.8초 뒤 화면 복귀·온라인 사건 10번도 앞당기지 않음(수정 전: 0.5초부터 두 배 간격으로 4번)`,
  );
  A4.__rec.control.refuse = false;
  A4.__rec.control.refuseCode = 0;
  await reconnectNow(A4);
  await pollUntil(() => A4.locator('.conn-banner').isHidden(), 6000);
  await A4.close();

  // (6) 새 오류 코드: RATE_LIMITED 자동 재시도 · TOO_MANY_COMMANDS · COMMAND_ID_REUSED · MESSAGE_LIMIT
  let limited = null;
  A.__rec.control.onClientMessage = (j, raw, conn) => {
    if (isSendCmd(j) && !limited) {
      limited = { at: Date.now(), id: j.env.commandId };
      fakeError(conn, j.reqId, 'RATE_LIMITED', '요청이 너무 잦아요. 잠시 뒤 다시 시도해 주세요.');
      return 'handled';
    }
    return undefined;
  };
  const nS0 = sendCmds(A).length;
  await A.locator('#chat-input').fill('저녁 먹었어?');
  await A.locator('.send-btn').click();
  await A.locator('.msg.mine').first().waitFor({ timeout: 8000 });
  A.__rec.control.onClientMessage = null;
  const rlFrames = sendCmds(A).slice(nS0);
  const rlTimes = A.__rec.sentAt.filter((_, i) => isSendCmd(A.__rec.sent[i])).slice(nS0);
  const rlGap = rlTimes.length >= 2 ? rlTimes[1] - rlTimes[0] : -1;
  const stR = await srv.room(roomId);
  s.ok(
    rlFrames.length === 2 && rlFrames[0].env.commandId === rlFrames[1].env.commandId && rlGap >= 400 && rlGap <= 2600 && stR.messageCount === 1 && (await A.locator('#chat-input').inputValue()) === '',
    `RATE_LIMITED(명령): ${rlGap}ms 뒤 같은 봉투(같은 commandId ${rlFrames[0]?.env.commandId})로 자동 재전송 → 수락 1번, 서버 메시지 ${stR.messageCount}`,
  );
  const fakeOnce = (code, msg) => {
    let done = false;
    A.__rec.control.onClientMessage = (j, raw, conn) => {
      if (isSendCmd(j) && !done) {
        done = true;
        fakeError(conn, j.reqId, code, msg);
        return 'handled';
      }
      return undefined;
    };
  };
  for (const [code, msg, expect] of [
    ['TOO_MANY_COMMANDS', '이 방에서 보낼 수 있는 명령 수를 넘었어요.', '이 방에서 보낼 수 있는 요청 수를 넘었어요.'],
    ['COMMAND_ID_REUSED', '같은 명령 번호를 다른 명령에 쓸 수 없어요.', '요청 번호가 겹쳐 처리하지 않았어요.'],
  ]) {
    fakeOnce(code, msg);
    const n0c = sendCmds(A).length;
    await A.locator('#chat-input').fill('응');
    await A.locator('.send-btn').click();
    const it = await issueText(A);
    await sleep(2500);
    s.ok(
      !!it && it.includes(expect) && it.includes('초안은 그대로') && (await A.locator('#chat-input').inputValue()) === '응' && sendCmds(A).length === n0c + 1,
      `${code}: 한국어 안내 "${it}", 초안 "응" 유지, 자동 재전송 없음`,
    );
    A.__rec.control.onClientMessage = null;
  }
  {
    let done = false;
    A.__rec.control.onClientMessage = (j, raw, conn) => {
      if (isSendCmd(j) && !done) {
        done = true;
        const v = j.env.expectedVersion;
        conn.ws.send(
          JSON.stringify({
            t: 'cmdResult',
            reqId: j.reqId,
            response: { outcome: { commandId: j.env.commandId, type: 'send', status: 'rejected', code: 'MESSAGE_LIMIT', message: '방당 메시지 상한에 닿았어요.', versionAfter: v, at: Date.now() }, duplicate: false, version: v, view: null },
          }),
        );
        return 'handled';
      }
      return undefined;
    };
    await A.locator('#chat-input').fill('고마워');
    await A.locator('.send-btn').click();
    const it = await issueText(A);
    s.ok(!!it && it.includes('메시지 수 상한(300개)') && it.includes('초안은 그대로') && (await A.locator('#chat-input').inputValue()) === '고마워', `MESSAGE_LIMIT(어댑터 거절): "${it}", 초안 유지`);
    A.__rec.control.onClientMessage = null;
    await A.locator('#chat-input').fill('');
  }

  // (7) C16 — 좌석이 없는 방 화면으로 옮기면 앞 방 연결을 놓는다
  const presB = () => B.locator('.presence').innerText();
  s.ok((await presB()).includes('접속 중'), 'B 화면: 서진 접속 중');
  await A.evaluate(() => {
    location.hash = '#/room/zzzzzzzzzzzzzzzzzzzz';
  });
  await A.getByRole('heading', { name: '이 기기에는 이 방의 좌석 정보가 없어요' }).waitFor();
  const offB = await pollUntil(async () => (await presB()).includes('연결 끊김'), 5000);
  s.ok(offB, 'C16 좌석 없는 방 주소로 옮기면 앞 방 연결을 놓음 → B 화면 "서진 ✕ 연결 끊김"');

  // (8) C3 — 열린 대화상자는 주소가 바뀌거나 단계가 바뀌면 닫힌다
  await A.goto(roomUrl);
  await A.locator('.chat-layout').waitFor();
  await A.locator('.composer .actions').getByRole('button', { name: '손 내밀기' }).click();
  await A.locator('dialog[open]').waitFor();
  await A.evaluate(() => {
    location.hash = '#/';
  });
  await homeCreateBtn(A).waitFor();
  await sleep(200);
  s.ok((await A.locator('dialog').count()) === 0, 'C3 [손 내밀기] 서랍을 연 채 처음 화면으로 → 서랍 닫힘(홈 위에 남지 않음)');
  await A.goto(roomUrl);
  await A.locator('.chat-layout').waitFor();
  await A.locator('#chat-input').fill('미안해');
  await A.locator('.composer .actions').getByRole('button', { name: '낱말로 만들기' }).click();
  await A.locator('dialog[open] .draft-mini').waitFor();
  await endNow(B);
  await A.locator('.receipt-table').waitFor();
  await sleep(300);
  s.ok(
    (await A.locator('dialog').count()) === 0 && (await A.locator('.draft-mini').count()) === 0 && (await A.locator('textarea').count()) === 0,
    'C3 A가 [낱말로 만들기] 서랍을 연 채 B가 끝냄 → A 종료 화면 위에 서랍·초안 없음',
  );

  // (9) C15(7단계 갱신, 좌석 복구 계약 v2 R1·R3·R6) — 새 판 요청의 응답만 끊김으로 사라짐(서버는 이미 새 판을 만들고 커밋).
  //     6단계: '확인 중' → 다시 연결된 뒤 '누가 열었는지 확인하지 못했어요'(그 상자의 [들어가기]가 내 판의 B 좌석을 차지할 수 있었다, ACCEPTANCE 8.2-1·22).
  //     7단계: 화면이 기다리는 동안 다시 연결되는 대로 **같은 reqId·같은 요청 키**로 다시 보낸다 → 서버는 다시 실행하지 않고 처음 배정한
  //     A 좌석을 돌려준다(recovered) → 곧바로 새 판 로비. 새 판 방은 하나, B 좌석은 비어 있다
  const nC9 = seatReqs(A, 'create').length;
  const lostR = loseFirstJoined(A, 'create', { refuseMs: 1000 });
  const c9a = await srv.counts();
  await A.getByRole('button', { name: '새 판 열기' }).click();
  const resending9 = await pollUntil(async () => (await endedStatus(A)).includes(RESENDING_PART), 5000);
  await A.locator('.big-code').waitFor({ timeout: 10_000 });
  clearTap(A);
  const newCode = (await A.locator('.big-code').innerText()).trim();
  const newRoomId = roomIdOf(A);
  const stOld = await srv.room(roomId);
  const stNew = await srv.room(newRoomId);
  const c9b = await srv.counts();
  const creates9 = seatReqs(A, 'create').slice(nC9);
  const joined9 = lostR.lost ? joinedOf(A, lostR.lost.reqId) : [];
  s.ok(
    !!lostR.lost &&
      resending9 &&
      creates9.length === 2 &&
      creates9[0].reqId === creates9[1].reqId &&
      sameKeys(creates9) &&
      joined9.length === 2 &&
      joined9[1].result.recovered === true &&
      newRoomId === lostR.lost.roomId &&
      stOld.room?.rematch_code === newCode &&
      sameJson(stNew.seatIds, ['A']) &&
      c9b.rooms - c9a.rooms === 1 &&
      (await seatIn(A, newRoomId))?.seatId === 'A' &&
      (await reqRecs(A)).length === 0,
    `C15 새 판 응답만 유실(서버 커밋 뒤 끊김) → 상태 줄 "…${RESENDING_PART}…" → 같은 reqId·같은 요청 키로 create ${creates9.length}번 → 두 번째 응답 recovered → 새 판 로비(코드 ${newCode}, A 좌석). 서버 새 판 방 +${c9b.rooms - c9a.rooms}, 좌석 ${(stNew.seatIds ?? []).join('')}(B 비어 있음), 보류 기록 0`,
    JSON.stringify({ resending9, creates: creates9.length, joined: joined9.map((j) => j.result.recovered === true), seatIds: stNew.seatIds, rooms: c9b.rooms - c9a.rooms }),
  );
  // 요청하지 않은 B는 그대로 '상대가 새 판을 열었어요'. N2: B가 [들어가기]에 포커스를 둔 채 옛 방 뷰가 와도(A 기기 다른 탭이 옛 방을 열었다 닫음)
  // 상자를 다시 그리지 않는다. 그 A 다른 탭의 옛 방 종료 화면은 이 기기에 새 판 좌석이 있으므로 '새 판을 열었어요'
  const bNote = norm(await B.locator('.rematch').innerText());
  await B.locator('.rematch').getByRole('button', { name: '들어가기' }).focus();
  const nViewB = B.__rec.recv.filter((j) => j && j.t === 'view').length;
  const Aold = await s.page(ctxA, 'A-oldroom');
  await Aold.goto(roomUrl);
  await Aold.locator('.receipt-table').waitFor();
  const aOldBox = await pollUntil(async () => {
    const t = norm(await Aold.locator('.rematch').innerText());
    return t.includes(newCode) ? t : null;
  }, 5000);
  await mustPoll(() => B.__rec.recv.filter((j) => j && j.t === 'view').length >= nViewB + 1, 5000, 'A 접속 변화 뷰');
  await Aold.close();
  await sleep(300);
  const focB = await B.evaluate(() => `${document.activeElement?.tagName} ${(document.activeElement?.textContent || '').trim()}`);
  s.ok(
    bNote.includes(`상대가 새 판을 열었어요: 코드 ${newCode}`) && focB === 'BUTTON 들어가기' && !!aOldBox && aOldBox.startsWith(`새 판을 열었어요: 코드 ${newCode}`),
    `요청하지 않은 B는 "상대가 새 판을 열었어요: 코드 ${newCode}", N2 옛 방 뷰가 ${B.__rec.recv.filter((j) => j && j.t === 'view').length - nViewB}개 와도 B 포커스 "${focB}" 유지. A 기기 다른 탭의 옛 방 종료 화면은 "${aOldBox ?? '-'}"`,
  );

  // (10) C4·C11 — 끊긴 채 시간이 지나면 원문·손 내밀기를 화면에서 지운다 + 종료 뒤 늦은 send 는 ROOM_CLOSED → 종료 화면
  const ctxC = await s.context('desktop');
  const ctxD = await s.context('desktop');
  const C = await s.page(ctxC, 'C');
  const D = await s.page(ctxD, 'D');
  const R3 = await setupRoom(s, srv, C, D, { label: '시간 방' });
  await sendText(C, D, '저녁 먹었어?');
  await C.locator('.composer .actions').getByRole('button', { name: '손 내밀기' }).click();
  await C.locator('dialog[open] input[type="search"]').fill('미안');
  await C.locator('dialog[open] .lex-btn').filter({ has: C.locator('.lex-name', { hasText: /^미안$/ }) }).first().click();
  await D.locator('.signal.theirs').waitFor();
  const E = await s.page(ctxD, 'E-offline-clock');
  await E.clock.install();
  await E.goto(`${srv.base}/#/room/${R3.roomId}`);
  await E.locator('.msg.theirs .msg-text').waitFor();
  await E.locator('.signal.theirs').waitFor();
  E.__rec.control.refuse = true;
  dropConnection(E);
  await E.locator('.conn-banner:not([hidden])').waitFor();
  await E.clock.fastForward('25:00');
  await sleep(500);
  const lc = await E.locator('.lastcall').innerText().catch(() => '');
  s.ok(
    (await E.locator('.msg-text').count()) === 0 && (await E.locator('.signal').count()) === 0 && lc.includes('연결되면 집계 영수증을 보여 드려요') && (await E.locator('.timer-num').innerText()) === '00:00',
    `C4 연결이 끊긴 채 서버 시각으로 20분이 지나면 원문 0개·손 내밀기 0개, 안내 "${lc.trim()}"`,
  );
  s.ok(
    (await E.locator('.msg-list .empty:not(.timeup)').count()) === 0 && (await E.locator('.msg-list .timeup').isVisible()) && (await E.locator('.send-btn').isDisabled()),
    `C11 빈 목록 문구 대신 "${await E.locator('.msg-list .timeup').innerText()}", 보내기 막힘`,
  );
  // N4: 그 상태에서 열리자마자(300ms) 닫히는 연결이 거듭돼도 시간 종료 안내(role=status)는 좌석 복귀 전까지 바뀌지 않는다
  await liveSpy(E, '.lastcall', '__lastcallLive');
  E.__rec.control.refuse = false;
  E.__rec.control.flapMs = 300;
  const nE0 = E.__rec.attempts.length;
  for (let i = 0; i < 3; i++) {
    await E.locator('.conn-banner button').click();
    await sleep(900);
  }
  const lcLive = await liveLog(E, '__lastcallLive');
  const nE1 = E.__rec.attempts.length;
  s.ok(
    nE1 - nE0 >= 3 && lcLive.length === 0 && (await E.locator('.lastcall').innerText()).includes('연결되면 집계 영수증을 보여 드려요'),
    `N4 시간 종료 뒤 열렸다 곧 닫히는 연결 ${nE1 - nE0}번: 안내 문장 변경 ${lcLive.length}번(좌석 복귀 전에는 "곧 집계 영수증"으로 바꾸지 않음)`,
    JSON.stringify(lcLive),
  );
  E.__rec.control.flapMs = 0;
  await E.close();
  // 늦은 send: C는 서버가 보내는 뷰를 붙잡아(화면은 대화 중) D가 끝낸 뒤 보낸다
  C.__rec.control.onServerMessage = (j) => (j && j.t === 'view' ? 'handled' : undefined);
  await endNow(D);
  await D.locator('.receipt-table').waitFor();
  await sleep(300);
  const stillChat = await C.locator('.chat-layout').isVisible();
  const nLate = sendResults(C).length;
  await C.locator('#chat-input').fill('고마워');
  await C.locator('.send-btn').click();
  const late = await mustPoll(() => sendResults(C)[nLate], 5000, '늦은 send 결과');
  await C.locator('.receipt-table').waitFor({ timeout: 5000 });
  C.__rec.control.onServerMessage = null;
  s.ok(
    stillChat && late.response.outcome.code === 'ROOM_CLOSED' && (await C.getByRole('heading', { name: /대화가 끝났어요/ }).count()) === 1 && (await C.locator('dialog').count()) === 0,
    `종료 뒤 늦은 send → 서버 ${late.response.outcome.code}(STALE 아님), 응답의 뷰로 자연스럽게 종료 화면`,
  );

  // (10b) N2(7단계 갱신) — 새 판 요청(create)이 서버에 닿기 전에 끊김. 6단계: '확인 중' → 다시 연결된 뒤 '열리지 않음' + [새 판 열기].
  //       7단계: 화면이 기다리는 동안 다시 연결되면 같은 reqId·같은 요청 키로 다시 보낸다 → 서버에는 그것이 처음 실행이라 새 판 하나가 열린다.
  //       기다리는 동안 [새 판 열기]는 누를 수 없고(aria-disabled) 키보드 포커스는 그 단추에 남는다
  let dropped10b = 0;
  C.__rec.control.onClientMessage = (j) => {
    if (j && j.t === 'create' && dropped10b === 0) {
      dropped10b += 1;
      C.__rec.control.refuse = true;
      setTimeout(() => dropConnection(C), 0);
      return 'handled';
    }
    return undefined;
  };
  const c10a = await srv.counts();
  const nC10b = seatReqs(C, 'create').length;
  await C.getByRole('button', { name: '새 판 열기' }).focus();
  await C.keyboard.press('Enter');
  const res10b = await pollUntil(async () => (await endedStatus(C)).includes(RESENDING_PART), 5000);
  const focChk = await focusDesc(C);
  const busy10b = await C.locator('.rematch-open').getAttribute('aria-disabled');
  await sleep(800);
  clearTap(C);
  await C.locator('.big-code').waitFor({ timeout: 10_000 });
  const creates10b = seatReqs(C, 'create').slice(nC10b);
  const joined10b = joinedOf(C, creates10b[0]?.reqId);
  const stR3 = await srv.room(R3.roomId);
  const c10b = await srv.counts();
  const cCode = (await C.locator('.big-code').innerText()).trim();
  s.ok(
    dropped10b === 1 &&
      res10b &&
      focChk.includes('새 판 열기') &&
      busy10b === 'true' &&
      creates10b.length === 2 &&
      creates10b[0].reqId === creates10b[1].reqId &&
      sameKeys(creates10b) &&
      joined10b.length === 1 &&
      joined10b[0].result.recovered !== true &&
      c10b.rooms - c10a.rooms === 1 &&
      stR3.room?.rematch_code === cCode &&
      (await reqRecs(C)).length === 0,
    `N2 create가 서버에 닿기 전 끊김 → 상태 줄 "…${RESENDING_PART}…", [새 판 열기] aria-disabled·포커스 "${focChk}" → 다시 연결되면 같은 요청 키로 다시 보냄(create ${creates10b.length}번, 서버에는 첫 실행) → 새 판 로비(코드 ${cCode}), 새 판 방 +${c10b.rooms - c10a.rooms}`,
  );

  // (10c) 클라이언트 N5(a·b)(7단계 갱신) — create가 서버에 닿지 않은 채 15초 안에 다시 연결되지 않으면 결과 미확인(UNCONFIRMED, 기록은 남김).
  //       다시 연결되면 recover(abandon)로 확인 → 서버에 없음(늦게 온 원래 요청도 실행되지 않게 묘비) → '새 판이 열리지 않았어요'.
  //       그 뒤 상대가 새 판을 열면 상자는 '상대가 새 판을 열었어요'(이 기기 요청이 열지 않았음을 서버에서 확인했으므로 단정해도 맞다),
  //       상태 줄도 상자와 같은 사실, 새 판 코드 낭독 1번, 키보드 포커스 [들어가기]. 6단계의 '누가 열었는지 모름'은 없다
  const ctxG = await s.context('desktop');
  const ctxK = await s.context('desktop');
  await ctxG.clock.install();
  const G = await s.page(ctxG, 'G-clock');
  const K = await s.page(ctxK, 'K');
  await setupRoom(s, srv, G, K, { label: 'N5 방' });
  await endNow(K);
  await G.locator('.receipt-table').waitFor();
  await K.locator('.receipt-table').waitFor();
  const c10c0 = await srv.counts();
  G.__rec.control.onClientMessage = (j) => {
    if (j && j.t === 'create') {
      G.__rec.control.refuse = true;
      setTimeout(() => dropConnection(G), 0);
      return 'handled';
    }
    return undefined;
  };
  await G.getByRole('button', { name: '새 판 열기' }).focus();
  await G.keyboard.press('Enter');
  await mustPoll(async () => (await endedStatus(G)).includes(RESENDING_PART), 5000, 'N5 다시 보낼 차례 안내');
  await G.clock.runFor(16_000);
  const unconfG = await mustPoll(async () => {
    const t = await endedStatus(G);
    return t.includes('아직 확인하지 못했어요') ? t : null;
  }, 5000, 'N5 결과 미확인 안내');
  const recsG = await reqRecs(G);
  clearTap(G);
  // 배너 [지금 다시 연결]을 누르면 키보드 포커스가 그 단추로 옮겨 가므로 누르지 않고, 예약된 자동 재연결을 시계로 당긴다
  await G.clock.runFor(11_000);
  await mustPoll(async () => (await endedStatus(G)).includes('새 판이 열리지 않았어요'), 10_000, 'N5 열리지 않음 확인');
  const c10c1 = await srv.counts();
  const recoverG = seatReqs(G, 'recover');
  const focG0 = await focusDesc(G);
  s.ok(
    recsG?.length === 1 &&
      recsG[0].released &&
      recoverG.length === 1 &&
      recoverG[0].abandon === true &&
      errorsOf(G, 'REQUEST_NOT_FOUND').length === 1 &&
      c10c1.rooms === c10c0.rooms &&
      c10c1.requests.abandoned - c10c0.requests.abandoned === 1 &&
      (await reqRecs(G)).length === 0 &&
      focG0.includes('새 판 열기'),
    `N5 create가 서버에 닿지 않고 15초 동안 다시 연결되지 않음 → "${unconfG}"(보류 기록 남김) → 다시 연결되면 recover(abandon) → REQUEST_NOT_FOUND(묘비 +${c10c1.requests.abandoned - c10c0.requests.abandoned}, 방 그대로) → '새 판이 열리지 않았어요', 포커스 "${focG0}"`,
  );
  await G.evaluate(readSpyInit);
  await press(K, K.getByRole('button', { name: '새 판 열기' }));
  await K.locator('.big-code').waitFor();
  const kCode = (await K.locator('.big-code').innerText()).trim();
  await mustPoll(async () => (await G.locator('.rematch').innerText()).includes(kCode), 5000, 'G 상자에 새 판 코드');
  await sleep(300);
  const gBox = norm(await G.locator('.rematch').innerText());
  const gSt = await endedStatus(G);
  const gReads = await readLog(G);
  const gFocus = await G.evaluate(() => `${document.activeElement?.tagName} ${(document.activeElement?.textContent || '').trim()}`);
  s.ok(
    gBox.startsWith(`상대가 새 판을 열었어요: 코드 ${kCode}`) && gSt === `상대가 새 판을 열었어요(코드 ${kCode}).` && gReads.filter((r) => r.text.includes(kCode)).length === 1 && gFocus === 'BUTTON 들어가기',
    `N5(a·b) 이 기기 요청이 열지 않았음을 확인한 뒤 상대가 새 판(코드 ${kCode})을 열면 상자 '상대가 새 판을 열었어요', 상태 줄 "${gSt}"(상자와 같은 사실), 새 판 코드 낭독 1번, 포커스 "${gFocus}"`,
    JSON.stringify({ gReads, gBox }),
  );
  await G.keyboard.press('Enter');
  await G.locator('.big-code').waitFor({ timeout: 8000 });
  s.ok((await G.locator('.big-code').innerText()).trim() === kCode && (await seatIn(G, roomIdOf(G)))?.seatId === 'B', `N5 [들어가기](Enter) → 상대가 연 새 판 로비(코드 ${kCode})의 B 좌석`);

  // (10d) 클라이언트 N5 경합(7단계 갱신) — create가 옛 연결에 붙잡혀 서버에 늦게 닿는 경우(v15b c 재현).
  //       6단계: '열리지 않음' 판정 뒤 늦게 처리되어 '누가 열었는지 모름'. 7단계: 화면은 새 연결에서 같은 요청 키로 다시 보내 새 판을 열고(첫 실행),
  //       옛 연결의 같은 요청이 늦게 닿아도 서버는 다시 실행하지 않고 같은 A 좌석을 돌려준다(recovered) → 새 판 방은 하나
  const ctxM = await s.context('desktop');
  const ctxN = await s.context('desktop');
  const M = await s.page(ctxM, 'M');
  const N = await s.page(ctxN, 'N');
  const R5 = await setupRoom(s, srv, M, N, { label: 'N5 경합 방' });
  await endNow(N);
  await M.locator('.receipt-table').waitFor();
  await N.locator('.receipt-table').waitFor();
  const c10d0 = await srv.counts();
  const heldCreate = { raw: null, srv: null, reqId: null };
  M.__rec.control.onClientMessage = (j, raw, conn) => {
    if (j && j.t === 'create' && !heldCreate.raw) {
      heldCreate.raw = raw;
      heldCreate.srv = conn.srv;
      heldCreate.reqId = j.reqId;
      // 화면 쪽만 닫는다(서버 쪽 옛 연결은 살아 있고, create 는 아직 서버에 닿지 않았다)
      conn.keepServer = true;
      setTimeout(() => {
        try {
          conn.ws.close({ code: 4000, reason: 'e2e hold' });
        } catch {
          // 무시
        }
      }, 0);
      return 'handled';
    }
    return undefined;
  };
  await press(M, M.getByRole('button', { name: '새 판 열기' }));
  await M.locator('.big-code').waitFor({ timeout: 10_000 });
  M.__rec.control.onClientMessage = null;
  const lateCode = (await M.locator('.big-code').innerText()).trim();
  const mRoom = roomIdOf(M);
  const nJoined0 = joinedOf(M, heldCreate.reqId).length;
  heldCreate.srv.send(heldCreate.raw);
  await mustPoll(() => joinedOf(M, heldCreate.reqId).length > nJoined0, 5000, '옛 연결의 늦은 create 응답');
  await sleep(300);
  const lateJoined = joinedOf(M, heldCreate.reqId);
  const c10d1 = await srv.counts();
  const stM = await srv.room(mRoom);
  const nBox = norm(await N.locator('.rematch').innerText());
  s.ok(
    lateJoined.length === 2 &&
      lateJoined[0].result.recovered !== true &&
      lateJoined[1].result.recovered === true &&
      lateJoined[1].result.roomId === mRoom &&
      c10d1.rooms - c10d0.rooms === 1 &&
      sameJson(stM.seatIds, ['A']) &&
      (await srv.room(R5.roomId)).room?.rematch_code === lateCode &&
      nBox.startsWith(`상대가 새 판을 열었어요: 코드 ${lateCode}`),
    `N5 경합: 화면은 새 연결에서 같은 요청 키로 새 판(코드 ${lateCode})을 열고, 옛 연결에 붙잡혔던 같은 create가 늦게 닿아도 recovered(같은 방·A 좌석) — 새 판 방 +${c10d1.rooms - c10d0.rooms}, 상대 쪽은 '상대가 새 판을 열었어요'`,
    JSON.stringify({ late: lateJoined.map((j) => j.result.recovered === true), seatIds: stM.seatIds, nBox }),
  );
  try {
    heldCreate.srv.close();
  } catch {
    // 무시
  }

  // (10e) CN5-R(7단계 갱신) — 6단계의 'wm:rematchAsk:<방 ID>' 표시는 쓰지 않는다(결과를 모른다는 것만 알 뿐 되찾지 못했다, 8.2-22).
  //       앱을 시작하면 옛 표시를 지운다. 새 판 좌석이 이 기기에 저장돼 있으면 같은 방 종료 화면을 연 다른 탭은 '새 판을 열었어요'([들어가기] = 내 좌석)
  await M.evaluate((id) => {
    localStorage.setItem(`wm:rematchAsk:${id}:abcdefghijkl`, '{"s":"lost","at":1}');
    localStorage.setItem(`wm:rematchAsk:${id}`, 'lost');
  }, R5.roomId);
  const M2 = await s.page(ctxM, 'M2-tab');
  await M2.goto(`${srv.base}/#/room/${R5.roomId}`);
  await M2.locator('.receipt-table').waitFor();
  await mustPoll(async () => (await M2.locator('.rematch').innerText()).includes(lateCode), 5000, 'M2 탭 새 판 코드');
  const m2Box = norm(await M2.locator('.rematch').innerText());
  const legacyLeft = await legacyAskCount(M2);
  const recsM2 = await reqRecs(M2);
  await press(M2, M2.locator('.rematch').getByRole('button', { name: '들어가기' }));
  await M2.locator('.big-code').waitFor({ timeout: 8000 });
  s.ok(
    legacyLeft === 0 && recsM2.length === 0 && m2Box.startsWith(`새 판을 열었어요: 코드 ${lateCode}`) && roomIdOf(M2) === mRoom && (await seatIn(M2, mRoom))?.seatId === 'A' && (await srv.room(mRoom)).seats === 1,
    `CN5-R 옛 표시 wm:rematchAsk 2개를 넣고 새 탭을 열면 앱 시작에서 지움(남은 ${legacyLeft}개), 보류 기록 ${recsM2.length}개, 다른 탭 상자 "${m2Box.slice(0, 30)}…" → [들어가기] = 같은 새 판의 A 좌석(새 판 좌석 1개)`,
  );
  await M2.close();

  // (10f) CN5-R(7단계 갱신) — 같은 기기 두 탭: 탭1이 새 판을 여는 동안(응답 전) 탭2 상자는 '새 판을 확인하고 있어요'(코드 입장 [들어가기] 없음).
  //       탭1이 좌석을 저장하면(storage 사건) '새 판을 열었어요'. '상대가 새 판을 열었어요'로 보인 적 없음. 탭2 [들어가기]는 저장된 좌석으로 간다
  const ctxX = await s.context('desktop');
  const ctxY = await s.context('desktop');
  const X = await s.page(ctxX, 'X');
  const Y = await s.page(ctxY, 'Y');
  const R6 = await setupRoom(s, srv, X, Y, { label: '두 탭 방' });
  const X2 = await s.page(ctxX, 'X2-tab');
  await X2.goto(`${srv.base}/#/room/${R6.roomId}`);
  await X2.locator('.chat-layout').waitFor();
  await endNow(Y);
  await X.locator('.receipt-table').waitFor();
  await X2.locator('.receipt-table').waitFor();
  await X.evaluate(boxSpy);
  await X2.evaluate(boxSpy);
  const xHeld = loseFirstJoined(X, 'create', { drop: false });
  await press(X, X.getByRole('button', { name: '새 판 열기' }));
  const xCode = await mustPoll(async () => (await srv.room(R6.roomId)).room?.rematch_code ?? null, 5000, '탭1 새 판 생성');
  await mustPoll(async () => (await X2.locator('.rematch').innerText()).includes('새 판을 확인하고 있어요'), 5000, '탭2 상자 확인 중');
  await mustPoll(() => xHeld.lost, 5000, '탭1 joined 붙잡음');
  await sleep(300);
  const x2Mid = norm(await X2.locator('.rematch').innerText());
  const x2MidEnter = await X2.locator('.rematch').getByRole('button', { name: '들어가기' }).count();
  const recsX = await reqRecs(X2);
  clearTap(X);
  xHeld.deliver();
  await X.locator('.big-code').waitFor({ timeout: 8000 });
  await mustPoll(async () => (await X2.locator('.rematch').innerText()).includes(`새 판을 열었어요: 코드 ${xCode}`), 5000, '탭2 상자 이 기기가 연 새 판');
  const x2Hist = await boxHist(X2);
  const recsAfter = await reqRecs(X2);
  s.ok(
    recsX.length === 1 &&
      recsX[0].purpose === `rematch:${R6.roomId}` &&
      recsX[0].keyOk &&
      recsX[0].fields.every((f) => REQ_FIELDS.has(f)) &&
      x2Mid.includes('새 판을 확인하고 있어요') &&
      x2MidEnter === 0 &&
      !x2Hist.some((t) => t.includes('상대가 새 판을 열었어요')) &&
      x2Hist[x2Hist.length - 1].startsWith(`새 판을 열었어요: 코드 ${xCode}`) &&
      recsAfter.length === 0,
    `CN5-R 같은 기기 탭1이 새 판(코드 ${xCode})을 여는 동안 탭2 상자 '새 판을 확인하고 있어요'([들어가기] ${x2MidEnter}개), 보류 기록 1개(필드 ${recsX[0]?.fields.join('·')}, 원문 없음) → 탭1 응답 뒤 '새 판을 열었어요'(상자 ${x2Hist.length}단계, '상대가 열었어요' 0번), 기록 지움`,
    JSON.stringify({ x2Hist, recsAfter: recsAfter.length }),
  );
  const xHistOpen = await boxHist(X).catch(() => null);
  await press(X2, X2.locator('.rematch').getByRole('button', { name: '들어가기' }));
  await X2.locator('.big-code').waitFor({ timeout: 8000 });
  const newX = await srv.room(roomIdOf(X));
  s.ok(
    roomIdOf(X2) === roomIdOf(X) && (await X2.locator('.big-code').innerText()).trim() === xCode && newX.seats === 1 && (xHistOpen === null || xHistOpen.length === 0 || xHistOpen.every((t) => t.startsWith('새 판 열기'))),
    `CN5-R 탭2 [들어가기] → 저장된 좌석으로 같은 새 로비(코드 ${xCode}), 새 판 좌석 ${newX.seats}개(빈 좌석 차지 없음). 누른 탭1 상자는 응답 전까지 [새 판 열기] 그대로`,
  );

  // (10g) CN5-R2(7단계 갱신) — 같은 기기 두 탭이 거의 동시에 [새 판 열기]를 누르고, 이긴 탭1이 응답을 받기 전에 닫힘(cn5x ttc 재현).
  //       6단계: 탭2와 새로 고친 화면이 '누가 열었는지 모름'(좌석 키는 잃음). 7단계: 새 판 요청 키는 기기에서 공유(R7)하므로 탭2가 같은 키를 쓰면
  //       서버가 같은 A 좌석을 돌려주고(recovered), 거의 동시에 적어 키가 둘이면 탭2는 REMATCH_EXISTS 뒤 남은 키를 recover로 확인해 같은 좌석으로 간다.
  //       어느 쪽이든 탭2는 이 기기가 연 새 판의 A 좌석에 앉고, 실제 상대 W가 [들어가기]로 B 좌석에 들어간다
  const ctxZ = await s.context('desktop');
  const ctxW = await s.context('desktop');
  const Z1 = await s.page(ctxZ, 'Z1');
  const W = await s.page(ctxW, 'W');
  const R7 = await setupRoom(s, srv, Z1, W, { label: '두 탭 동시 방' });
  const Z2 = await s.page(ctxZ, 'Z2-tab');
  await Z2.goto(`${srv.base}/#/room/${R7.roomId}`);
  await Z2.locator('.chat-layout').waitFor();
  await endNow(W);
  await Z1.locator('.receipt-table').waitFor();
  await Z2.locator('.receipt-table').waitFor();
  await W.locator('.receipt-table').waitFor();
  await Z2.evaluate(boxSpy);
  const c10g0 = await srv.counts();
  // 탭1: create는 서버로 보내되 그 뒤 서버가 보내는 것(joined 응답 등)은 화면에 주지 않는다(응답 전에 닫히는 탭).
  // 탭2: create를 붙잡았다가 탭1이 닫힌 뒤 서버로 보낸다(서버는 탭1 요청을 먼저 처리)
  let z1Sent = false;
  Z1.__rec.control.onClientMessage = (j) => {
    if (j && j.t === 'create') z1Sent = true;
    return undefined;
  };
  Z1.__rec.control.onServerMessage = () => (z1Sent ? 'handled' : undefined);
  const z2Held = holdFirst(Z2, 'create');
  const nZ1 = seatReqs(Z1, 'create').length;
  await Promise.all([Z1.evaluate(() => document.querySelector('.rematch-open').click()), Z2.evaluate(() => document.querySelector('.rematch-open').click())]);
  const zCode = await mustPoll(async () => (await srv.room(R7.roomId)).room?.rematch_code ?? null, 5000, '탭1 새 판 생성');
  await mustPoll(async () => z2Held.raw, 5000, '탭2 create 붙잡음');
  const zRecs2 = await reqRecs(Z2);
  const zKeys = [...seatReqs(Z1, 'create').slice(nZ1), JSON.parse(z2Held.raw)];
  const zShared = sameKeys(zKeys);
  await Z1.close();
  await sleep(300);
  Z2.__rec.control.onClientMessage = null;
  z2Held.release();
  await Z2.locator('.big-code').waitFor({ timeout: 10_000 });
  const zNewId = roomIdOf(Z2);
  const z2Hist = await boxHist(Z2).catch(() => []);
  const z2Exists = errorsOf(Z2, 'REMATCH_EXISTS').length;
  s.note(`CN5-R2 두 탭의 새 판 요청 키: ${zShared ? '같은 키(기기 공유) → 서버 한 번 실행·한 번 복구' : `다른 키 → 탭2 REMATCH_EXISTS ${z2Exists}번 뒤 남은 키 recover`}(보류 기록 ${zRecs2.length}개)`);
  s.ok(
    (zShared ? joinedOf(Z2, JSON.parse(z2Held.raw).reqId)[0]?.result.recovered === true : z2Exists === 1 && seatReqs(Z2, 'recover').length >= 1) &&
      (await seatIn(Z2, zNewId))?.seatId === 'A' &&
      (await Z2.locator('.big-code').innerText()).trim() === zCode &&
      sameJson((await srv.room(zNewId)).seatIds, ['A']) &&
      !z2Hist.some((t) => t.includes('상대가 새 판을 열었어요')) &&
      (await reqRecs(Z2)).length === 0,
    `CN5-R2 같은 기기 두 탭 동시 [새 판 열기], 이긴 탭1이 응답 전에 닫혀도 탭2는 이 기기가 연 새 판(코드 ${zCode})의 A 좌석으로('상대가 열었어요' 0번), 새 판 좌석 A만, 보류 기록 0`,
    JSON.stringify({ zShared, z2Exists, z2Hist }),
  );
  const wBox = norm(await W.locator('.rematch').innerText());
  await press(W, W.locator('.rematch').getByRole('button', { name: '들어가기' }));
  const wIn = await pollUntil(async () => (await W.locator('.big-code').count()) > 0, 8000);
  const zNew = wIn ? await srv.room(roomIdOf(W)) : null;
  const c10g1 = await srv.counts();
  s.ok(
    wBox.startsWith(`상대가 새 판을 열었어요: 코드 ${zCode}`) && wIn && roomIdOf(W) === zNewId && (await seatIn(W, zNewId))?.seatId === 'B' && sameJson(zNew?.seatIds, ['A', 'B']) && c10g1.rooms - c10g0.rooms === 1 && errorsOf(W, 'ROOM_FULL').length === 0,
    `CN5-R2 실제 상대 W가 [들어가기]로 새 판(코드 ${zCode})의 B 좌석에 들어감(새 판 좌석 ${(zNew?.seatIds ?? []).join('·')}, 새 판 방 +${c10g1.rooms - c10g0.rooms})`,
    JSON.stringify({ wBox, seatIds: zNew?.seatIds ?? null }),
  );

  // (11) C13 — 시작하지 않은 방이 6시간 뒤 지워지면 그에 맞는 문구
  const srvT = await H.newServer();
  const L = await s.page(ctxC, 'L-lobby');
  await createRoom(srvT, L);
  await srvT.advance(6 * 60 * 60 * 1000 + 60_000);
  await srvT.tick();
  await L.getByRole('heading', { name: '방이 지워졌어요' }).waitFor({ timeout: 6000 });
  const gt = await L.locator('main').innerText();
  s.ok(gt.includes('시작하지 않은 방') && !gt.includes('종료 뒤 24시간'), `C13 시작 전 방이 6시간 뒤 지워짐 → "${gt.split('\n').filter(Boolean).slice(1, 2).join('')}"`);
  await srvT.close();

  // (12) RATE_LIMITED(방 만들기) → "잠시 뒤 다시 눌러 주세요", 다시 누르면 된다
  await P.goto(`${srv.base}/#/`);
  let rlCreate = false;
  P.__rec.control.onClientMessage = (j, raw, conn) => {
    if (j && j.t === 'create' && !rlCreate) {
      rlCreate = true;
      fakeError(conn, j.reqId, 'RATE_LIMITED', '방을 너무 많이 만들었어요.');
      return 'handled';
    }
    return undefined;
  };
  await homeCreateBtn(P).click();
  const rlt = await pollUntil(async () => {
    const t = await homeStatus(P);
    return t.includes('잠시 뒤 다시 눌러 주세요') ? t : null;
  }, 4000);
  s.ok(!!rlt && (await homeCreateBtn(P).getAttribute('aria-disabled')) === null && P.url().endsWith('#/'), `RATE_LIMITED(방 만들기): "${rlt}", 버튼 다시 누를 수 있음`);
  P.__rec.control.onClientMessage = null;
  const recsRl = await reqRecs(P);
  await homeCreateBtn(P).click();
  await P.locator('.big-code').waitFor();
  const rlCreates = seatReqs(P, 'create').slice(-2);
  s.ok(
    recsRl.length === 1 && rlCreates.length === 2 && rlCreates[0].reqId !== rlCreates[1].reqId && sameKeys(rlCreates) && (await reqRecs(P)).length === 0,
    `다시 누르면 방이 만들어짐: 빈도 제한은 실행 전 거절이라 보류 기록을 남겼다가(${recsRl.length}개) 다시 누르면 같은 요청 키로 보냄(새 reqId), 성공 뒤 기록 0`,
  );
  await consoleCheck(s);
}

// ===========================================================================
// E15 접근성: 키보드만으로 한 판(C6) · 칩 이름(C7) · 알림 잇기(C8) · 긴 메시지 확인(C10) · aria-label(C17) · <dialog> 대체 경로(H1)
// ===========================================================================

/** 비대화형 요소(p·span·div·li 등, role 없음)에 붙은 aria-label 목록 */
const plainAriaLabels = (P) =>
  P.evaluate(() =>
    [...document.querySelectorAll('[aria-label]')]
      .filter((el) => ['P', 'SPAN', 'DIV', 'LI', 'B', 'SMALL', 'STRONG', 'TD', 'TH', 'TIME'].includes(el.tagName) && !el.hasAttribute('role'))
      .map((el) => `${el.tagName.toLowerCase()}.${el.className}: ${el.getAttribute('aria-label')}`),
  );

async function E15({ s, srv }) {
  s.note('A = 데스크톱(키보드만: Tab·Shift+Tab·Enter·Space·방향키·Esc), B = 데스크톱(마우스). 포커스는 document.activeElement, 이름·설명은 CDP 접근성 트리로 확인');
  const ctxA = await s.context('desktop');
  const ctxB = await s.context('desktop');
  const A = await s.page(ctxA, 'A-keyboard');
  const B = await s.page(ctxB, 'B');
  const lost = [];
  const watchFocus = async (label) => {
    if (await focusLost(A)) lost.push(label);
  };

  // 홈 → [방 만들기](키보드)
  await A.goto(`${srv.base}/#/`);
  await homeCreateBtn(A).waitFor();
  const n1 = await tabTo(A, '.home .big-actions button.primary');
  await A.keyboard.press('Enter');
  await A.locator('.big-code').waitFor();
  const code = (await A.locator('.big-code').innerText()).trim();
  const roomId = roomIdOf(A);
  s.ok(n1 >= 0, `키보드: Tab ${n1}번 → [방 만들기] Enter → 로비(코드 ${code})`);
  const codeSr = await A.locator('.invite .sr-only').innerText();
  s.ok((await A.locator('.big-code').getAttribute('aria-hidden')) === 'true' && codeSr === `초대 코드 ${code.split('').join(' ')}`, `C17 초대 코드: aria-label 대신 sr-only "${codeSr}" + 보이는 큰 코드(aria-hidden)`);
  await joinByLink(srv, B, code);
  await A.locator('.seat-row').nth(1).getByText('● 들어옴').waitFor();
  s.ok((await plainAriaLabels(A)).length === 0, 'C17 로비: 비대화형 요소에 aria-label 없음', (await plainAriaLabels(A)).join(' | '));

  // 로비: 카드(방향키 + Space) · 시작(Enter) — 보내는 동안·뒤에도 포커스 유지(C6)
  const n2 = await tabTo(A, '.start-card[aria-checked="true"]');
  await A.keyboard.press('ArrowRight');
  const target = await A.evaluate(() => document.activeElement?.dataset.card);
  await A.keyboard.press('Space');
  await sleep(20);
  const duringCard = await focusDesc(A);
  await A.locator(`.start-card[data-card="${target}"][aria-checked="true"]`).waitFor();
  await B.locator(`.start-card[data-card="${target}"][aria-checked="true"]`).waitFor();
  await sleep(100);
  const afterCard = await A.evaluate(() => document.activeElement?.dataset.card ?? '');
  s.ok(n2 >= 0 && duringCard !== '<body>' && afterCard === target, `C6 로비 카드: Tab → 방향키 → Space로 '${target}' 선택, 보내는 중 포커스 "${duringCard}", 끝난 뒤 그 카드에 그대로`);
  const n3 = await tabTo(A, '.start-btn');
  await A.keyboard.press('Enter');
  await sleep(20);
  const duringStart = await focusDesc(A);
  await A.locator('.start-btn[aria-pressed="true"]').waitFor();
  await sleep(100);
  const afterStart = await focusDesc(A);
  s.ok(n3 >= 0 && duringStart.includes('시작') && afterStart.includes('시작'), `C6 [시작] Enter: 보내는 중 "${duringStart}", 뒤 "${afterStart}"(<body>로 사라지지 않음)`);
  await press(B, B.locator('.start-btn'));
  await A.locator('.chat-layout').waitFor();
  await B.locator('.chat-layout').waitFor();

  // 대화: 입력칸(Tab) → Enter 로 보내기, 보내기 버튼(Enter) → 보낸 뒤 입력칸
  const n4 = await tabTo(A, '#chat-input');
  await A.keyboard.type('저녁 먹었어?');
  await A.keyboard.press('Enter');
  await A.locator('.msg.mine').first().waitFor();
  await B.locator('.msg.theirs').first().waitFor();
  s.ok(n4 >= 0 && (await A.evaluate(() => document.activeElement?.id)) === 'chat-input', `키보드: Tab ${n4}번 → 입력칸, 입력 + Enter → 보냄, 포커스는 입력칸 그대로`);
  await A.keyboard.type('고마워');
  const n5 = await tabTo(A, '.send-btn');
  await A.keyboard.press('Enter');
  await sleep(15);
  const duringSend = await focusDesc(A);
  await A.locator('.msg.mine').nth(1).waitFor();
  await sleep(150);
  const afterSend = await A.evaluate(() => document.activeElement?.id ?? '');
  s.ok(n5 >= 0 && duringSend.includes('send-btn') === false && duringSend !== '<body>' && afterSend === 'chat-input', `C6 [보내기] Enter: 보내는 중 포커스 "${duringSend}"(aria-disabled), 보낸 뒤 입력칸`);

  // C17 영수증 줄: aria-label 대신 sr-only 문장 + 보이는 줄(aria-hidden)
  const rLine = B.locator('.msg.theirs').first();
  const sr = await rLine.locator('p.sr-only').innerText();
  s.ok(sr === '하람에게 건너감: 저녁 1개 · 먹다 1개' && (await rLine.locator('.msg-receipt').getAttribute('aria-hidden')) === 'true' && (await rLine.locator('.msg-receipt').innerText()) === '→ 저녁 1 · 먹다 1', `C17 받은 메시지 영수증 줄: sr-only "${sr}" + 보이는 "→ 저녁 1 · 먹다 1"(aria-hidden)`);
  s.ok((await plainAriaLabels(A)).length === 0 && (await plainAriaLabels(B)).length === 0, 'C17 대화 화면(양쪽): 비대화형 요소에 aria-label 없음', [...(await plainAriaLabels(A)), ...(await plainAriaLabels(B))].join(' | '));

  // C7 고칠 수 있는 칩 = 목록 항목 안의 버튼, 이름 = 보이는 상태 글자
  await A.locator('#chat-input').fill('사과 먹자 저년');
  await A.locator('.morph-row .st-error').first().waitFor();
  const errBtn = A.getByRole('button', { name: /저년 수정 필요/ });
  const senseBtn = A.getByRole('button', { name: /사과 뜻 선택/ });
  const items = await A.locator('.morph-row').getByRole('listitem').count();
  const chipsN = await A.locator('.morph-row .chip').count();
  const ax = await axNodes(A, '저년 수정 필요');
  const axBtn = ax.find((n) => n.role === 'button');
  s.ok(
    (await errBtn.count()) === 1 && (await senseBtn.count()) === 1 && items === chipsN && !!axBtn && axBtn.description === '눌러서 고치기' && (await A.getByRole('listitem', { name: /눌러서/ }).count()) === 0,
    `C7 '! 저년 수정 필요'·'? 사과 뜻 선택'은 목록 항목(${items}개 = 칩 ${chipsN}개) 안의 버튼, 이름 "${axBtn?.name}", 설명 "${axBtn?.description}"`,
    JSON.stringify(ax),
  );
  await A.locator('.morph-row button.st-error').focus();
  await A.keyboard.press('Enter');
  const inPanel = await A.evaluate(() => !!document.activeElement?.closest('.error-panel'));
  await A.keyboard.press('Escape');
  await sleep(100);
  s.ok(inPanel && (await A.locator('.error-panel').isHidden()), 'C7 칩 버튼(Enter) → 고칠 곳 패널로 포커스, Esc → 닫힘');
  await A.locator('#chat-input').fill('');

  // C8 알림 잇기: '보냈어요'와 '건너왔어요'가 30ms 안에 함께 생겨도 앞의 것을 버리지 않는다
  const held = [];
  let holding = true;
  A.__rec.control.onServerMessage = (j, raw) => {
    if (holding) {
      held.push(raw);
      return 'handled';
    }
    return undefined;
  };
  const nB = await B.locator('.msg.theirs').count();
  await A.locator('#chat-input').fill('미안해');
  await A.locator('.send-btn').click();
  await B.locator('.msg.theirs').nth(nB).waitFor();
  await sendText(B, null, '응, 방금 먹었어');
  holding = false;
  A.__rec.control.onServerMessage = null;
  const conn = A.__rec.conns[A.__rec.conns.length - 1];
  for (const raw of held) conn.ws.send(raw);
  await sleep(400);
  const live = await A.locator('#live').innerText();
  s.ok(live.includes('보냈어요.') && live.includes('내 주머니로 건너왔어요'), `C8 붙잡았던 응답·뷰 ${held.length}개를 한꺼번에 받음 → 알림 영역 "${live}"(둘 다)`);

  // 빌더 서랍(키보드): 찾기 → 낱말 → 형태 → Esc → 포커스 복귀 → 보내기
  const n6 = await tabTo(A, '.composer .actions button:first-child');
  await A.keyboard.press('Enter');
  await A.locator('dialog[open]').waitFor();
  await tabTo(A, 'dialog[open] #bp-moving input[type="search"]', 10);
  await A.keyboard.type('커피');
  await A.keyboard.press('Tab');
  await A.keyboard.press('Enter');
  await A.locator('dialog[open] .form-list .form-btn').first().waitFor();
  const onForm = await A.evaluate(() => document.activeElement?.classList.contains('form-btn'));
  await A.keyboard.press('Enter');
  await A.keyboard.press('Escape');
  await pollUntil(async () => (await A.locator('dialog[open]').count()) === 0, 2000);
  const backTo = await focusDesc(A);
  const draft = await A.locator('#chat-input').inputValue();
  s.ok(n6 >= 0 && onForm && draft.startsWith('커피') && backTo.includes('낱말로 만들기'), `키보드 서랍: [낱말로 만들기] Enter → 찾기 "커피" → Tab·Enter → 형태 Enter → 초안 "${draft}", Esc → 포커스 [낱말로 만들기]`);
  await tabTo(A, '.send-btn', 10);
  const nM = await A.locator('.msg.mine').count();
  await A.keyboard.press('Enter');
  await A.locator('.msg.mine').nth(nM).waitFor();
  await watchFocus('빌더 뒤 보내기');

  // 손 내밀기(키보드) → [거두기] → [손 내밀기]
  await tabTo(A, '.composer .actions button:nth-child(2)', 10, true);
  await A.keyboard.press('Enter');
  await A.locator('dialog[open] input[type="search"]').waitFor();
  await A.keyboard.type('미안');
  await A.keyboard.press('Tab');
  await A.keyboard.press('Enter');
  await A.locator('.signal.mine').waitFor();
  await sleep(200);
  const f1 = await focusDesc(A);
  await A.keyboard.press('Enter');
  await pollUntil(async () => (await A.locator('.signal.mine').count()) === 0, 3000);
  await sleep(200);
  const f2 = await focusDesc(A);
  s.ok(f1.includes('거두기') && f2.includes('손 내밀기'), `키보드 손 내밀기: 고른 뒤 포커스 "${f1}", [거두기] Enter 뒤 "${f2}"`);

  // H1 <dialog> 대체 경로(showModal 을 지운 페이지): 닫기·Esc·바깥 누르기·확인 상자 모두 닫히고 close 처리가 돈다
  const ctxF = await s.context('desktop', { storageState: await ctxA.storageState() });
  await ctxF.addInitScript(() => {
    delete HTMLDialogElement.prototype.showModal;
  });
  const F = await s.page(ctxF, 'F-no-showModal');
  await F.goto(`${srv.base}/#/room/${roomId}`);
  await F.locator('.chat-layout').waitFor();
  const noModal = await F.evaluate(() => typeof HTMLDialogElement.prototype.showModal);
  const builderF = F.locator('.composer .actions').getByRole('button', { name: '낱말로 만들기' });
  await builderF.click();
  await F.locator('dialog[open].dlg-fallback').waitFor();
  const fb = await F.evaluate(() => ({ backdrop: !!document.querySelector('.dlg-fallback-backdrop'), pos: getComputedStyle(document.querySelector('dialog[open]')).position }));
  await F.locator('dialog[open] .dlg-close').click();
  await sleep(150);
  const c1 = { open: await F.locator('dialog').count(), backdrop: await F.locator('.dlg-fallback-backdrop').count(), focus: await focusDesc(F) };
  await builderF.click();
  await F.locator('dialog[open]').waitFor();
  await F.keyboard.press('Escape');
  await sleep(150);
  const c2 = { open: await F.locator('dialog').count(), focus: await focusDesc(F) };
  await F.locator('.composer .actions').getByRole('button', { name: '손 내밀기' }).click();
  await F.locator('dialog[open]').waitFor();
  await F.mouse.click(5, 5);
  await sleep(150);
  const c3 = { open: await F.locator('dialog').count(), backdrop: await F.locator('.dlg-fallback-backdrop').count() };
  await F.locator('.chat-head').getByRole('button', { name: '지금 끝내기' }).click();
  await F.locator('dialog[open]').getByRole('button', { name: '계속 대화하기' }).click();
  await sleep(150);
  const c4 = { open: await F.locator('dialog').count(), focus: await focusDesc(F), phase: (await srv.room(roomId)).room.phase };
  s.ok(
    noModal === 'undefined' && fb.backdrop && fb.pos === 'fixed' && c1.open === 0 && c1.backdrop === 0 && c1.focus.includes('낱말로 만들기') && c2.open === 0 && c2.focus.includes('낱말로 만들기') && c3.open === 0 && c3.backdrop === 0 && c4.open === 0 && c4.focus.includes('지금 끝내기') && c4.phase === 'active',
    'H1 showModal 없는 페이지: 대체 경로(고정 배치·배경 막)로 열리고 [닫기 ✕]·Esc·바깥 누르기·[계속 대화하기] 모두 닫힘, close 처리(포커스 복귀·약속 해결) 동작',
    JSON.stringify({ noModal, fb, c1, c2, c3, c4 }),
  );
  await ctxF.close();

  // [지금 끝내기](키보드) → 확인 상자 Tab·Enter → 종료 → [낱말 카드 저장] · [새 판 열기]
  await tabTo(A, '.chat-head .btn', 40, true);
  await A.keyboard.press('Enter');
  await A.locator('dialog[open]').waitFor();
  const first = await focusDesc(A);
  await A.keyboard.press('Tab');
  const second = await focusDesc(A);
  await A.keyboard.press('Enter');
  await A.locator('.receipt-table').waitFor();
  s.ok(first.includes('계속 대화하기') && second.includes('지금 끝내기'), `키보드 끝내기: 확인 상자 첫 포커스 "${first}" → Tab "${second}" → Enter → 종료 화면`);
  s.ok((await plainAriaLabels(A)).length === 0, 'C17 종료 화면: 비대화형 요소에 aria-label 없음');
  await tabTo(A, '.ended .big-actions .btn');
  const [dl] = await Promise.all([A.waitForEvent('download'), A.keyboard.press('Enter')]);
  await tabTo(A, '.rematch .btn.primary');
  await A.keyboard.press('Enter');
  await A.locator('.big-code').waitFor();
  s.ok(/^word-card-/.test(dl.suggestedFilename()) && (await A.locator('.big-code').innerText()).trim() !== code, `키보드: [낱말 카드 저장] Enter → 내려받기 ${dl.suggestedFilename()}, [새 판 열기] Enter → 새 로비`);
  s.ok(lost.length === 0, '키보드 한 판 전체에서 조작 뒤 포커스가 <body>로 사라진 적 없음', lost.join(', '));

  // C10 긴 메시지: 메시지 영역이 작아 메시지 높이의 60%가 한 번에 보일 수 없어도 영역의 60%를 채우면 확인
  const ctxS = await s.context('pixel7', { viewport: { width: 412, height: 440 }, screen: { width: 412, height: 440 } });
  const S = await s.page(ctxS, 'S-short');
  const ctxW = await s.context('desktop');
  const W = await s.page(ctxW, 'W');
  await setupRoom(s, srv, S, W, { label: '짧은 화면 방' });
  const long = freeLine(190);
  await W.locator('#chat-input').fill(long);
  const pvW = await W.locator('#chat-preview').innerText();
  await W.locator('.send-btn').click();
  await S.bringToFront();
  await S.locator('.msg.theirs').waitFor();
  await sleep(300);
  const dims = await S.evaluate(() => {
    const li = document.querySelector('.msg.theirs').getBoundingClientRect();
    const sc = document.querySelector('.messages').getBoundingClientRect();
    return { msg: Math.round(li.height), area: Math.round(sc.height), visibility: document.visibilityState };
  });
  const acked = await pollUntil(() => W.locator('.msg.mine .msg-ack:not([hidden])').count(), 4000);
  s.ok(
    pvW.startsWith('이동 없음') && dims.area < dims.msg * 0.6 && acked,
    `C10 ${long.length}자 메시지 ${dims.msg}px, 메시지 영역 ${dims.area}px(메시지 높이의 60%가 한 번에 안 보임) → 받은 쪽 자동 확인, 보낸 쪽 "✓ 상대 확인"`,
    JSON.stringify(dims),
  );
  await consoleCheck(s);
}

// ===========================================================================
// E16 비보안 컨텍스트(LAN IP 접속과 같은 조건, H5) · 보안 헤더(C18, N5 CSP connect-src 요청 Host)에서 콘솔 오류 없음
// ===========================================================================

/**
 * 서버 CSP(ARCHITECTURE 9.3 N5): connect-src 는 요청 Host 로 만든 'self' ws://<Host> wss://<Host>
 * (옛 Safari 15.4 미만이 같은 호스트 ws: 를 'self'로 막는 문제 대비). Host 검증에 실패하면 'self'만. 나머지 지시어는 9.1 그대로.
 */
const expectedCsp = (host) =>
  `default-src 'self'; connect-src 'self'${host ? ` ws://${host} wss://${host}` : ''}; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`;

/** Host 머리글을 마음대로 정해 GET / 한 응답의 CSP(브라우저는 Host 를 바꿀 수 없으므로 node http 로) */
async function cspForHost(port, host) {
  const http = await import('node:http');
  return new Promise((resolveP) => {
    const req = http.request({ host: '127.0.0.1', port, path: '/', method: 'GET', headers: { Host: host } }, (res) => {
      res.resume();
      resolveP({ status: res.statusCode, csp: res.headers['content-security-policy'] ?? null });
    });
    req.on('error', (e) => resolveP({ status: 0, csp: null, error: e.message }));
    req.end();
  });
}

async function E16({ s, srv }) {
  // 이 환경의 Chromium 은 ws:// 를 HTTPS_PROXY 로 보내므로, 시험용 이름 wm-lan.test 만 no_proxy 에 더해 바로 잇게 한다(127.0.0.1 은 원래 바로 잇는다)
  const env = { ...process.env };
  for (const k of ['no_proxy', 'NO_PROXY']) env[k] = env[k] ? `${env[k]},wm-lan.test` : 'wm-lan.test';
  const lan = await chromium.launch({ env, args: ['--host-resolver-rules=MAP wm-lan.test 127.0.0.1'] });
  const mainBrowser = s.browser;
  s.browser = lan;
  try {
    const base = `http://wm-lan.test:${srv.port}`;
    s.note(`Chromium --host-resolver-rules 로 wm-lan.test → 127.0.0.1(브라우저 no_proxy 에 wm-lan.test 추가). ${base} 는 localhost·127.0.0.1 이 아니므로 비보안 컨텍스트(같은 와이파이의 http://<IP>:8787 과 같은 조건)`);
    const ctxA = await s.context('pixel7');
    const ctxB = await s.context('desktop');
    for (const c of [ctxA, ctxB]) {
      await c.addInitScript(() => {
        window.__cspViolations = [];
        document.addEventListener('securitypolicyviolation', (e) => window.__cspViolations.push(`${e.violatedDirective} ${e.blockedURI}`));
      });
    }
    const A = await s.page(ctxA, 'A-lan');
    const B = await s.page(ctxB, 'B-lan');
    const resp = await A.goto(`${base}/#/`);
    const csp = resp ? resp.headers()['content-security-policy'] ?? null : null;
    const hdr = resp ? resp.headers() : {};
    const lanHost = `wm-lan.test:${srv.port}`;
    s.ok(
      csp === expectedCsp(lanHost) && hdr['x-content-type-options'] === 'nosniff' && hdr['referrer-policy'] === 'no-referrer',
      `C18·N5 서버 응답 보안 헤더: CSP connect-src 'self' ws://${lanHost} wss://${lanHost}(요청 Host로), nosniff, no-referrer — 아래 한 판 전체가 이 CSP 아래에서 돈다`,
      JSON.stringify({ csp, xcto: hdr['x-content-type-options'], rp: hdr['referrer-policy'] }),
    );
    // 127.0.0.1:포트로 연 화면도 그 Host로 만든 connect-src, Host 검증에 실패하면 'self'만(브라우저 밖에서 Host 를 바꿔 요청)
    const ipHost = `127.0.0.1:${srv.port}`;
    const ipCsp = await cspForHost(srv.port, ipHost);
    const badCsp = await cspForHost(srv.port, 'bad host!');
    const v6Csp = await cspForHost(srv.port, `[::1]:${srv.port}`);
    s.ok(
      ipCsp.csp === expectedCsp(ipHost) && badCsp.csp === expectedCsp(null) && v6Csp.csp === expectedCsp(`[::1]:${srv.port}`),
      `N5 CSP connect-src: Host ${ipHost} → ws://${ipHost} wss://${ipHost}, 대괄호 IPv6 → 그대로, 검증 실패 Host("bad host!") → 'self'만`,
      JSON.stringify({ ip: ipCsp, bad: badCsp, v6: v6Csp }),
    );
    const env = await A.evaluate(() => ({ secure: window.isSecureContext, uuid: typeof crypto.randomUUID, clip: typeof navigator.clipboard, getRandom: typeof crypto.getRandomValues }));
    s.ok(env.secure === false && env.uuid === 'undefined' && env.clip === 'undefined' && env.getRandom === 'function', `비보안 컨텍스트 확인: isSecureContext=${env.secure}, crypto.randomUUID ${env.uuid}, navigator.clipboard ${env.clip}, getRandomValues ${env.getRandom}`);
    await press(A, homeCreateBtn(A));
    await A.locator('.big-code').waitFor();
    const code = (await A.locator('.big-code').innerText()).trim();
    const roomId = roomIdOf(A);
    s.ok(/^[A-HJ-NP-Z2-9]{6}$/.test(code), `비보안 컨텍스트에서 방 만들기 → 코드 ${code}`);
    await press(A, A.getByRole('button', { name: '링크 복사' }));
    const copyMsg = await pollUntil(async () => (await A.locator('.invite .hint[aria-live]').innerText()) || null, 3000);
    const sel = await A.evaluate(() => {
      const el = document.querySelector('.link-input');
      return { value: el.value, start: el.selectionStart, end: el.selectionEnd, focused: document.activeElement === el };
    });
    s.ok(
      (copyMsg === '✓ 링크를 복사했어요. 상대에게 보내 주세요.' || copyMsg === '복사하지 못했어요. 위 링크를 길게 눌러 복사해 주세요.') && sel.value === `${base}/#/join/${code}` && sel.start === 0 && sel.end === sel.value.length,
      `[링크 복사]: 클립보드 API 없이 대체 경로(링크 칸 전체 선택 + execCommand) → "${copyMsg}", 링크 칸 "${sel.value}" 전체 선택`,
    );
    await B.goto(sel.value);
    await B.locator('.big-code').waitFor();
    s.ok((await B.locator('.big-code').innerText()).trim() === code, '복사한 링크로 다른 기기 입장 → 같은 로비');
    await A.locator('.seat-row').nth(1).getByText('● 들어옴').waitFor();
    await startBoth(A, B);
    const r1 = await sendText(A, B, '저녁 먹었어?');
    const cid = sendCmds(A)[0]?.env?.commandId ?? '';
    s.ok(r1.response.outcome.status === 'accepted' && /^[A-Za-z0-9_-]{22}$/.test(cid), `보내기 수락, commandId "${cid}"(getRandomValues 22자 base64url)`);
    // 응답 전에 끊김 → 같은 commandId 재전송(비보안 컨텍스트)
    let dropped = false;
    A.__rec.control.onClientMessage = (j, raw, c) => {
      if (isSendCmd(j) && !dropped) {
        dropped = true;
        c.srv.send(raw);
        dropConnection(A);
        return 'handled';
      }
      return undefined;
    };
    const nCmd = sendCmds(A).length;
    await A.locator('#chat-input').fill('고마워');
    await press(A, A.locator('.send-btn'));
    await A.locator('.msg.mine').nth(1).waitFor({ timeout: 10_000 });
    A.__rec.control.onClientMessage = null;
    const ids = sendCmds(A).slice(nCmd).map((f) => f.env.commandId);
    const st = await srv.room(roomId);
    s.ok(ids.length === 2 && ids[0] === ids[1] && st.messageCount === 2, `send 직후 끊김 → 같은 commandId 재전송(${ids.join(', ')}), 서버 메시지 ${st.messageCount}개(중복 없음)`);
    await sendText(B, A, '응, 방금 먹었어');
    await endNow(A);
    await A.locator('.receipt-table').waitFor();
    await B.locator('.receipt-table').waitFor();
    s.ok(true, '비보안 컨텍스트에서 끝내기 → 양쪽 집계 영수증');
    // 127.0.0.1:포트로 연 화면도 그 Host로 만든 CSP 아래에서 WebSocket 연결·방 만들기가 된다
    const C = await s.page(ctxB, 'C-ip');
    const respIp = await C.goto(`${srv.base}/#/`);
    const cspIp = respIp ? respIp.headers()['content-security-policy'] ?? null : null;
    await press(C, homeCreateBtn(C));
    await C.locator('.big-code').waitFor();
    s.ok(cspIp === expectedCsp(ipHost), `N5 ${srv.base} 화면: CSP connect-src 'self' ws://${ipHost} wss://${ipHost} 아래에서 방 만들기 → 코드 ${(await C.locator('.big-code').innerText()).trim()}`, cspIp ?? '');
    const viol = [...(await A.evaluate(() => window.__cspViolations)), ...(await B.evaluate(() => window.__cspViolations)), ...(await C.evaluate(() => window.__cspViolations))];
    s.ok(viol.length === 0, `CSP 위반 사건(securitypolicyviolation) 0개(LAN 이름 두 화면 + 127.0.0.1 화면)`, viol.join(' | '));
    await consoleCheck(s);
  } finally {
    await s.closeAll();
    s.contexts = [];
    s.browser = mainBrowser;
    await lan.close().catch(() => {});
  }
}

// ===========================================================================
// E17 좌석 복구(7단계, 좌석 복구 계약 v2 R1~R9, ACCEPTANCE 8.2-1·2·22): 방 만들기·입장·새 판 응답 유실 · 응답 전 탭 닫기·새로 고침
//     · 같은 브라우저 두 탭 동시 새 판 · 두 참가자 동시 새 판 · 의도한 떠남
// ===========================================================================

const CHAT_TEXT = '저녁 먹었어?';

async function E17({ s, srv }) {
  s.note('데스크톱·Pixel 7 Chromium. page.routeWebSocket으로 서버→화면 joined 버리기·붙잡기, 화면→서버 요청 붙잡기, 연결 끊기. 단계마다 서버 DB(하니스 counts: core_rooms·core_seats 수, core_requests 상태별 수)와 화면을 함께 본다. 요청 키 원문은 꺼내지 않고 같은지만 비교');

  // (a) 방 만들기 joined 유실(서버 커밋 뒤 응답만 잃음) → 화면이 같은 요청으로 자동 재전송 → 같은 방·좌석 하나
  const ctxA = await s.context('pixel7');
  const ctxB = await s.context('desktop');
  const A = await s.page(ctxA, 'A');
  const B = await s.page(ctxB, 'B');
  let code = null;
  let roomId = null;
  await part(s, '(a)', async () => {
    await A.goto(`${srv.base}/#/`);
    const c0 = await srv.counts();
    const lost = loseFirstJoined(A, 'create', { refuseMs: 1200 });
    await press(A, homeCreateBtn(A));
    const resending = await pollUntil(async () => (await homeStatus(A).catch(() => '')).includes(RESENDING_PART), 5000);
    await A.locator('.big-code').waitFor({ timeout: 10_000 });
    clearTap(A);
    code = (await A.locator('.big-code').innerText()).trim();
    roomId = roomIdOf(A);
    const creates = seatReqs(A, 'create');
    const joined = lost.lost ? joinedOf(A, lost.lost.reqId) : [];
    const c1 = await srv.counts();
    const st = await srv.room(roomId);
    s.ok(
      !!lost.lost &&
        resending &&
        creates.length === 2 &&
        creates[0].reqId === creates[1].reqId &&
        sameKeys(creates) &&
        joined.length === 2 &&
        joined[0].result.recovered !== true &&
        joined[1].result.recovered === true &&
        roomId === lost.lost.roomId,
      `(a) 방 만들기 joined 유실 → 상태 줄 "…${RESENDING_PART}…" → 다시 연결되면 같은 reqId·같은 요청 키로 create ${creates.length}번 → 두 번째 응답 recovered=true(같은 방, 다시 실행 안 함)`,
      JSON.stringify({ lost: !!lost.lost, resending, creates: creates.length, recovered: joined.map((j) => j.result.recovered === true) }),
    );
    s.ok(
      c1.rooms - c0.rooms === 1 &&
        c1.seats - c0.seats === 1 &&
        !!c1.requests &&
        c1.requests.done - c0.requests.done === 1 &&
        sameJson(st.seatIds, ['A']) &&
        (await seatIn(A, roomId))?.seatId === 'A' &&
        (await seatKeyIs(A, roomId, creates[0]?.requestKey)) &&
        (await reqRecs(A)).length === 0,
      `(a) 서버 DB 방 +${c1.rooms - c0.rooms}·좌석 +${c1.seats - c0.seats}·요청 기록 done +${c1.requests ? c1.requests.done - c0.requests.done : '-'}, 화면 로비 코드 ${code}(A 좌석), 저장된 좌석 키 = 보낸 요청 키(R1), 보류 기록 0`,
      JSON.stringify({ c0, c1, seatIds: st.seatIds }),
    );
  });

  // (b) 입장 joined 유실 → 같은 요청으로 자동 재전송 → 같은 B 좌석, 상대 화면 정상(좌석이 하나 더 생기거나 ROOM_FULL 없음)
  await part(s, '(b)', async () => {
    if (!code) throw new Error('(a)에서 방을 만들지 못함');
    const c0 = await srv.counts();
    const lost = loseFirstJoined(B, 'join', { refuseMs: 1200 });
    await B.goto(`${srv.base}/#/join/${code}`);
    const resending = await pollUntil(async () => (await B.locator('main [role="status"]').innerText().catch(() => '')).includes(RESENDING_PART), 5000);
    await B.locator('.big-code').waitFor({ timeout: 10_000 });
    clearTap(B);
    await A.locator('.seat-row').nth(1).getByText('● 들어옴').waitFor({ timeout: 5000 });
    const joins = seatReqs(B, 'join');
    const joined = lost.lost ? joinedOf(B, lost.lost.reqId) : [];
    const c1 = await srv.counts();
    const st = await srv.room(roomId);
    s.ok(
      !!lost.lost &&
        resending &&
        joins.length === 2 &&
        joins[0].reqId === joins[1].reqId &&
        sameKeys(joins) &&
        joined.length === 2 &&
        joined[1].result.recovered === true &&
        joined[1].result.seatId === 'B' &&
        (await seatIn(B, roomId))?.seatId === 'B' &&
        (await seatKeyIs(B, roomId, joins[0]?.requestKey)) &&
        sameJson(st.seatIds, ['A', 'B']) &&
        c1.seats - c0.seats === 1 &&
        c1.rooms === c0.rooms &&
        errorsOf(B, 'ROOM_FULL').length === 0 &&
        (await reqRecs(B)).length === 0,
      `(b) 입장 joined 유실 → "…${RESENDING_PART}…" → 같은 reqId·같은 요청 키로 join ${joins.length}번 → recovered, B 좌석(로비 코드 ${code}), A 화면 '● 들어옴'. 서버 좌석 ${(st.seatIds ?? []).join('·')}(+${c1.seats - c0.seats}), 방 그대로, ROOM_FULL 0, 보류 기록 0`,
      JSON.stringify({ resending, joins: joins.length, recovered: joined.map((j) => j.result.recovered === true), seatIds: st.seatIds, c0, c1 }),
    );
  });

  // (c) 내가 연 새 판의 joined 유실 + 응답 전에 탭 닫기 → 같은 기기에서 옛 방 다시 열기
  //     → '새 판을 확인하고 있어요'(코드 입장 없음) → recover → '새 판을 열었어요' → [들어가기] = 내 A 좌석. B 좌석은 비어 있어 실제 상대가 들어온다.
  //     수정 전(9bd8207): '누가 열었는지 확인하지 못했어요' 상자의 [들어가기](코드 입장)가 내 판의 B 좌석을 차지하고 상대는 ROOM_FULL(8.2-1).
  //     (a)·(b)와 따로 새 방에서 한다(수정 전 빌드에서 (a)가 막혀도 이 결함 경로를 돌려 보게)
  await part(s, '(c)', async () => {
    const ctxA3 = await s.context('pixel7');
    const ctxB3 = await s.context('desktop');
    const A = await s.page(ctxA3, 'A3');
    const B = await s.page(ctxB3, 'B3');
    const ctxA = ctxA3;
    const { roomId } = await setupRoom(s, srv, A, B, { label: '(c) 방' });
    await sendText(A, B, CHAT_TEXT);
    await endNow(B);
    await A.locator('.receipt-table').waitFor();
    await B.locator('.receipt-table').waitFor();
    const bEnd = B.__rec.recv.length;
    const c0 = await srv.counts();
    const held = loseFirstJoined(A, 'create', { drop: false });
    await press(A, A.getByRole('button', { name: '새 판 열기' }));
    await mustPoll(() => held.lost, 5000, '새 판 joined(서버 커밋)');
    const createKey = seatReqs(A, 'create').find((f) => f.reqId === held.lost.reqId)?.requestKey;
    // 응답 전에 탭을 닫는다(pagehide → 보류 기록에 '기다리지 않음' 표시)
    await A.close();
    const newRoomId = held.lost.roomId;
    const newCode = (await srv.room(roomId)).room?.rematch_code;
    const A2 = await s.page(ctxA, 'A2-reopen');
    await A2.goto(`${srv.base}/#/room/${roomId}`);
    await A2.locator('.receipt-table').waitFor();
    await A2.evaluate(boxSpy);
    // [들어가기]가 보일 때까지(수정 전 빌드는 '누가 열었는지 모름' 상자에 곧바로 [들어가기])
    const box = await mustPoll(async () => {
      const t = norm(await A2.locator('.rematch').innerText());
      return t.includes(newCode) && (await A2.locator('.rematch').getByRole('button', { name: '들어가기' }).count()) === 1 ? t : null;
    }, 15_000, '다시 연 탭의 새 판 상자 [들어가기]');
    const hist = await boxHist(A2);
    const btns = await boxBtns(A2);
    const a2St = await endedStatus(A2);
    const rec2 = seatReqs(A2, 'recover');
    s.ok(
      box.startsWith(`새 판을 열었어요: 코드 ${newCode}`) &&
        !hist.some((t) => t.includes('상대가 새 판을 열었어요') || t.includes('누가 열었는지')) &&
        hist.every((t, i) => !t.includes('확인하고 있어요') || btns[i] === '') &&
        rec2.length >= 1 &&
        rec2.every((f) => f.requestKey === createKey) &&
        a2St.includes(`새 판을 열었어요(코드 ${newCode})`),
      `(c) 새 판 응답을 잃고 탭을 닫은 뒤 옛 방을 다시 열면 상자 ${hist.length}단계 [${hist.map((t) => t.slice(0, 14)).join(' → ')}] → recover ${rec2.length}번(같은 요청 키) → "${box.slice(0, 40)}", 상태 줄 "${a2St}"`,
      JSON.stringify({ hist, btns, a2St }),
    );
    await press(A2, A2.locator('.rematch').getByRole('button', { name: '들어가기' }));
    await A2.locator('.big-code').waitFor({ timeout: 8000 });
    const a2Room = roomIdOf(A2);
    const a2Seat = await seatIn(A2, a2Room);
    const stN = await srv.room(newRoomId);
    s.ok(
      a2Room === newRoomId && a2Seat?.seatId === 'A' && (await seatKeyIs(A2, newRoomId, createKey)) && sameJson(stN.seatIds, ['A']) && seatReqs(A2, 'join').length === 0,
      `(c) [들어가기] → 내가 연 새 판(코드 ${newCode})의 A 좌석(좌석 키 = 새 판 요청 키), join 프레임 0, 서버 새 판 좌석 ${(stN.seatIds ?? []).join('·')}(B 비어 있음)`,
      JSON.stringify({ a2Seat, seatIds: stN.seatIds }),
    );
    const bBox = norm(await B.locator('.rematch').innerText());
    await press(B, B.locator('.rematch').getByRole('button', { name: '들어가기' }));
    const bIn = await pollUntil(async () => (await B.locator('.big-code').count()) > 0, 8000);
    const stN2 = await srv.room(newRoomId);
    const c1 = await srv.counts();
    s.ok(
      bBox.startsWith(`상대가 새 판을 열었어요: 코드 ${newCode}`) &&
        !!bIn &&
        roomIdOf(B) === newRoomId &&
        (await seatIn(B, newRoomId))?.seatId === 'B' &&
        sameJson(stN2.seatIds, ['A', 'B']) &&
        errorsOf(B, 'ROOM_FULL').length === 0 &&
        c1.rooms - c0.rooms === 1,
      `(c) 실제 상대 B: "상대가 새 판을 열었어요" → [들어가기] → B 좌석(ROOM_FULL 0), 새 판 좌석 ${(stN2.seatIds ?? []).join('·')}, 새 판 방 +${c1.rooms - c0.rooms}`,
      JSON.stringify({ bBox, seatIds: stN2.seatIds, roomFull: errorsOf(B, 'ROOM_FULL').length }),
    );
    // 삭제된 원문 재전송 없음: 종료 뒤 다시 연 탭과 B가 받은 모든 프레임(복구 응답 포함)에 대화 원문이 없다
    const leaked = [...A2.__rec.recv, ...B.__rec.recv.slice(bEnd)].filter((j) => JSON.stringify(j).includes(CHAT_TEXT.slice(0, 5))).length;
    s.ok(leaked === 0, `(c) 종료 뒤 복구 응답·뷰 ${A2.__rec.recv.length + B.__rec.recv.length - bEnd}개 프레임에 종료 전 원문("${CHAT_TEXT}") 0개`);
  });

  // (c2) 내가 연 새 판의 응답을 잃고 탭을 닫은 뒤, 같은 기기에서 그 코드로 일반 입장(상대가 보낸 초대 링크)
  //      → 입장 전에 이 기기 보류 기록을 recover로 확인 → 내 A 좌석으로 복귀(join 없음). 수정 전: 일반 입장으로 B 좌석 차지
  await part(s, '(c2)', async () => {
    const ctxC = await s.context('pixel7');
    const ctxD = await s.context('desktop');
    const C = await s.page(ctxC, 'C');
    const D = await s.page(ctxD, 'D');
    const R = await setupRoom(s, srv, C, D, { label: '(c2) 방' });
    await endNow(D);
    await C.locator('.receipt-table').waitFor();
    await D.locator('.receipt-table').waitFor();
    const held = loseFirstJoined(C, 'create', { drop: false });
    await press(C, C.getByRole('button', { name: '새 판 열기' }));
    await mustPoll(() => held.lost, 5000, '새 판 joined(서버 커밋)');
    await C.close();
    const newRoomId = held.lost.roomId;
    const newCode = (await srv.room(R.roomId)).room?.rematch_code;
    const C2 = await s.page(ctxC, 'C2-link');
    await C2.goto(`${srv.base}/#/join/${newCode}`);
    await C2.locator('.big-code').waitFor({ timeout: 10_000 });
    const c2Room = roomIdOf(C2);
    const st = await srv.room(newRoomId);
    s.ok(
      c2Room === newRoomId && (await seatIn(C2, newRoomId))?.seatId === 'A' && sameJson(st.seatIds, ['A']) && seatReqs(C2, 'join').length === 0 && seatReqs(C2, 'recover').length >= 1,
      `(c2) 새 판 응답을 잃고 탭을 닫은 기기에서 그 코드(${newCode})의 초대 링크를 열면 입장 전에 recover ${seatReqs(C2, 'recover').length}번 → 내 A 좌석으로 복귀(join 프레임 ${seatReqs(C2, 'join').length}), 새 판 좌석 ${(st.seatIds ?? []).join('·')}`,
      JSON.stringify({ seat: await seatIn(C2, c2Room), seatIds: st.seatIds }),
    );
    await press(D, D.locator('.rematch').getByRole('button', { name: '들어가기' }));
    const dIn = await pollUntil(async () => (await D.locator('.big-code').count()) > 0, 8000);
    const st2 = await srv.room(newRoomId);
    s.ok(
      !!dIn && (await seatIn(D, newRoomId))?.seatId === 'B' && sameJson(st2.seatIds, ['A', 'B']) && errorsOf(D, 'ROOM_FULL').length === 0,
      `(c2) 실제 상대 D가 [들어가기]로 B 좌석(새 판 좌석 ${(st2.seatIds ?? []).join('·')}, ROOM_FULL ${errorsOf(D, 'ROOM_FULL').length})`,
    );
  });

  // (d) 응답 전 새로 고침(서버는 커밋) → 홈이 recover로 확인해 '이 기기에서 들어갔던 방'에 더함(자동 이동 없음) → 돌아가기 = 같은 A 좌석
  await part(s, '(d)', async () => {
    const ctxE = await s.context('desktop');
    const E = await s.page(ctxE, 'E-reload');
    await E.goto(`${srv.base}/#/`);
    const c0 = await srv.counts();
    const held = loseFirstJoined(E, 'create', { drop: false });
    await press(E, homeCreateBtn(E));
    await mustPoll(() => held.lost, 5000, 'joined(서버 커밋)');
    clearTap(E);
    const key = seatReqs(E, 'create')[0]?.requestKey;
    await E.reload();
    await homeCreateBtn(E).waitFor();
    const found = await pollUntil(async () => {
      const t = await homeStatus(E);
      return t.includes('이미 앉아 있던 방') ? t : null;
    }, 8000);
    const st = await srv.room(held.lost.roomId);
    const list = norm(await E.locator('.resume-list').innerText().catch(() => ''));
    const recs = seatReqs(E, 'recover');
    const rj = recs.length ? joinedOf(E, recs[0].reqId) : [];
    const c1 = await srv.counts();
    s.ok(
      !!found &&
        list.includes(`코드 ${st.code}`) &&
        E.url().endsWith('#/') &&
        recs.length === 1 &&
        recs[0].requestKey === key &&
        recs[0].abandon === true &&
        rj[0]?.result.recovered === true &&
        seatReqs(E, 'create').length === 1 &&
        c1.rooms - c0.rooms === 1 &&
        sameJson(st.seatIds, ['A']) &&
        (await reqRecs(E)).length === 0,
      `(d) 방 만들기 응답 전에 새로 고침 → 홈이 recover(abandon) 1번으로 이미 만든 방을 찾아 상태 줄 "${found ?? '-'}" + 목록 "코드 ${st.code} · 돌아가기"(자동 이동 없음), create 다시 보내지 않음, 방 +${c1.rooms - c0.rooms}`,
    );
    await press(E, E.locator('.resume-list a').first());
    await E.locator('.big-code').waitFor({ timeout: 8000 });
    s.ok(roomIdOf(E) === held.lost.roomId && (await seatIn(E, held.lost.roomId))?.seatId === 'A', '(d) 목록 [돌아가기] → 같은 방 A 좌석 로비');
  });

  // (d2) 응답 전 새로 고침(서버 처리 전: 요청이 옛 연결에 붙잡혀 있음) → 홈 recover(abandon) → 서버에 없음 → 묘비, 기록 삭제
  //      → 늦게 닿은 원래 create는 REQUEST_EXPIRED(포기한 방 만들기가 몰래 실행되지 않음)
  await part(s, '(d2)', async () => {
    const ctxF = await s.context('desktop');
    const F = await s.page(ctxF, 'F-reload-early');
    await F.goto(`${srv.base}/#/`);
    const c0 = await srv.counts();
    const held = holdFirst(F, 'create');
    await press(F, homeCreateBtn(F));
    await mustPoll(() => held.raw, 5000, 'create 붙잡음');
    F.__rec.control.onClientMessage = null;
    await F.reload();
    await homeCreateBtn(F).waitFor();
    await mustPoll(async () => (await reqRecs(F)).length === 0 && seatReqs(F, 'recover').length === 1, 8000, '보류 기록 확인·정리');
    await sleep(200);
    const c1 = await srv.counts();
    // 새로 고침으로 그 페이지의 옛 연결은 사라졌다: 붙잡아 둔 원래 create 프레임을 그대로 새 연결(Node WebSocket)로 늦게 보낸다
    const late = await wsClient(`ws://127.0.0.1:${srv.port}/ws`);
    late.ws.send(held.raw);
    const lateErr = await mustPoll(() => late.inbox.find((j) => j && j.reqId === held.reqId), 5000, '늦은 create 응답');
    late.ws.close();
    await sleep(300);
    const c2 = await srv.counts();
    const rec = seatReqs(F, 'recover')[0];
    s.ok(
      rec?.abandon === true &&
        rec.requestKey === JSON.parse(held.raw).requestKey &&
        errorsOf(F, 'REQUEST_NOT_FOUND').length === 1 &&
        lateErr.t === 'error' &&
        lateErr.code === 'REQUEST_EXPIRED' &&
        !!c1.requests &&
        c1.requests.abandoned - c0.requests.abandoned === 1 &&
        c2.rooms === c0.rooms &&
        c2.seats === c0.seats &&
        (await seatsOf(F)).length === 0 &&
        !(await homeStatus(F)).includes('이미 앉아 있던 방'),
      `(d2) 서버 처리 전 새로 고침 → recover(abandon) → REQUEST_NOT_FOUND(묘비 +${c1.requests ? c1.requests.abandoned - c0.requests.abandoned : '-'}) → 늦게 닿은 원래 create(같은 프레임)는 ${lateErr.t === 'error' ? lateErr.code : lateErr.t}, 방 ${c2.rooms - c0.rooms}·좌석 ${c2.seats - c0.seats}(실행 안 됨)`,
    );
  });

  // (e) 같은 브라우저 두 탭이 동시에 [새 판 열기] → 새 판 방 하나·좌석 하나, 두 탭 모두 같은 A 좌석. 상대는 B
  await part(s, '(e)', async () => {
    const ctxF = await s.context('desktop');
    const ctxG = await s.context('desktop');
    const F1 = await s.page(ctxF, 'F1');
    const G = await s.page(ctxG, 'G');
    const R = await setupRoom(s, srv, F1, G, { label: '(e) 방' });
    const F2 = await s.page(ctxF, 'F2-tab');
    await F2.goto(`${srv.base}/#/room/${R.roomId}`);
    await F2.locator('.chat-layout').waitFor();
    await endNow(G);
    await F1.locator('.receipt-table').waitFor();
    await F2.locator('.receipt-table').waitFor();
    await G.locator('.receipt-table').waitFor();
    const c0 = await srv.counts();
    const nF1 = seatReqs(F1, 'create').length;
    const nF2 = seatReqs(F2, 'create').length;
    await Promise.all([F1.evaluate(() => document.querySelector('.rematch-open').click()), F2.evaluate(() => document.querySelector('.rematch-open').click())]);
    await F1.locator('.big-code').waitFor({ timeout: 10_000 });
    await F2.locator('.big-code').waitFor({ timeout: 10_000 });
    const r1 = roomIdOf(F1);
    const r2 = roomIdOf(F2);
    const st = await srv.room(r1);
    const c1 = await srv.counts();
    const cr = [...seatReqs(F1, 'create').slice(nF1), ...seatReqs(F2, 'create').slice(nF2)];
    const shared = sameKeys(cr);
    const exists = errorsOf(F1, 'REMATCH_EXISTS').length + errorsOf(F2, 'REMATCH_EXISTS').length;
    const recov = [...cr.flatMap((f) => [...joinedOf(F1, f.reqId), ...joinedOf(F2, f.reqId)])].filter((j) => j.result.recovered === true).length;
    s.note(`(e) 두 탭의 새 판 요청 키: ${shared ? `같은 키(기기 공유) → 서버 실행 1·복구 ${recov}` : `다른 키 → 진 탭 REMATCH_EXISTS ${exists}번 뒤 남은 키 recover`}`);
    s.ok(
      !!r1 && r1 === r2 && (await seatIn(F1, r1))?.seatId === 'A' && sameJson(st.seatIds, ['A']) && c1.rooms - c0.rooms === 1 && c1.seats - c0.seats === 1 && cr.length === 2 && (shared ? recov === 1 : exists === 1) && (await reqRecs(F1)).length === 0,
      `(e) 같은 브라우저 두 탭 동시 [새 판 열기] → 두 탭 모두 같은 새 판(코드 ${st.code})의 A 좌석, 서버 새 판 방 +${c1.rooms - c0.rooms}·좌석 +${c1.seats - c0.seats}, 보류 기록 0`,
      JSON.stringify({ r1: !!r1, same: r1 === r2, shared, exists, recov, creates: cr.length, seatIds: st.seatIds, seatF1: await seatIn(F1, r1), dRooms: c1.rooms - c0.rooms, dSeats: c1.seats - c0.seats, recs: await reqRecs(F1) }),
    );
    await press(G, G.locator('.rematch').getByRole('button', { name: '들어가기' }));
    await G.locator('.big-code').waitFor({ timeout: 8000 });
    const st2 = await srv.room(r1);
    s.ok(roomIdOf(G) === r1 && sameJson(st2.seatIds, ['A', 'B']) && (await seatIn(G, r1))?.seatId === 'B', `(e) 상대 G [들어가기] → B 좌석(새 판 좌석 ${(st2.seatIds ?? []).join('·')})`);
  });

  // (e2) 같은 브라우저 두 탭이 같은 초대 코드로 거의 동시에 들어감(R7 '같은 기기 두 탭의 같은 코드 입장 → 한 좌석', 7단계 2차 독립 검증 R7-JOIN-TWO-TABS).
  //      탭 사이 저장소 전파는 비동기라(Chromium은 렌더러마다 사본) 두 탭이 서로의 기록을 못 보고 키가 둘이 될 수 있다 → 진 탭은 ROOM_FULL.
  //      수정 전(e9bf976 작업 트리): 그 탭이 '들어가지 못했어요'(같은 순간 해시 이동·같은 링크 동시 열기 6/6). 이 기기가 그 B 좌석을 가졌는데도.
  //      수정 뒤: 기기 공유 기록을 탭 사이 잠금(Web Locks) 안에서 열어 키가 둘이 되는 일을 줄이고, 그래도 ROOM_FULL이면 실패 화면 전에
  //      이 기기의 다른 탭 좌석·기록을 확인(recover 읽기만)해 같은 B 좌석으로 간다.
  //      ① 실제 경합 4회(같은 순간 해시 이동 ×2, 같은 링크 동시 열기 ×2) ② 전파 지연을 정해 놓고(한 탭에서 다른 탭이 쓴 'wm:req:*'·'wm:seat:*'를
  //      잠시 못 보게 함 = 늦게 전파된 사본) 두 경로: 이긴 탭이 아직 응답을 기다림 → 남은 기록 recover / 이긴 탭이 응답을 받아 좌석 저장 → 그 좌석
  //      ③ 정말 다 찬 방(다른 기기)은 확인 뒤 그대로 '들어가지 못했어요'(recover 없음)
  await part(s, '(e2)', async () => {
    const ctxX = await s.context('desktop');
    const ctxY = await s.context('pixel7');
    const X = await s.page(ctxX, 'X-host');
    const settled = (P) =>
      pollUntil(async () => {
        if ((await P.locator('.big-code').count()) > 0) return 'lobby';
        const h1 = await P.locator('h1').first().innerText().catch(() => '');
        return /못했어요/.test(h1) ? `fail:${h1}` : null;
      }, 12_000, 100);
    const atSameMoment = async (pages, hash) => {
      const at = Date.now() + 400;
      await Promise.all(pages.map((P) => P.evaluate(([t, hsh]) => setTimeout(() => (location.hash = hsh), Math.max(0, t - Date.now())), [at, hash])));
      await sleep(450);
    };
    const keyCount = (frames) => new Set(frames.map((f) => f.requestKey)).size;

    // ① 실제 경합
    const trials = [];
    for (let t = 0; t < 4; t++) {
      const { code, roomId } = await createRoom(srv, X);
      const c0 = await srv.counts();
      const Y1 = await s.page(ctxY, `Y1-race${t}`);
      const Y2 = await s.page(ctxY, `Y2-race${t}`);
      const hashMove = t % 2 === 0;
      if (hashMove) {
        await Y1.goto(`${srv.base}/#/`);
        await Y2.goto(`${srv.base}/#/`);
        await homeCreateBtn(Y1).waitFor();
        await homeCreateBtn(Y2).waitFor();
        await atSameMoment([Y1, Y2], `#/join/${code}`);
      } else {
        await Promise.all([Y1.goto(`${srv.base}/#/join/${code}`), Y2.goto(`${srv.base}/#/join/${code}`)]);
      }
      const o1 = await settled(Y1);
      const o2 = await settled(Y2);
      const joins = [...seatReqs(Y1, 'join'), ...seatReqs(Y2, 'join')];
      const st = await srv.room(roomId);
      const c1 = await srv.counts();
      trials.push({
        t,
        how: hashMove ? '해시' : '링크',
        o1,
        o2,
        same: roomIdOf(Y1) === roomId && roomIdOf(Y2) === roomId,
        seatB: (await seatIn(Y1, roomId))?.seatId === 'B',
        seats: st.seatIds,
        dSeats: c1.seats - c0.seats,
        keys: keyCount(joins),
        roomFull: errorsOf(Y1, 'ROOM_FULL').length + errorsOf(Y2, 'ROOM_FULL').length,
        recovers: seatReqs(Y1, 'recover').length + seatReqs(Y2, 'recover').length,
        recs: (await reqRecs(Y1))?.length,
      });
      await Y1.close();
      await Y2.close();
    }
    const bad = trials.filter((x) => !(x.o1 === 'lobby' && x.o2 === 'lobby' && x.same && x.seatB && sameJson(x.seats, ['A', 'B']) && x.dSeats === 1 && x.recs === 0));
    s.note(`(e2)① 실제 경합 ${trials.length}회: ${trials.map((x) => `#${x.t}(${x.how}) 키 ${x.keys}개·ROOM_FULL ${x.roomFull}·recover ${x.recovers}`).join(' / ')}`);
    s.ok(
      bad.length === 0,
      `(e2)① 같은 브라우저 두 탭이 같은 코드로 동시에(같은 순간 해시 이동 ×2·같은 링크 동시 열기 ×2) → 매번 두 탭 모두 같은 방 B 좌석 로비('들어가지 못했어요' 0), 서버 좌석 A·B(+1), 보류 기록 0. 키가 둘이 된 시도 ${trials.filter((x) => x.keys > 1).length}회`,
      JSON.stringify(bad),
    );

    // ② 전파 지연을 정해 놓은 두 경로. 그 탭에서만 다른 탭이 쓴 기록·좌석을 못 보게 한다(자기가 쓴 것은 보임). 깃발을 켜면 보인다(늦게 전파됨)
    const staleInit = () => {
      const own = new Set();
      const S = Storage.prototype;
      const key0 = S.key;
      const get0 = S.getItem;
      const set0 = S.setItem;
      const hidden = (k) => typeof k === 'string' && !own.has(k) && ((k.startsWith('wm:req:') && !window.__wmShowReq) || (k.startsWith('wm:seat:') && !window.__wmShowSeat));
      S.setItem = function (k, v) {
        own.add(String(k));
        return set0.call(this, k, v);
      };
      S.getItem = function (k) {
        return hidden(String(k)) ? null : get0.call(this, k);
      };
      S.key = function (i) {
        const k = key0.call(this, i);
        return k !== null && hidden(k) ? null : k;
      };
    };
    /** 상태 문장(role=status)과 제목에 나온 글을 window.__statusTexts에 한 번씩 남긴다(해시 이동 사이에도 같은 문서, 50개까지) */
    const statusSpyInit = () => {
      window.__statusTexts = [];
      const grab = () => {
        for (const el of document.querySelectorAll('main [role="status"], main h1')) {
          const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
          if (t && !window.__statusTexts.includes(t.slice(0, 120)) && window.__statusTexts.length < 50) window.__statusTexts.push(t.slice(0, 120));
        }
      };
      const start = () => new MutationObserver(grab).observe(document.body, { childList: true, subtree: true, characterData: true });
      if (document.body) start();
      else document.addEventListener('DOMContentLoaded', start);
    };
    const sameDevicePart = '이 기기의 다른 탭이 먼저 들어갔는지 확인하는 중';
    let fullCode = null;
    let fullRoom = null;
    for (const path of ['기록', '좌석']) {
      const { code, roomId } = await createRoom(srv, X);
      const c0 = await srv.counts();
      const Y1 = await s.page(ctxY, `Y1-${path}`);
      const Y2 = await s.page(ctxY, `Y2-${path}-늦은전파`);
      await Y2.addInitScript(staleInit);
      await Y2.addInitScript(statusSpyInit);
      const held = loseFirstJoined(Y1, 'join', { drop: false });
      await Y1.goto(`${srv.base}/#/join/${code}`);
      await mustPoll(() => held.lost, 5000, `(e2)② ${path}: 탭1 join 서버 커밋(joined 붙잡음)`);
      const k1 = seatReqs(Y1, 'join')[0]?.requestKey;
      const y1Recs = await reqRecs(Y1);
      await Y2.goto(`${srv.base}/#/join/${code}`);
      // 확인 기다림(최대 1.5초) 안에 늦은 전파를 흉내 내야 하므로 ROOM_FULL을 보자마자 깃발을 켠다(문장 확인은 나중에 기록으로)
      await mustPoll(() => errorsOf(Y2, 'ROOM_FULL').length > 0, 5000, `(e2)② ${path}: 탭2 ROOM_FULL`);
      if (path === '기록') {
        // 탭1 기록이 늦게 전파됨: 탭1은 아직 응답을 기다린다 → 탭2는 그 키를 recover(읽기만)로 확인
        await Y2.evaluate(() => {
          window.__wmShowReq = true;
        });
        await Y2.locator('.big-code').waitFor({ timeout: 5000 });
        held.deliver();
      } else {
        // 탭1이 응답을 받아 좌석을 저장함(그 좌석 저장이 storage 사건으로 전파). 기록은 계속 못 봄 → 좌석으로
        await Y2.evaluate(() => {
          window.__wmShowSeat = true;
        });
        held.deliver();
        await Y2.locator('.big-code').waitFor({ timeout: 5000 });
      }
      clearTap(Y1);
      await Y1.locator('.big-code').waitFor({ timeout: 5000 });
      const j2 = seatReqs(Y2, 'join');
      const rv = seatReqs(Y2, 'recover');
      const texts = await Y2.evaluate(() => window.__statusTexts ?? []);
      const checking = texts.find((t) => t.includes(sameDevicePart)) ?? '';
      const st = await srv.room(roomId);
      const c1 = await srv.counts();
      s.ok(
        typeof k1 === 'string' &&
          y1Recs?.length === 1 &&
          j2.length === 1 &&
          j2[0].requestKey !== k1 &&
          errorsOf(Y2, 'ROOM_FULL').length === 1 &&
          !!checking &&
          !texts.some((t) => t.includes('못했어요')) &&
          (path === '기록' ? rv.length === 1 && rv[0].requestKey === k1 && rv[0].abandon !== true && joinedOf(Y2, rv[0].reqId)[0]?.result.recovered === true : rv.length === 0) &&
          roomIdOf(Y2) === roomId &&
          roomIdOf(Y1) === roomId &&
          (await seatIn(Y2, roomId))?.seatId === 'B' &&
          (await seatKeyIs(Y2, roomId, k1)) &&
          sameJson(st.seatIds, ['A', 'B']) &&
          c1.seats - c0.seats === 1 &&
          c1.rooms === c0.rooms &&
          (await reqRecs(Y1))?.length === 0,
        `(e2)② ${path === '기록' ? '탭1이 아직 응답을 기다림(기록이 늦게 보임)' : '탭1이 응답을 받아 좌석 저장(좌석이 늦게 보임)'}: 탭2는 다른 키로 join → ROOM_FULL → "${norm(checking).slice(0, 40)}…" → ${path === '기록' ? '탭1 키로 recover(abandon 없음, 실행 없음) → recovered' : 'recover 없이 저장된 좌석으로'} → 두 탭 모두 같은 B 좌석(같은 재접속 키). 서버 좌석 ${(st.seatIds ?? []).join('·')}(+${c1.seats - c0.seats}), 방 그대로, 보류 기록 0`,
        JSON.stringify({ k1: typeof k1, y1Recs: y1Recs?.length, j2: j2.length, differ: j2[0]?.requestKey !== k1, recovers: rv.map((f) => ({ same: f.requestKey === k1, abandon: f.abandon === true })), seatIds: st.seatIds, dSeats: c1.seats - c0.seats }),
      );
      fullCode = code;
      fullRoom = roomId;
      await Y1.close();
      await Y2.close();
    }

    // ③ 정말 다 찬 방: 다른 기기는 이 기기 기록·좌석이 없으므로 확인(최대 1.5초) 뒤 그대로 실패 화면
    const ctxZ = await s.context('desktop');
    const Z = await s.page(ctxZ, 'Z-third');
    const c0 = await srv.counts();
    const t0 = Date.now();
    await Z.goto(`${srv.base}/#/join/${fullCode}`);
    await Z.getByRole('heading', { name: '들어가지 못했어요' }).waitFor({ timeout: 6000 });
    const ms = Date.now() - t0;
    const body = norm(await Z.locator('main').innerText());
    const c1 = await srv.counts();
    s.ok(
      errorsOf(Z, 'ROOM_FULL').length === 1 && seatReqs(Z, 'recover').length === 0 && body.includes('두 사람이 이미 들어온 방') && ms < 5000 && c1.seats === c0.seats && sameJson((await srv.room(fullRoom)).seatIds, ['A', 'B']) && (await seatsOf(Z))?.length === 0,
      `(e2)③ 다른 기기가 다 찬 방 코드로 → ROOM_FULL → 이 기기에 그 코드 좌석·기록이 없어 ${(ms / 1000).toFixed(1)}초 만에 "들어가지 못했어요"(recover 0, 좌석 그대로)`,
    );
  });

  // (f) 두 참가자 동시 [새 판 열기](두 create를 붙잡았다가 같은 순간 서버로) → 새 판 방 하나, 이긴 쪽 A·진 쪽 B. 진 쪽 상자는 깜박임 없이 '상대가 새 판을 열었어요'.
  //     두 연결의 프레임 도착 순서는 정하지 않는다(이긴 쪽 = 새 판 로비가 된 쪽). 옛 방 뷰(새 판 코드가 담김)는 각자 create 응답을 받은 뒤 0.6초
  //     늦게 준다: 진 쪽이 REMATCH_EXISTS를 코드 없는 뷰에서 받는 경우(서버 뷰 발행이 거절 응답보다 늦음)를 늘 만든다 — 그 사이 [새 판 열기]는 눌리지 않아야 한다
  await part(s, '(f)', async () => {
    const ctxH = await s.context('desktop');
    const ctxI = await s.context('pixel7');
    const Hh = await s.page(ctxH, 'H');
    const I = await s.page(ctxI, 'I');
    const R = await setupRoom(s, srv, Hh, I, { label: '(f) 방' });
    await endNow(Hh);
    await Hh.locator('.receipt-table').waitFor();
    await I.locator('.receipt-table').waitFor();
    await Hh.evaluate(boxSpy);
    await I.evaluate(boxSpy);
    const c0 = await srv.counts();
    const hHeld = holdFirst(Hh, 'create');
    const iHeld = holdFirst(I, 'create');
    await Promise.all([press(Hh, Hh.getByRole('button', { name: '새 판 열기' })), press(I, I.getByRole('button', { name: '새 판 열기' }))]);
    await mustPoll(() => hHeld.raw && iHeld.raw, 5000, '두 create 붙잡음');
    Hh.__rec.control.onClientMessage = null;
    I.__rec.control.onClientMessage = null;
    const viewHold = (P, reqId) => {
      const st = { replied: false, views: [] };
      P.__rec.control.onServerMessage = (j, raw, conn) => {
        if (j && j.t === 'view' && j.roomId === R.roomId && !st.replied) {
          st.views.push(raw);
          return 'handled';
        }
        if (j && (j.t === 'joined' || j.t === 'error') && j.reqId === reqId && !st.replied) {
          st.replied = true;
          setTimeout(() => {
            for (const v of st.views) {
              try {
                conn.ws.send(v);
              } catch {
                // 닫힘
              }
            }
            st.views = [];
          }, 600);
        }
        return undefined;
      };
    };
    viewHold(Hh, hHeld.reqId);
    viewHold(I, iHeld.reqId);
    hHeld.release();
    iHeld.release();
    // 진 쪽이 거절을 처리한 직후(뷰는 아직 안 옴): [새 판 열기]가 눌리지 않는 상태인가(클라이언트 existsUntil)
    const early = await mustPoll(async () => {
      for (const P of [Hh, I]) {
        if (errorsOf(P, 'REMATCH_EXISTS').length === 0) continue;
        await sleep(250);
        return { name: P.__name, busy: await P.locator('.rematch-open').getAttribute('aria-disabled').catch(() => null), box: norm(await P.locator('.rematch').innerText()) };
      }
      return null;
    }, 8000, '진 쪽 REMATCH_EXISTS');
    const winner = await mustPoll(async () => ((await Hh.locator('.big-code').count()) > 0 ? Hh : (await I.locator('.big-code').count()) > 0 ? I : null), 8000, '이긴 쪽 새 판 로비');
    const loser = winner === Hh ? I : Hh;
    const newCode = (await winner.locator('.big-code').innerText()).trim();
    const newId = roomIdOf(winner);
    await mustPoll(async () => norm(await loser.locator('.rematch').innerText()).startsWith(`상대가 새 판을 열었어요: 코드 ${newCode}`), 6000, '진 쪽 상자');
    await sleep(300);
    const lHist = await boxHist(loser);
    const lSt = await endedStatus(loser);
    const c1 = await srv.counts();
    s.ok(
      early.name === loser.__name && early.busy === 'true' && early.box.startsWith('새 판 열기'),
      `(f) 진 쪽(${early.name})이 REMATCH_EXISTS를 받았는데 새 판 코드가 담긴 뷰는 아직(0.6초 늦춤): [새 판 열기] aria-disabled=${early.busy}(다시 눌러도 같은 거절이 되는 단추를 막음), 상자 "${early.box.slice(0, 12)}…"`,
    );
    s.ok(
      errorsOf(loser, 'REMATCH_EXISTS').length === 1 &&
        errorsOf(winner, 'REMATCH_EXISTS').length === 0 &&
        c1.rooms - c0.rooms === 1 &&
        (await seatIn(winner, newId))?.seatId === 'A' &&
        lHist.length === 2 &&
        lHist[0].startsWith('새 판 열기') &&
        lHist[1].startsWith(`상대가 새 판을 열었어요: 코드 ${newCode}`) &&
        lSt.includes(newCode) &&
        !lSt.includes('열리지 않았어요') &&
        (await reqRecs(loser)).length === 0 &&
        (await srv.room(R.roomId)).room?.rematch_code === newCode,
      `(f) 두 참가자 동시 새 판 → 서버 새 판 방 +${c1.rooms - c0.rooms}(${winner.__name}가 A), 진 쪽(${loser.__name}) REMATCH_EXISTS → 상자 ${lHist.length}단계 [${lHist.map((t) => t.slice(0, 12)).join(' → ')}](확인 중·다시 열기 깜박임 없음), 상태 줄 "${lSt}", 보류 기록 0`,
      JSON.stringify({ lHist, lSt }),
    );
    await press(loser, loser.locator('.rematch').getByRole('button', { name: '들어가기' }));
    await loser.locator('.big-code').waitFor({ timeout: 8000 });
    const st = await srv.room(newId);
    s.ok(roomIdOf(loser) === newId && (await seatIn(loser, newId))?.seatId === 'B' && sameJson(st.seatIds, ['A', 'B']), `(f) 진 쪽(${loser.__name}) [들어가기] → 같은 새 판 B 좌석(좌석 ${(st.seatIds ?? []).join('·')})`);
  });

  // (g1) 의도한 떠남(응답 전에 다른 화면으로) — 요청이 아직 서버에 닿지 않음: 다음 홈 확인이 recover(abandon)로 묘비를 남겨
  //      늦게 닿은 원래 create는 실행되지 않는다(REQUEST_EXPIRED). 응답 유실 복구(자동 재전송)와 달리 떠난 뒤에는 다시 보내지 않는다
  await part(s, '(g1)', async () => {
    const ctxJ = await s.context('desktop');
    const J = await s.page(ctxJ, 'J-leave');
    await J.goto(`${srv.base}/#/`);
    const c0 = await srv.counts();
    const held = holdFirst(J, 'create', true);
    await press(J, homeCreateBtn(J));
    await mustPoll(() => held.raw, 5000, 'create 붙잡음');
    await J.getByRole('link', { name: '60초 혼자 연습' }).click();
    await J.locator('#practice-input').waitFor();
    await sleep(300);
    const recsLeave = await reqRecs(J);
    const nCreate = seatReqs(J, 'create').length;
    await J.evaluate(() => {
      location.hash = '#/';
    });
    await homeCreateBtn(J).waitFor();
    await mustPoll(async () => (await reqRecs(J)).length === 0, 8000, '홈 확인으로 기록 정리');
    const c1 = await srv.counts();
    J.__rec.control.onClientMessage = null;
    held.release();
    await mustPoll(() => errorsOf(J, 'REQUEST_EXPIRED').length > 0, 5000, '늦은 create 응답');
    await sleep(500);
    const c2 = await srv.counts();
    s.ok(
      recsLeave?.length === 1 &&
        recsLeave[0].released &&
        nCreate === 1 &&
        seatReqs(J, 'create').length === 1 &&
        seatReqs(J, 'recover')[0]?.abandon === true &&
        !!c1.requests &&
        c1.requests.abandoned - c0.requests.abandoned === 1 &&
        c2.rooms === c0.rooms &&
        (await seatsOf(J)).length === 0 &&
        J.url().endsWith('#/'),
      `(g1) 응답 전 [60초 혼자 연습]으로 떠남 → 다시 보내지 않음(create ${seatReqs(J, 'create').length}번), 기록은 '기다리지 않음'으로 남김 → 홈 확인 recover(abandon) → 묘비 +${c1.requests ? c1.requests.abandoned - c0.requests.abandoned : '-'} → 늦게 닿은 원래 create REQUEST_EXPIRED, 방 ${c2.rooms - c0.rooms}(몰래 실행 없음), 좌석 저장 0`,
    );
  });

  // (g2) 의도한 떠남 — 이미 실행됨(서버 커밋, 응답이 떠난 뒤 도착): 화면은 그 방으로 가지 않고 좌석만 저장 → 홈 '이 기기에서 들어갔던 방'에 보임
  await part(s, '(g2)', async () => {
    const ctxK = await s.context('pixel7');
    const K = await s.page(ctxK, 'K-leave-late');
    await K.goto(`${srv.base}/#/`);
    const c0 = await srv.counts();
    const held = loseFirstJoined(K, 'create', { drop: false });
    await press(K, homeCreateBtn(K));
    await mustPoll(() => held.lost, 5000, 'joined(서버 커밋) 붙잡음');
    await press(K, K.getByRole('link', { name: '60초 혼자 연습' }));
    await K.locator('#practice-input').waitFor();
    clearTap(K);
    held.deliver();
    await mustPoll(async () => (await seatsOf(K)).length === 1, 5000, '늦은 joined로 좌석 저장');
    await sleep(500);
    const onPractice = K.url().endsWith('#/practice');
    const st = await srv.room(held.lost.roomId);
    await K.evaluate(() => {
      location.hash = '#/';
    });
    await homeCreateBtn(K).waitFor();
    const list = norm(await K.locator('.resume-list').innerText().catch(() => ''));
    const c1 = await srv.counts();
    s.ok(
      onPractice && (await seatIn(K, held.lost.roomId))?.seatId === 'A' && (await reqRecs(K)).length === 0 && list.includes(`코드 ${st.code}`) && c1.rooms - c0.rooms === 1 && seatReqs(K, 'create').length === 1,
      `(g2) 응답 전에 떠났는데 서버가 이미 만든 방: 늦은 응답으로 화면은 #/practice 그대로(자동 이동 없음), 좌석만 저장·기록 지움 → 홈 목록 "코드 ${st.code} · 돌아가기", 방 +${c1.rooms - c0.rooms}, 다시 보내지 않음`,
    );
  });

  await keysNotInLog(s, [srv]);
  await consoleCheck(s);
}

// ===========================================================================
// E18 좌석 복구(7단계): 저장소를 못 쓰는 브라우저 · 서버 재시작 · 결과 미확인(15초) 뒤 확인
// ===========================================================================

async function E18({ s, srv, H }) {
  s.note('데스크톱·Pixel 7 Chromium. (h) addInitScript로 window.localStorage 접근이 SecurityError를 던지게 함(사생활 보호 모드 흉내). (i) 하니스 파일 DB 서버를 같은 포트·같은 DB로 닫았다 다시 띄움. (j) context.clock으로 15초 진행');

  // (h) 저장소를 못 쓰는 브라우저: 안내 문구, 같은 탭 재연결 복구는 된다. 새로 고치면 좌석 정보가 없다(안내대로)
  await part(s, '(h)', async () => {
    const ctxL = await s.context('pixel7');
    await ctxL.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        configurable: true,
        get() {
          throw new DOMException('저장소 막힘(e2e)', 'SecurityError');
        },
      });
    });
    const L = await s.page(ctxL, 'L-nostorage');
    await L.goto(`${srv.base}/#/`);
    const blocked = await L.evaluate(() => {
      try {
        window.localStorage.getItem('x');
        return false;
      } catch {
        return true;
      }
    });
    const note = norm(await L.locator('.storage-note').innerText().catch(() => ''));
    const c0 = await srv.counts();
    const lost = loseFirstJoined(L, 'create', { refuseMs: 1200 });
    await press(L, homeCreateBtn(L));
    await L.locator('.big-code').waitFor({ timeout: 10_000 });
    clearTap(L);
    const roomL = roomIdOf(L);
    const creates = seatReqs(L, 'create');
    const joined = lost.lost ? joinedOf(L, lost.lost.reqId) : [];
    const c1 = await srv.counts();
    s.ok(
      blocked && note.startsWith(NO_STORAGE_PART) && creates.length === 2 && sameKeys(creates) && joined[1]?.result.recovered === true && roomL === lost.lost?.roomId && c1.rooms - c0.rooms === 1 && c1.seats - c0.seats === 1,
      `(h) localStorage 막힘 → 홈 안내 "${note.slice(0, 60)}…", 방 만들기 joined 유실 → 같은 탭에서 다시 연결되어 같은 요청 키로 다시 보냄 → recovered(같은 방), 서버 방 +${c1.rooms - c0.rooms}`,
    );
    await L.reload();
    await L.getByRole('heading', { name: '이 기기에는 이 방의 좌석 정보가 없어요' }).waitFor({ timeout: 6000 });
    s.ok(true, '(h) 새로 고치면 좌석 정보가 없다는 화면(미리 안내한 복구 범위와 같음)');
  });

  // (i) 서버 재시작(파일 DB): 방 만들기 joined 유실 → 서버가 닫혔다 같은 DB로 다시 뜸 → 같은 요청 키로 다시 보내 recovered.
  //     입장 joined 유실 + 탭 닫기 → 서버 재시작 → 같은 기기 홈이 recover로 B 좌석을 찾음
  const srvF = await H.newServer({ file: true });
  await part(s, '(i)', async () => {
    const ctxM = await s.context('desktop');
    const ctxN = await s.context('pixel7');
    const M = await s.page(ctxM, 'M-restart');
    await M.goto(`${srvF.base}/#/`);
    const c0 = await srvF.counts();
    const lost = loseFirstJoined(M, 'create', { refuseMs: null });
    await press(M, homeCreateBtn(M));
    await mustPoll(() => lost.lost, 5000, 'joined(서버 커밋)');
    await srvF.restart();
    M.__rec.control.refuse = false;
    await M.locator('.big-code').waitFor({ timeout: 12_000 });
    clearTap(M);
    const codeM = (await M.locator('.big-code').innerText()).trim();
    const roomM = roomIdOf(M);
    const creates = seatReqs(M, 'create');
    const joined = joinedOf(M, lost.lost.reqId);
    const c1 = await srvF.counts();
    s.ok(
      creates.length === 2 && sameKeys(creates) && joined.length === 2 && joined[1].result.recovered === true && roomM === lost.lost.roomId && c1.rooms - c0.rooms === 1 && c1.seats - c0.seats === 1 && c1.requests?.done === 1,
      `(i) 방 만들기 응답 유실 뒤 서버 재시작(같은 파일 DB) → 같은 요청 키로 다시 보냄 → recovered(같은 방 ${codeM}), DB 방 ${c1.rooms}·좌석 ${c1.seats}·요청 기록 done ${c1.requests?.done ?? '-'}`,
    );
    const N = await s.page(ctxN, 'N-restart');
    const heldN = loseFirstJoined(N, 'join', { drop: false });
    await N.goto(`${srvF.base}/#/join/${codeM}`);
    await mustPoll(() => heldN.lost, 5000, '입장 joined(서버 커밋)');
    await N.close();
    await srvF.restart();
    const N2 = await s.page(ctxN, 'N2-reopen');
    await N2.goto(`${srvF.base}/#/`);
    const found = await pollUntil(async () => (await homeStatus(N2)).includes('이미 앉아 있던 방'), 10_000);
    const list = norm(await N2.locator('.resume-list').innerText().catch(() => ''));
    await press(N2, N2.locator('.resume-list a').first());
    await N2.locator('.big-code').waitFor({ timeout: 8000 });
    await M.locator('.seat-row').nth(1).getByText('● 들어옴').waitFor({ timeout: 10_000 });
    const st = await srvF.room(roomM);
    const c2 = await srvF.counts();
    s.ok(
      !!found && list.includes(`코드 ${codeM}`) && roomIdOf(N2) === roomM && (await seatIn(N2, roomM))?.seatId === 'B' && sameJson(st.seatIds, ['A', 'B']) && c2.rooms === c1.rooms && seatReqs(N2, 'join').length === 0,
      `(i) 입장 응답 유실 + 탭 닫기 → 서버 재시작 → 같은 기기 홈이 recover로 B 좌석을 찾아 목록에 "코드 ${codeM}" → [돌아가기] = B 좌석(좌석 ${(st.seatIds ?? []).join('·')}, join 다시 보내지 않음), A 화면 '● 들어옴'`,
    );
  });
  // (j) 결과 미확인: 새 판 응답을 잃고 15초 동안 다시 연결되지 않으면 '아직 확인하지 못했어요'(기록 남김) → 연결되면 recover로 확인 →
  //     '새 판을 열었어요'(내 A 좌석), 상대는 B
  await part(s, '(j)', async () => {
    const ctxQ = await s.context('desktop');
    const ctxR = await s.context('desktop');
    await ctxQ.clock.install();
    const Q = await s.page(ctxQ, 'Q-clock');
    const R = await s.page(ctxR, 'R');
    const RR = await setupRoom(s, srv, Q, R, { label: '(j) 방' });
    await endNow(R);
    await Q.locator('.receipt-table').waitFor();
    await R.locator('.receipt-table').waitFor();
    const c0 = await srv.counts();
    const nQ = seatReqs(Q, 'create').length;
    const lost = loseFirstJoined(Q, 'create', { refuseMs: null });
    await press(Q, Q.getByRole('button', { name: '새 판 열기' }));
    await mustPoll(() => lost.lost, 5000, '새 판 joined(서버 커밋)');
    await mustPoll(async () => (await endedStatus(Q)).includes(RESENDING_PART), 5000, '다시 보낼 차례 안내');
    await Q.clock.runFor(16_000);
    const unconf = await mustPoll(async () => {
      const t = await endedStatus(Q);
      return t.includes('아직 확인하지 못했어요') ? t : null;
    }, 5000, '결과 미확인 안내');
    const recsU = await reqRecs(Q);
    const nCreate = seatReqs(Q, 'create').length - nQ;
    clearTap(Q);
    await reconnectNow(Q);
    const newCode = (await srv.room(RR.roomId)).room?.rematch_code;
    const told = await mustPoll(async () => {
      const t = await endedStatus(Q);
      return t.includes(`새 판을 열었어요(코드 ${newCode})`) ? t : null;
    }, 12_000, '확인 결과 안내');
    const box = norm(await Q.locator('.rematch').innerText());
    const rec = seatReqs(Q, 'recover');
    s.ok(
      recsU?.length === 1 &&
        recsU[0].released &&
        nCreate === 1 &&
        seatReqs(Q, 'create').length - nQ === 1 &&
        rec.length >= 1 &&
        rec[0].abandon === true &&
        rec[0].requestKey === seatReqs(Q, 'create')[nQ]?.requestKey &&
        box.startsWith(`새 판을 열었어요: 코드 ${newCode}`) &&
        (await reqRecs(Q)).length === 0,
      `(j) 새 판 응답 유실 + 15초 동안 연결 안 됨 → "${unconf}"(보류 기록 남김, 다시 보내지 않음) → 다시 연결되면 recover(같은 요청 키) → 상태 줄 "${told}", 상자 '새 판을 열었어요'`,
    );
    await press(Q, Q.locator('.rematch').getByRole('button', { name: '들어가기' }));
    await Q.locator('.big-code').waitFor({ timeout: 8000 });
    const newId = roomIdOf(Q);
    await press(R, R.locator('.rematch').getByRole('button', { name: '들어가기' }));
    await R.locator('.big-code').waitFor({ timeout: 8000 });
    const st = await srv.room(newId);
    const c1 = await srv.counts();
    s.ok(
      newId === lost.lost.roomId && (await seatIn(Q, newId))?.seatId === 'A' && (await seatIn(R, newId))?.seatId === 'B' && sameJson(st.seatIds, ['A', 'B']) && c1.rooms - c0.rooms === 1,
      `(j) [들어가기] → 내 A 좌석, 상대 R [들어가기] → B 좌석(새 판 좌석 ${(st.seatIds ?? []).join('·')}, 방 +${c1.rooms - c0.rooms})`,
    );
  });

  await keysNotInLog(s, [srv, srvF]);
  await srvF.close().catch(() => {});
  await consoleCheck(s);
}

// ===========================================================================

const SCENARIOS = [
  ['E1', '두 기기 한 판: 방 만들기·코드 입장·카드·시작·기준 대화 여섯 단계(대안 방 포함)', E1, 120_000],
  ['E2', 'IME 조합·분해형(NFD)·제로폭 붙여넣기', E2, 60_000],
  ['E3', '휴대폰 자동완성 흉내(단어 단위 대치) → 데스크톱과 같은 원장', E3, 60_000],
  ['E4', '중복 탭(3번 탭) · 같은 좌석 두 탭 동시 발송', E4, 70_000],
  ['E5', '연결 복귀: send 직후 끊김 → 같은 commandId 재전송 · 컨텍스트 닫고 재방문', E5, 70_000],
  ['E6', '종료 직전 재접속 · 20분 만료 · 24시간 삭제', E6, 70_000],
  ['E7', '손 내밀기: 표시·숨기기·거두기, 강제 양도 없음 · 낭독 한 번(로비·대화 안내 줄)', E7, 60_000],
  ['E8', '골든 대화(카드 3종 × 16 수락 턴) + 새 판 2회차', E8, 180_000],
  ['E9', '레이아웃: 6개 뷰포트 × 홈·로비·대화·종료', E9, 150_000],
  ['E10', '60초 혼자 연습', E10, 50_000],
  ['E11', '사전 버전 고정(wm-dict-1 방 vs 현재 방) · 사전 내용 지문 안내', E11, 60_000],
  ['E12', '[낱말로 만들기] 빌더(검색·형태·무료 팔레트·동형어 자동 뜻) · 받은 낱말 칩', E12, 70_000],
  ['E13', '움직임 줄이기(토글·저장·기기 설정) · 낱말 카드 저장 · 대화상자·서랍 접근성', E13, 80_000],
  ['E14', '연결·화면 전환 견고성(C1·C3·C4·C8·C9·C11·C13·C15·C16·N1~N5) · 제한 끊김(1008·1009·1013) 백오프 · 새 오류 코드(RATE_LIMITED 등) · 종료 뒤 늦은 send', E14, 220_000],
  ['E15', '접근성: 키보드만으로 한 판(C6) · 칩 이름(C7) · 알림 잇기(C8) · 긴 메시지 확인(C10) · aria-label(C17) · <dialog> 대체 경로(H1)', E15, 120_000],
  ['E16', '비보안 컨텍스트(LAN 접속과 같은 조건, H5): 만들기·입장·보내기·같은 commandId 재전송·링크 복사 대체 경로 · 보안 헤더(C18, N5 CSP connect-src 요청 Host)', E16, 90_000],
  ['E17', '좌석 복구(7단계): 방 만들기·입장·새 판 응답 유실 → 같은 요청 키 재전송·recover · 응답 전 탭 닫기·새로 고침 · 두 탭·두 참가자 동시 새 판 · 의도한 떠남', E17, 150_000],
  ['E18', '좌석 복구(7단계): 저장소를 못 쓰는 브라우저 · 서버 재시작(파일 DB) 뒤 같은 키·recover · 결과 미확인(15초) 뒤 확인', E18, 120_000],
];

function withTimeout(p, ms, label) {
  let t;
  return Promise.race([
    p.finally(() => clearTimeout(t)),
    new Promise((_, rej) => {
      t = setTimeout(() => rej(new Error(`${label}(${Math.round(ms / 1000)}초)`)), ms);
    }),
  ]);
}

function pad(str, n) {
  const wide = (cp) => (cp >= 0x1100 && cp <= 0x11ff) || (cp >= 0x3130 && cp <= 0x318f) || (cp >= 0xac00 && cp <= 0xd7a3);
  const w = [...String(str)].reduce((a, c) => a + (wide(c.codePointAt(0)) ? 2 : 1), 0);
  return String(str) + ' '.repeat(Math.max(0, n - w));
}

async function main() {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  if (!noBuild) {
    console.log('- npm run build');
    execSync('npm run build', { cwd: ROOT, stdio: 'inherit' });
  } else if (!existsSync(resolve(ROOT, 'apps/client/dist/index.html'))) {
    console.error('apps/client/dist 가 없어요. --no-build 없이 실행하거나 npm run build 를 먼저 해 주세요.');
    process.exit(1);
  }
  const H = await startHarness();
  const stop = () => H.stop();
  process.on('exit', stop);
  process.on('SIGINT', () => {
    stop();
    process.exit(130);
  });
  const srv = await H.newServer();
  const dict = await H.dict('current');
  console.log(`- 하니스 제어 포트 ${H.port}, 서버 ${srv.base} (tickMs 200, :memory:, allowDictOverride), 사전 ${dict.version}, Playwright ${PW_VERSION}`);
  const browser = await chromium.launch();
  const browserVersion = browser.version();
  console.log(`- Chromium ${browserVersion}`);
  const results = [];
  try {
    for (const [id, title, fn, budget] of SCENARIOS) {
      if (ONLY && !ONLY.has(id)) continue;
      const s = new Scenario(id, title, browser);
      console.log(`\n[${id}] ${title}`);
      const remaining = GLOBAL_BUDGET_MS - (Date.now() - T0);
      if (remaining < 15_000) {
        s.error = '전체 시간 예산(14분)이 모자라 실행하지 않음';
        results.push(s);
        continue;
      }
      const run = fn({ s, srv, H, dict, browser });
      run.catch(() => {});
      try {
        await withTimeout(run, Math.min(budget, remaining), `${id} 시간 초과`);
      } catch (e) {
        s.error = e && e.message ? e.message.split('\n')[0] : String(e);
        console.log(`  ✗ 예외: ${s.error}`);
      }
      if (!s.passed) {
        for (const p of s.pages) if (!p.isClosed()) await s.shot(p, `FAIL-${p.__name}`).catch(() => {});
      }
      s.ms = Date.now() - s.startedAt;
      // 시나리오가 브라우저를 바꿔 끼웠다면(E16) 원래 브라우저로
      s.browser = browser;
      await s.closeAll();
      results.push(s);
    }
  } finally {
    await browser.close().catch(() => {});
    H.stop();
  }

  const summary = {
    ranAt: new Date().toISOString(),
    totalMs: Date.now() - T0,
    environment: {
      browser: `Chromium ${browserVersion} (Playwright ${PW_VERSION}, headless)`,
      node: process.version,
      dictVersion: dict.version,
      realDevices: false,
      webkit: false,
      note: 'Android·iPad는 Chromium 에뮬레이션(뷰포트·UA·터치·DPR). WebKit·Safari·실기기에서는 실행하지 않았다.',
    },
    scenarios: results.map((r) => r.toJSON()),
    smallTargets: SMALL_TARGETS,
    messageArea: MSG_AREA,
    observations: { crossTabLockStuckAfterTimeout: STUCK_LOCK.observed },
  };
  writeFileSync(resolve(OUT, 'results.json'), JSON.stringify(summary, null, 2));
  if (GOLDEN.cards.length) writeFileSync(resolve(OUT, 'golden-moments.json'), JSON.stringify(GOLDEN, null, 2));

  console.log('\n' + '='.repeat(78));
  console.log(`${pad('ID', 5)}${pad('결과', 6)}${pad('확인', 10)}${pad('시간', 8)}시나리오`);
  console.log('-'.repeat(78));
  for (const r of results) {
    const okN = r.checks.filter((c) => c.ok).length;
    console.log(`${pad(r.id, 5)}${pad(r.passed ? 'PASS' : 'FAIL', 6)}${pad(`${okN}/${r.checks.length}`, 10)}${pad(`${(r.ms / 1000).toFixed(1)}s`, 8)}${r.title}`);
  }
  console.log('-'.repeat(78));
  const failed = results.filter((r) => !r.passed);
  console.log(`전체 ${results.length}개 중 PASS ${results.length - failed.length}, FAIL ${failed.length} · ${((Date.now() - T0) / 1000).toFixed(1)}초 · Chromium 에뮬레이션(WebKit·실기기 아님)`);
  for (const r of failed) {
    console.log(`\n[${r.id}] 실패 내용`);
    if (r.error) console.log(`  예외: ${r.error}`);
    for (const c of r.checks.filter((x) => !x.ok)) console.log(`  ✗ ${c.label}${c.detail ? ` — ${c.detail}` : ''}`);
    for (const e of r.pageErrors) console.log(`  ! ${e}`);
    if (r.shots.length) console.log(`  스크린샷: ${r.shots.filter((x) => x.includes('FAIL')).join(', ')}`);
  }
  console.log(`\n결과 파일: e2e/out/results.json${GOLDEN.cards.length ? ', e2e/out/golden-moments.json' : ''}, 스크린샷 e2e/out/*.png`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
