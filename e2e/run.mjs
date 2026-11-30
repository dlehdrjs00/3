#!/usr/bin/env node
/**
 * E2E·모바일 검수(전역 Playwright, Chromium만). 실제 서버 + 실제 화면 + 두 기기 에뮬레이션.
 *
 *   npm run e2e                    # npm run build 후 E1~E13 전부
 *   npm run e2e -- --no-build      # dist가 이미 최신이면 빌드 건너뛰기
 *   npm run e2e -- --only=E1,E4    # 일부만
 *
 * - 서버: e2e/harness.ts(tsx)가 startServer({host:'127.0.0.1', dbPath:':memory:', clock: 조작 가능한 시계, tickMs:200,
 *   allowDictOverride:true})를 띄우고, 별도 127.0.0.1 제어 포트로 시계 앞당기기·tickNow·방 상태 요약을 준다(운영 코드 무변경).
 * - 브라우저: Chromium 하나. Android(Pixel 7)·iPad(iPad Pro 11) 모두 Chromium 에뮬레이션이다(WebKit 아님, 실기기 아님).
 * - 결과: 마지막에 시나리오별 PASS/FAIL 표, e2e/out/results.json, e2e/out/golden-moments.json, 스크린샷 e2e/out/*.png.
 *   실패가 하나라도 있으면 exit 1.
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
  dropConnection,
  expectPockets,
  inViewport,
  isSendCmd,
  joinByLink,
  mmssToSec,
  mustPoll,
  noHorizontalScroll,
  normMoved,
  pollUntil,
  press,
  readPockets,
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
const GLOBAL_BUDGET_MS = 9.5 * 60 * 1000;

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

async function consoleCheck(s, allow = null) {
  const errs = allow ? s.consoleErrors.filter((e) => !allow.test(e)) : s.consoleErrors;
  s.ok(errs.length === 0 && s.pageErrors.length === 0, '브라우저 콘솔 오류·페이지 예외 없음', [...s.pageErrors, ...errs].join(' | ') || undefined);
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
  s.ok(
    issue.includes('다른 탭에서 먼저 보냈어요. 바뀐 주머니로 다시 확인해 주세요.') && !issue.includes('상대가 먼저'),
    `진 탭 안내(같은 좌석의 다른 탭이 먼저 보냄 → '다른 탭에서'): "${issue}"`,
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

async function E7({ s, srv }) {
  s.note('A = Pixel 7 세로, B = iPad Pro 11 세로. 소리·진동·알림 호출을 addInitScript로 감시');
  const ctxA = await s.context('pixel7');
  const ctxB = await s.context('ipad');
  await ctxA.addInitScript(soundSpy);
  await ctxB.addInitScript(soundSpy);
  const A = await s.page(ctxA, 'A');
  const B = await s.page(ctxB, 'B');
  const { roomId } = await setupRoom(s, srv, A, B, {});
  const v0 = (await srv.room(roomId)).version;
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
  s.ok(hidden, 'B 숨기기 → B 화면에서 사라짐');
  await sleep(500);
  s.ok(await A.locator('.signal.mine').isVisible(), 'A 화면에는 여전히 내 요청 표시(상대의 숨김은 드러나지 않음)');
  st = await srv.room(roomId);
  s.ok(st.signals.length === 1 && st.signals[0].seat === 'A' && st.signals[0].hidden === 1, '서버: A 손 내밀기 hidden=1');
  // A 거두기
  await press(A, A.locator('.signal.mine').getByRole('button', { name: '거두기' }));
  const gone = await pollUntil(async () => (await A.locator('.signal.mine').count()) === 0, 3000);
  s.ok(gone && (await B.locator('.signal.theirs').count()) === 0, 'A 거두기 → 양쪽 표시 없음');
  st = await srv.room(roomId);
  s.ok(st.signals.length === 0 && sameJson(normMoved(st.moved), { 고맙다: { A: 2, B: 0 } }) && st.version === v0 + 1, `서버: 손 내밀기 없음, 잔액은 [고맙다]만 변화, 방 버전 +1(보내기 한 번)뿐`);
  await expectPockets(s, A, B, { 미안: [1, 1] }, '모두 끝난 뒤 [미안]');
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
  await A3.goto(`${srv.base}/#/room/${r2.roomId}`);
  await A3.locator('.chat-layout').waitFor();
  const banner = A3.locator('.dict-banner');
  const shown = await pollUntil(() => banner.isVisible(), 3000);
  const btext = shown ? await banner.innerText() : '';
  s.ok(
    shown && btext.includes('화면의 사전이 서버와 달라요. 새로 고침해 주세요') && (await banner.getAttribute('aria-live')) === 'polite' && (await banner.getAttribute('role')) === 'status',
    `routeWebSocket으로 dictHash를 바꾼 뷰 주입 → 안내 띠(aria-live polite): "${btext.replace(/\s+/g, ' ')}"`,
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
  ['E7', '손 내밀기: 표시·숨기기·거두기, 강제 양도 없음', E7, 50_000],
  ['E8', '골든 대화(카드 3종 × 16 수락 턴) + 새 판 2회차', E8, 180_000],
  ['E9', '레이아웃: 6개 뷰포트 × 홈·로비·대화·종료', E9, 150_000],
  ['E10', '60초 혼자 연습', E10, 50_000],
  ['E11', '사전 버전 고정(wm-dict-1 방 vs 현재 방) · 사전 내용 지문 안내', E11, 60_000],
  ['E12', '[낱말로 만들기] 빌더(검색·형태·무료 팔레트·동형어 자동 뜻) · 받은 낱말 칩', E12, 70_000],
  ['E13', '움직임 줄이기(토글·저장·기기 설정) · 낱말 카드 저장 · 대화상자·서랍 접근성', E13, 80_000],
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
        s.error = '전체 시간 예산(9.5분)이 모자라 실행하지 않음';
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
