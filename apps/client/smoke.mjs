#!/usr/bin/env node
/**
 * 클라이언트 연기 시험(smoke): 실제 서버 + 실제 화면 + 두 기기.
 *
 *   node apps/client/smoke.mjs            # npm run build 후 실행
 *   node apps/client/smoke.mjs --no-build # 이미 빌드했으면
 *
 * 1) npm run build
 * 2) 서버: PORT=8812(SMOKE_PORT로 바꿈) WM_DB=:memory: npx tsx apps/server/src/main.ts (child_process)
 * 3) 전역 playwright(chromium)로 두 컨텍스트: A = devices['Pixel 7'](휴대폰 세로), B = 데스크톱 1280x800
 *    방 만들기 → 코드 입장 → 둘 다 시작 → A "저녁 먹었어?"(● 1개 사용 칩 2개) → 보내기
 *    → B 화면에 메시지·영수증, 주머니 저녁 2 → B "응, 방금 먹었어" → A "사랑해, 진짜 사랑해"(✕ 부족 칩, 버튼 비활성)
 *    → 지금 끝내기 → 양쪽 집계 영수증.
 *    + 같은 방 두 번째 탭 복귀, IME 조합 중 Enter 오발송 없음, 60초 연습 첫 왕복, 가로 스크롤 없음,
 *      응답 유실 → 재접속 → 같은 commandId 재전송(routeWebSocket), 남은 1분 안내(브라우저 시계 앞당김).
 *    + 운영 제한값(main.ts 기본 DEFAULT_LIMITS: 프레임 홍수 끊기·ping 버킷·maxPayload) 아래에서 정상 사용 몰림
 *      (화면 복귀·온라인 사건 연타, 숨긴 동안 받은 메시지 확인 몰림)에도 RATE_LIMITED·제한 끊김(1008·1009·1013)이 없는지,
 *      CSP connect-src가 요청 Host(127.0.0.1:포트)로 만든 'self' ws://… wss://… 인지.
 *    + 좌석 복구(7단계, 좌석 복구 계약 v2): 운영 제한값 아래에서 방 만들기 응답 유실 → 같은 요청 키로 다시 보내 같은 방(recovered),
 *      새 판 응답 유실 + 탭 닫기 → 같은 기기에서 옛 방을 다시 열면 recover → '새 판을 열었어요' → 내 A 좌석, 상대는 B 좌석.
 *    + 같은 브라우저 두 탭이 같은 초대 코드로 동시에 입장(같은 순간 해시 이동·같은 링크 동시 열기) → 두 탭 모두 같은 B 좌석(R7), RATE_LIMITED·제한 끊김 없음.
 * 스크린샷: apps/client/.smoke-out/ (보고용, 커밋 대상 아님)
 */
import { execSync, spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const PW_PATH = process.env.PLAYWRIGHT_PATH || '/opt/node22/lib/node_modules/playwright';
const { chromium, devices } = require(PW_PATH);

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const OUT = resolve(HERE, '.smoke-out');
// 다른 개발 서버(8787)·팀 작업 포트와 겹치지 않게 8811~8819 범위의 8812를 기본으로 쓴다
const PORT = Number(process.env.SMOKE_PORT || 8812);
const BASE = `http://127.0.0.1:${PORT}`;
const noBuild = process.argv.includes('--no-build');

let passed = 0;
const failures = [];
function ok(cond, label) {
  if (cond) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failures.push(label);
    console.log(`  ✗ ${label}`);
  }
}
async function step(label, fn) {
  console.log(`- ${label}`);
  await fn();
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitHealthy(timeoutMs = 30_000) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    try {
      const r = await fetch(`${BASE}/healthz`);
      if (r.ok) return true;
    } catch {
      // 아직
    }
    await sleep(200);
  }
  return false;
}

async function noHorizontalScroll(page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
}

async function main() {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });

  if (!noBuild) {
    console.log('- npm run build');
    execSync('npm run build', { cwd: ROOT, stdio: 'inherit' });
  }

  // 이미 누가 그 포트를 쓰고 있으면 엉뚱한 서버를 시험하게 되므로 멈춘다
  if (await fetch(`${BASE}/healthz`).then(() => true, () => false)) {
    console.error(`포트 ${PORT}에 이미 서버가 떠 있어요. 끄거나 SMOKE_PORT 로 다른 포트를 정해 주세요.`);
    process.exit(1);
  }
  console.log(`- 서버 시작 (PORT=${PORT}, WM_DB=:memory:)`);
  // detached: npx → tsx → node 로 이어지는 프로세스 묶음 전체를 끝에 함께 끈다
  const server = spawn('npx', ['tsx', 'apps/server/src/main.ts'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', WM_DB: ':memory:' },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });
  let serverLog = '';
  server.stdout.on('data', (d) => (serverLog += d));
  server.stderr.on('data', (d) => (serverLog += d));
  let stopped = false;
  const stopServer = () => {
    if (stopped) return;
    stopped = true;
    try {
      process.kill(-server.pid, 'SIGTERM');
    } catch {
      try {
        server.kill('SIGTERM');
      } catch {
        // 무시
      }
    }
  };
  process.on('exit', stopServer);
  process.on('SIGINT', () => {
    stopServer();
    process.exit(130);
  });

  if (!(await waitHealthy())) {
    console.error('서버가 뜨지 않았어요.\n' + serverLog);
    stopServer();
    process.exit(1);
  }

  // CSP(ARCHITECTURE 9.3 N5): connect-src 는 요청 Host 로 만든 'self' ws://<Host> wss://<Host>
  await step('보안 헤더: CSP connect-src(요청 Host)', async () => {
    const r = await fetch(`${BASE}/`);
    const csp = r.headers.get('content-security-policy') ?? '';
    const host = `127.0.0.1:${PORT}`;
    ok(csp.includes(`connect-src 'self' ws://${host} wss://${host};`) && csp.includes("script-src 'self'") && csp.includes("frame-ancestors 'none'"), `CSP connect-src 'self' ws://${host} wss://${host}`);
  });

  const browser = await chromium.launch();
  const consoleErrors = [];
  /** WebSocket 감시(페이지 스크립트보다 먼저): 닫힘 코드·서버 오류 코드·보낸 프레임 종류 수 */
  const wsTap = () => {
    const W = window.WebSocket;
    window.__ws = { closes: [], errors: [], sent: { ping: 0, cmd: 0, other: 0 } };
    class Tap extends W {
      constructor(...a) {
        super(...a);
        this.addEventListener('close', (e) => window.__ws.closes.push(e.code));
        this.addEventListener('message', (e) => {
          try {
            const j = JSON.parse(e.data);
            if (j && j.t === 'error') window.__ws.errors.push(j.code);
          } catch {
            // 무시
          }
        });
      }
      send(d) {
        try {
          const j = JSON.parse(d);
          const k = j.t === 'ping' ? 'ping' : j.t === 'cmd' ? 'cmd' : 'other';
          window.__ws.sent[k] += 1;
        } catch {
          // 무시
        }
        return super.send(d);
      }
    }
    window.WebSocket = Tap;
  };
  const wsStat = (page) => page.evaluate(() => window.__ws ?? { closes: [], errors: [], sent: { ping: 0, cmd: 0, other: 0 } });
  const watch = (page, name) => {
    page.on('pageerror', (e) => consoleErrors.push(`${name} pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(`${name} console: ${m.text()}`);
    });
  };

  try {
    const ctxA = await browser.newContext({ ...devices['Pixel 7'], locale: 'ko-KR' });
    const ctxB = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'ko-KR' });
    await ctxA.addInitScript(wsTap);
    await ctxB.addInitScript(wsTap);
    const A = await ctxA.newPage();
    const B = await ctxB.newPage();
    watch(A, 'A');
    watch(B, 'B');

    let code = '';
    await step('A(휴대폰): 홈 → 방 만들기', async () => {
      await A.goto(`${BASE}/#/`);
      await A.getByRole('heading', { name: '말의 질량 보존 메신저' }).waitFor();
      ok(await A.getByText('모든 이동 낱말은 각자 1개씩.').isVisible(), '홈 규칙 한 줄');
      ok(await A.getByText('계정·가입 없음, 현금·점수 없음.').isVisible(), '계정·현금·점수 없음 안내');
      await A.screenshot({ path: `${OUT}/01-home-pixel7.png`, fullPage: true });
      ok(await noHorizontalScroll(A), '홈 가로 스크롤 없음(휴대폰)');
      await A.getByRole('button', { name: '방 만들기' }).click();
      await A.locator('.big-code').waitFor();
      code = (await A.locator('.big-code').innerText()).trim();
      ok(/^[A-Z2-9]{6}$/.test(code), `초대 코드 6자: ${code}`);
      ok(await A.getByText('상대를 기다리는 중').isVisible(), '상대 미입장: "상대를 기다리는 중"');
      ok(await A.locator('.start-btn').isDisabled(), '상대 미입장이면 시작 버튼 비활성');
      ok((await A.locator('.start-card').count()) === 3, '시작 카드 3종');
      ok((await A.locator('.policy-table tbody tr').count()) >= 10, '무료 정책 표');
    });

    await step('B(데스크톱): 코드로 입장', async () => {
      await B.goto(`${BASE}/#/`);
      await B.locator('#join-code').fill(code.toLowerCase());
      await B.getByRole('button', { name: '초대 코드로 들어가기' }).click();
      await B.locator('.big-code').waitFor();
      ok((await B.locator('.big-code').innerText()).trim() === code, 'B 로비에 같은 코드');
      await A.locator('.seat-row').nth(1).getByText('● 들어옴').waitFor();
      ok(true, 'A 화면에 하람 들어옴 표시');
      await B.screenshot({ path: `${OUT}/02-lobby-desktop.png`, fullPage: true });
      await A.screenshot({ path: `${OUT}/02-lobby-pixel7.png`, fullPage: true });
      ok(await noHorizontalScroll(A), '로비 가로 스크롤 없음(휴대폰)');
    });

    await step('둘 다 시작', async () => {
      await A.locator('.start-btn:not([disabled])').waitFor();
      await A.locator('.start-btn').click();
      await B.locator('.seat-row').first().getByText('✓ 준비').waitFor();
      await B.locator('.start-btn').click();
      await A.locator('.chat-layout').waitFor();
      await B.locator('.chat-layout').waitFor();
      const t = await A.locator('.timer-num').innerText();
      ok(/^(19|20):\d\d$/.test(t), `남은 시간 표시(서버 기준) ${t}`);
      ok((await A.locator('.presence').innerText()).includes('접속 중'), '상대 접속 상태');
    });

    await step('같은 방 두 번째 탭(같은 좌석으로 복귀)', async () => {
      const A2 = await ctxA.newPage();
      watch(A2, 'A2');
      await A2.goto(A.url());
      await A2.locator('.chat-layout').waitFor();
      ok((await A2.locator('.presence').innerText()).startsWith('하람'), '두 번째 탭도 서진 좌석(상대=하람)');
      await A2.close();
      await sleep(300);
    });

    await step('A: "저녁 먹었어?" 입력 → 칩 확인 → 보내기', async () => {
      const input = A.locator('#chat-input');
      await input.fill('저녁 먹었어?');
      const useChips = A.locator('.morph-row .st-use');
      await useChips.first().waitFor();
      ok((await useChips.count()) === 2, '형태 칩 "● … 1개 사용" 2개');
      ok((await useChips.allInnerTexts()).every((t) => t.includes('1개 사용') && t.startsWith('●')), '칩 글자: 기호 + 표면형 + 1개 사용');
      ok((await A.locator('.morph-row .st-free').count()) === 1, '"?" 무료 칩 1개');
      const preview = await A.locator('#chat-preview').innerText();
      ok(preview.includes('보내면 하람에게: 저녁 1개 · 먹다 1개') && preview.includes('내게 남는 것: 저녁 0 · 먹다 0'), `이동 미리보기: ${preview}`);
      const btn = A.locator('.send-btn');
      ok((await btn.innerText()).includes('보내기 (2개 이동)'), '버튼 "보내기 (2개 이동)"');
      await A.screenshot({ path: `${OUT}/03-compose-pixel7.png` });
      ok(await noHorizontalScroll(A), '대화 화면 가로 스크롤 없음(휴대폰)');
      await btn.click();
      await A.locator('.msg.mine .msg-text', { hasText: '저녁 먹었어?' }).waitFor();
      ok((await input.inputValue()) === '', '수락 뒤 초안 비움');
      ok((await A.locator('.pchip[data-pocket="mine"][data-lex="저녁"] .num').innerText()) === '0', 'A 주머니 저녁 0');
    });

    await step('B: 메시지·영수증·주머니 저녁 2, 자동 확인', async () => {
      const msg = B.locator('.msg.theirs', { hasText: '저녁 먹었어?' });
      await msg.waitFor();
      const receipt = await msg.locator('.msg-receipt').innerText();
      ok(receipt === '→ 저녁 1 · 먹다 1', `영수증 줄: ${receipt}`);
      const n = await B.locator('.pchip[data-pocket="mine"][data-lex="저녁"] .num').innerText();
      ok(n === '2', `B 주머니 저녁 ${n}`);
      ok((await B.locator('.recv-chip', { hasText: '저녁' }).count()) === 1, '받은 낱말 칩 "저녁"');
      await A.locator('.msg.mine .msg-ack:not([hidden])').waitFor({ timeout: 5000 });
      ok(true, 'A 화면 "✓ 상대 확인"(B 화면에 보이자 자동 ack)');
      await B.screenshot({ path: `${OUT}/04-received-desktop.png` });
      ok(await noHorizontalScroll(B), '대화 화면 가로 스크롤 없음(데스크톱)');
    });

    await step('B: 받은 낱말 칩 → 초안에 기본형(잔액 불변), IME 조합 중 Enter 발송 없음', async () => {
      await B.locator('.recv-chip', { hasText: '저녁' }).click();
      ok((await B.locator('#chat-input').inputValue()).trim() === '저녁', '받은 낱말 칩 → 초안 "저녁"');
      ok((await B.locator('.pchip[data-pocket="mine"][data-lex="저녁"] .num').innerText()) === '2', '칩을 눌러도 잔액 그대로');
      await B.locator('#chat-input').fill('응, 방금 먹었어');
      const before = await B.locator('.msg').count();
      await B.locator('#chat-input').evaluate((el) => {
        el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
      });
      ok(await B.locator('.ime-flag').isVisible(), '조합 중 "입력 중 · 참고용"');
      await B.locator('#chat-input').evaluate((el) => {
        el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229, isComposing: true, bubbles: true, cancelable: true }));
        el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '어' }));
        el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      });
      await sleep(400);
      ok((await B.locator('.msg').count()) === before, '조합 중·조합 확정 직후 Enter 로는 보내지 않음');
      ok(await B.locator('.ime-flag').isHidden(), '조합이 끝나면 표시 사라짐');
    });

    await step('B: "응, 방금 먹었어" Enter 로 보내기 → A 수신', async () => {
      await sleep(200);
      await B.locator('#chat-input').press('Enter');
      await B.locator('.msg.mine .msg-text', { hasText: '응, 방금 먹었어' }).waitFor();
      const msg = A.locator('.msg.theirs', { hasText: '응, 방금 먹었어' });
      await msg.waitFor();
      ok((await msg.locator('.msg-receipt').innerText()) === '→ 먹다 1', 'A 화면 영수증 "→ 먹다 1"');
      ok((await A.locator('.pchip[data-pocket="mine"][data-lex="먹다"] .num').innerText()) === '1', 'A 주머니 먹다 1');
    });

    await step('A: "사랑해, 진짜 사랑해" → ✕ 부족 칩, 버튼 비활성', async () => {
      await A.locator('#chat-input').fill('사랑해, 진짜 사랑해');
      const short = A.locator('.morph-row .st-short');
      await short.first().waitFor();
      ok((await short.count()) === 1 && (await short.first().innerText()).includes('부족'), `"✕ … 부족" 칩: ${await short.first().innerText()}`);
      ok(await A.locator('.send-btn').isDisabled(), '보내기 버튼 비활성');
      ok((await A.locator('#chat-preview').innerText()).includes('모자라요'), '미리보기에 부족 이유');
      await A.screenshot({ path: `${OUT}/05-short-pixel7.png` });
    });

    await step('운영 제한값 아래 정상 사용 몰림: 화면 복귀·온라인 사건 연타, 숨긴 동안 받은 메시지 확인 몰림', async () => {
      await A.locator('#chat-input').fill('');
      const p0 = (await wsStat(A)).sent.ping;
      await A.evaluate(() => {
        for (let i = 0; i < 30; i++) {
          document.dispatchEvent(new Event('visibilitychange'));
          window.dispatchEvent(new Event('online'));
        }
      });
      await sleep(600);
      const p1 = (await wsStat(A)).sent.ping;
      ok(p1 - p0 <= 1, `화면 복귀·온라인 사건 60번 연타 → ping ${p1 - p0}번(응답을 기다리는 동안·2초 안에는 다시 보내지 않음, 서버 ping 버킷 10개)`);
      // A 를 숨긴 채(visibilityState=hidden) B 가 무료어 메시지 12개를 보내고, 다시 보이면 확인(ack)이 한꺼번에 나간다
      await A.evaluate(() => Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }));
      const words = ['응', '진짜', '정말', '지금', '오늘', '방금', '근데', '그래서', '하지만', '그래도', '그럼', '또'];
      const nB = await B.locator('.msg.mine').count();
      for (const [i, w] of words.entries()) {
        await B.locator('#chat-input').fill(w);
        await B.locator('#chat-input').press('Enter');
        await B.locator('.msg.mine').nth(nB + i).waitFor();
      }
      await A.locator('.msg.theirs').nth(1 + words.length - 1).waitFor();
      const c0 = (await wsStat(A)).sent.cmd;
      const acked0 = await B.locator('.msg.mine .msg-ack:not([hidden])').count();
      await A.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await sleep(2500);
      const acked = (await B.locator('.msg.mine .msg-ack:not([hidden])').count()) - acked0;
      const stA = await wsStat(A);
      const stB = await wsStat(B);
      ok(stA.sent.cmd - c0 >= 2 && acked >= 2, `다시 보이자 확인 ${stA.sent.cmd - c0}개를 한꺼번에 보냄 → B 화면 "✓ 상대 확인" ${acked}개`);
      const limited = [...stA.errors, ...stB.errors].filter((c) => c === 'RATE_LIMITED');
      ok(limited.length === 0 && (await A.locator('.conn-banner').isHidden()) && (await B.locator('.conn-banner').isHidden()), `운영 제한값에서 RATE_LIMITED ${limited.length}번, 두 화면 모두 연결 유지`);
    });

    await step('A: 지금 끝내기(확인 1회) → 양쪽 집계 영수증', async () => {
      await A.getByRole('button', { name: '지금 끝내기' }).first().click();
      const dlg = A.locator('dialog[open]');
      await dlg.waitFor();
      await dlg.getByRole('button', { name: '지금 끝내기' }).click();
      for (const [p, name] of [
        [A, 'A'],
        [B, 'B'],
      ]) {
        await p.locator('.receipt-table').waitFor();
        ok((await p.getByRole('heading', { name: '대화가 끝났어요(직접 종료)' }).count()) === 1, `${name}: "대화가 끝났어요(직접 종료)"`);
        const rows = await p.locator('.receipt-table tbody tr').allInnerTexts();
        ok(rows.some((r) => r.startsWith('저녁')) && rows.some((r) => r.startsWith('먹다')), `${name}: 집계 줄 저녁·먹다`);
        ok((await p.getByText('이 기록은').innerText()).includes('삭제됩니다'), `${name}: 삭제 시각 안내`);
        ok((await p.locator('.msg-text').count()) === 0, `${name}: 원문 없음`);
      }
      const row = (await B.locator('.receipt-table tbody tr[data-lex="먹다"]').innerText()).split('\t').map((s) => s.trim());
      ok(row[1] === '1' && row[2] === '1' && row[3] === '1', `먹다: 서진→하람 1 · 하람→서진 1 · 반대 방향 1 (${row.join('|')})`);
      await A.screenshot({ path: `${OUT}/06-ended-pixel7.png`, fullPage: true });
      await B.screenshot({ path: `${OUT}/06-ended-desktop.png`, fullPage: true });
      ok(await noHorizontalScroll(A), '종료 화면 가로 스크롤 없음(휴대폰)');
    });

    await step('새 판: A 가 열고 B 에게 코드 안내', async () => {
      await A.getByRole('button', { name: '새 판 열기' }).click();
      await A.locator('.big-code').waitFor();
      const newCode = (await A.locator('.big-code').innerText()).trim();
      ok(newCode !== code, `새 판 코드 ${newCode}`);
      await B.getByText(`상대가 새 판을 열었어요: 코드 ${newCode}`).waitFor();
      ok(true, 'B: "상대가 새 판을 열었어요: 코드 …"');
    });

    await step('60초 혼자 연습: 첫 왕복', async () => {
      const P = await ctxA.newPage();
      watch(P, 'P');
      await P.goto(`${BASE}/#/practice`);
      await P.locator('#practice-input').waitFor();
      ok(await P.getByText('연습용 미리 쓴 답장 · 사람 아님').first().isVisible(), '"연습용 미리 쓴 답장 · 사람 아님" 배지');
      const draft = await P.locator('#practice-input').inputValue();
      ok(draft.length > 0, `제안 입력이 초안에: ${draft}`);
      await P.locator('.send-btn:not([disabled])').click();
      await P.locator('.msg.mine').first().waitFor();
      await P.locator('.msg.theirs').first().waitFor({ timeout: 4000 });
      ok((await P.locator('.msg.theirs').count()) === 1, '1초 뒤 미리 쓴 답장 도착');
      await P.screenshot({ path: `${OUT}/07-practice-pixel7.png` });
      ok(await noHorizontalScroll(P), '연습 화면 가로 스크롤 없음');
      await P.close();
    });

    await step('응답 유실 → 재접속·복귀 → 같은 commandId 로 재전송(중복 처리 없음)', async () => {
      const ctxC = await browser.newContext({ viewport: { width: 1000, height: 800 }, locale: 'ko-KR' });
      const ctxD = await browser.newContext({ viewport: { width: 1000, height: 800 }, locale: 'ko-KR' });
      const C = await ctxC.newPage();
      const D = await ctxD.newPage();
      watch(C, 'C');
      watch(D, 'D');
      const sendIds = [];
      const sendResults = [];
      let dropped = false;
      let sockets = 0;
      // C 의 WebSocket 을 가로채 첫 send 응답을 버리고 연결을 끊는다
      await C.routeWebSocket(/\/ws$/, (ws) => {
        sockets += 1;
        const srv = ws.connectToServer();
        ws.onMessage((m) => {
          try {
            const j = JSON.parse(String(m));
            if (j.t === 'cmd' && j.env.type === 'send') sendIds.push(j.env.commandId);
          } catch {
            // 무시
          }
          srv.send(m);
        });
        srv.onMessage((m) => {
          const j = JSON.parse(String(m));
          if (j.t === 'cmdResult' && j.response.outcome.type === 'send') {
            sendResults.push({ duplicate: j.response.duplicate, status: j.response.outcome.status });
            if (!dropped) {
              dropped = true;
              ws.close({ code: 4000, reason: 'smoke drop' });
              srv.close();
              return;
            }
          }
          ws.send(m);
        });
      });
      await C.goto(`${BASE}/#/`);
      await C.getByRole('button', { name: '방 만들기' }).click();
      await C.locator('.big-code').waitFor();
      const c2 = (await C.locator('.big-code').innerText()).trim();
      await D.goto(`${BASE}/#/join/${c2}`);
      await D.locator('.big-code').waitFor();
      await C.locator('.start-btn:not([disabled])').click();
      await D.locator('.start-btn').click();
      await C.locator('.chat-layout').waitFor();
      await D.locator('.chat-layout').waitFor();
      await C.locator('#chat-input').fill('저녁 먹었어?');
      await C.locator('.send-btn').click();
      await C.locator('.msg.mine').waitFor({ timeout: 15000 });
      await D.locator('.msg.theirs').waitFor();
      await sleep(300);
      ok(sockets >= 2, `끊긴 뒤 다시 연결(소켓 ${sockets}개)`);
      ok(sendIds.length === 2 && sendIds[0] === sendIds[1], `같은 commandId 로 재전송: ${sendIds.join(', ')}`);
      ok(sendResults.length === 2 && sendResults[1].duplicate === true && sendResults[1].status === 'accepted', '두 번째 응답은 저장된 결과(duplicate)');
      ok((await C.locator('.msg').count()) === 1 && (await D.locator('.msg').count()) === 1, '메시지는 한 번만');
      ok((await C.locator('#chat-input').inputValue()) === '', '재전송 수락 뒤 초안 비움');

      // 남은 1분 안내: 브라우저 시계만 앞당겨 본다(서버 기준 남은 시간 = endsAt - (지금 + 보정값))
      const ctxE = await browser.newContext({ viewport: { width: 1000, height: 800 }, locale: 'ko-KR' });
      const E = await ctxE.newPage();
      watch(E, 'E');
      await E.clock.install();
      const seat = await D.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('wm:seat:')).map((k) => [k, localStorage.getItem(k)]));
      await E.goto(`${BASE}/#/`);
      await E.evaluate((pairs) => {
        for (const [k, v] of pairs) localStorage.setItem(k, v);
      }, seat);
      await E.goto(`${BASE}/#/room/${seat[0][0].slice('wm:seat:'.length)}`);
      await E.locator('.chat-layout').waitFor();
      await E.clock.fastForward('19:05');
      await E.locator('.lastcall:not([hidden])').waitFor({ timeout: 3000 });
      ok((await E.locator('.lastcall').innerText()).includes('1분 남았어요. 마지막 답장을 보내도 되고, 바로 끝내도 됩니다.'), '남은 1분 비강제 안내');
      ok(await E.locator('.send-btn').isVisible(), '안내 중에도 작성기는 그대로(강제 없음)');
      await ctxC.close();
      await ctxD.close();
      await ctxE.close();
    });

    await step('좌석 복구(7단계, 운영 제한값): 방 만들기 응답 유실 → 같은 요청 키로 다시 보내 같은 방 · 새 판 응답 유실 + 탭 닫기 → 다시 열면 내 A 좌석', async () => {
      const ctxS = await browser.newContext({ ...devices['Pixel 7'], locale: 'ko-KR' });
      const ctxT = await browser.newContext({ viewport: { width: 1000, height: 800 }, locale: 'ko-KR' });
      await ctxS.addInitScript(wsTap);
      await ctxT.addInitScript(wsTap);
      // S 기기의 모든 탭 WebSocket 가로채기: create·recover 프레임을 적고(요청 키는 같은지만 비교, 출력하지 않음),
      // mode 'drop-first'면 첫 create 응답(joined)을 버리고 연결을 끊는다(서버는 이미 방을 만듦 = 응답만 유실),
      // mode 'hold'면 새 판 create 응답을 화면에 주지 않는다(그 사이 탭을 닫는다)
      const tap = { creates: [], joined: [], recovers: [], mode: 'drop-first', dropped: false, held: false };
      await ctxS.routeWebSocket(/\/ws$/, (ws) => {
        const srv = ws.connectToServer();
        ws.onMessage((m) => {
          try {
            const j = JSON.parse(String(m));
            if (j.t === 'create') tap.creates.push({ reqId: j.reqId, key: j.requestKey, rematch: !!j.options?.rematchOf });
            if (j.t === 'recover') tap.recovers.push({ key: j.requestKey, abandon: j.abandon === true });
          } catch {
            // 무시
          }
          srv.send(m);
        });
        srv.onMessage((m) => {
          let j = null;
          try {
            j = JSON.parse(String(m));
          } catch {
            // 무시
          }
          if (j && j.t === 'joined' && tap.creates.some((c) => c.reqId === j.reqId)) {
            tap.joined.push({ reqId: j.reqId, roomId: j.result.roomId, recovered: j.result.recovered === true });
            if (tap.mode === 'drop-first' && !tap.dropped) {
              tap.dropped = true;
              ws.close({ code: 4000, reason: 'smoke drop' });
              srv.close();
              return;
            }
            if (tap.mode === 'hold' && !tap.held) {
              tap.held = true;
              return;
            }
          }
          ws.send(m);
        });
      });
      const S = await ctxS.newPage();
      const T = await ctxT.newPage();
      watch(S, 'S');
      watch(T, 'T');
      await S.goto(`${BASE}/#/`);
      await S.getByRole('button', { name: '방 만들기' }).click();
      await S.locator('.big-code').waitFor({ timeout: 15000 });
      const codeS = (await S.locator('.big-code').innerText()).trim();
      const c1 = tap.creates;
      ok(
        tap.dropped && c1.length === 2 && c1[0].reqId === c1[1].reqId && /^[A-Za-z0-9_-]{43}$/.test(c1[0].key ?? '') && c1[0].key === c1[1].key,
        `방 만들기 응답 유실 → 다시 연결되면 같은 reqId·같은 요청 키로 create 다시(${c1.length}번)`,
      );
      ok(tap.joined.length === 2 && tap.joined[1].recovered && tap.joined[0].roomId === tap.joined[1].roomId && S.url().endsWith(`#/room/${tap.joined[0].roomId}`), `두 번째 응답 recovered(같은 방, 로비 코드 ${codeS})`);
      const oldRoom = tap.joined[0].roomId;
      await T.goto(`${BASE}/#/join/${codeS}`);
      await T.locator('.big-code').waitFor();
      await S.locator('.start-btn:not([disabled])').click();
      await T.locator('.seat-row').first().getByText('✓ 준비').waitFor();
      await T.locator('.start-btn').click();
      await S.locator('.chat-layout').waitFor();
      await T.locator('.chat-layout').waitFor();
      await T.getByRole('button', { name: '지금 끝내기' }).first().click();
      await T.locator('dialog[open]').getByRole('button', { name: '지금 끝내기' }).click();
      await S.locator('.receipt-table').waitFor();
      await T.locator('.receipt-table').waitFor();
      // 새 판: 서버는 만들고(커밋), 응답은 화면에 주지 않은 채 탭을 닫는다
      tap.mode = 'hold';
      await S.getByRole('button', { name: '새 판 열기' }).click();
      const until = Date.now() + 8000;
      while (!tap.held && Date.now() < until) await sleep(50);
      ok(tap.held, '새 판 create 커밋, 응답을 받기 전에 탭 닫기');
      const rematchKey = tap.creates.find((c) => c.rematch)?.key;
      await S.close();
      await T.getByText('상대가 새 판을 열었어요: 코드').waitFor({ timeout: 8000 });
      const newCode = /코드 ([A-Z0-9]{6})/.exec(await T.locator('.rematch').innerText())?.[1] ?? '';
      const S2 = await ctxS.newPage();
      watch(S2, 'S2');
      await S2.goto(`${BASE}/#/room/${oldRoom}`);
      await S2.locator('.receipt-table').waitFor();
      await S2.getByText(`새 판을 열었어요: 코드 ${newCode}`).waitFor({ timeout: 12000 });
      ok(
        tap.recovers.length >= 1 && tap.recovers.every((r) => r.key === rematchKey),
        `같은 기기에서 옛 방을 다시 열면 recover(같은 요청 키, ${tap.recovers.length}번) → "새 판을 열었어요: 코드 ${newCode}"`,
      );
      await S2.locator('.rematch').getByRole('button', { name: '들어가기' }).click();
      await S2.locator('.big-code').waitFor({ timeout: 8000 });
      const s2Seat = await S2.evaluate(() => {
        const id = /#\/room\/(.+)$/.exec(location.hash)?.[1] ?? '';
        return JSON.parse(localStorage.getItem(`wm:seat:${id}`) || '{}').seatId ?? null;
      });
      ok((await S2.locator('.big-code').innerText()).trim() === newCode && s2Seat === 'A', `[들어가기] → 내가 연 새 판의 A 좌석(코드 ${newCode})`);
      await T.locator('.rematch').getByRole('button', { name: '들어가기' }).click();
      await T.locator('.big-code').waitFor({ timeout: 8000 });
      const tSeat = await T.evaluate(() => {
        const id = /#\/room\/(.+)$/.exec(location.hash)?.[1] ?? '';
        return JSON.parse(localStorage.getItem(`wm:seat:${id}`) || '{}').seatId ?? null;
      });
      const stT = await wsStat(T);
      const stS2 = await wsStat(S2);
      ok(
        tSeat === 'B' && !stT.errors.includes('ROOM_FULL') && ![...stT.errors, ...stS2.errors].includes('RATE_LIMITED'),
        `실제 상대 T는 같은 새 판의 B 좌석(ROOM_FULL 없음), 운영 제한값에서 RATE_LIMITED ${[...stT.errors, ...stS2.errors].filter((c) => c === 'RATE_LIMITED').length}번`,
      );
      const limitCloses2 = [...stT.closes, ...stS2.closes].filter((c) => c === 1008 || c === 1009 || c === 1013);
      ok(limitCloses2.length === 0, `좌석 복구 흐름 동안 제한 끊김(1008·1009·1013) ${limitCloses2.length}번`);
      await ctxS.close();
      await ctxT.close();
    });

    await step('같은 브라우저 두 탭이 같은 초대 코드로 동시에 입장(R7, 운영 제한값): 두 탭 모두 같은 B 좌석', async () => {
      // 탭 사이 저장소 전파가 늦어 두 탭의 입장 키가 둘이 되면 진 탭은 ROOM_FULL을 받는다. 그 탭은 실패 화면 전에 이 기기의
      // 다른 탭 좌석·기록을 확인해 같은 B 좌석으로 가야 한다(7단계 2차 R7-JOIN-TWO-TABS). 같은 순간 해시 이동 1번, 같은 링크 동시 열기 1번
      const ctxH = await browser.newContext({ viewport: { width: 1000, height: 800 }, locale: 'ko-KR' });
      const ctxU = await browser.newContext({ ...devices['Pixel 7'], locale: 'ko-KR' });
      await ctxH.addInitScript(wsTap);
      await ctxU.addInitScript(wsTap);
      const Hh = await ctxH.newPage();
      watch(Hh, 'H');
      const settle = async (P) => {
        const until = Date.now() + 12_000;
        while (Date.now() < until) {
          if ((await P.locator('.big-code').count()) > 0) return 'lobby';
          const h1 = await P.locator('h1').first().innerText().catch(() => '');
          if (/못했어요/.test(h1)) return `fail:${h1}`;
          await sleep(100);
        }
        return 'timeout';
      };
      const seatOf = (P, id) => P.evaluate((rid) => JSON.parse(localStorage.getItem(`wm:seat:${rid}`) || '{}').seatId ?? null, id);
      const rows = [];
      for (let t = 0; t < 2; t++) {
        await Hh.goto(`${BASE}/#/`);
        await Hh.getByRole('button', { name: '방 만들기' }).click();
        await Hh.locator('.big-code').waitFor({ timeout: 15000 });
        const code = (await Hh.locator('.big-code').innerText()).trim();
        const roomId = /#\/room\/(.+)$/.exec(Hh.url())?.[1] ?? '';
        const U1 = await ctxU.newPage();
        const U2 = await ctxU.newPage();
        watch(U1, `U1-${t}`);
        watch(U2, `U2-${t}`);
        if (t === 0) {
          await U1.goto(`${BASE}/#/`);
          await U2.goto(`${BASE}/#/`);
          await U1.getByRole('button', { name: '방 만들기' }).waitFor();
          await U2.getByRole('button', { name: '방 만들기' }).waitFor();
          const at = Date.now() + 400;
          await Promise.all([U1, U2].map((P) => P.evaluate(([w, c]) => setTimeout(() => (location.hash = `#/join/${c}`), Math.max(0, w - Date.now())), [at, code])));
        } else {
          await Promise.all([U1.goto(`${BASE}/#/join/${code}`), U2.goto(`${BASE}/#/join/${code}`)]);
        }
        const o = [await settle(U1), await settle(U2)];
        const seats = [await seatOf(U1, roomId), await seatOf(U2, roomId)];
        const st = [await wsStat(U1), await wsStat(U2)];
        const errs = st.flatMap((x) => x.errors);
        rows.push({
          ok: o.every((x) => x === 'lobby') && [U1, U2].every((P) => P.url().endsWith(`#/room/${roomId}`)) && seats.every((x) => x === 'B'),
          o,
          roomFull: errs.filter((c) => c === 'ROOM_FULL').length,
          limited: errs.filter((c) => c === 'RATE_LIMITED').length,
          limitCloses: st.flatMap((x) => x.closes).filter((c) => c === 1008 || c === 1009 || c === 1013).length,
        });
        await U1.close();
        await U2.close();
      }
      ok(
        rows.every((r) => r.ok),
        `같은 순간 해시 이동·같은 링크 동시 열기 → 두 번 모두 두 탭이 같은 방 B 좌석 로비(ROOM_FULL을 받은 탭 ${rows.reduce((a, r) => a + r.roomFull, 0)}번, 결과 ${rows.map((r) => r.o.join('·')).join(' / ')})`,
      );
      ok(
        rows.every((r) => r.limited === 0 && r.limitCloses === 0),
        `두 탭 동시 입장 동안 운영 제한값에서 RATE_LIMITED ${rows.reduce((a, r) => a + r.limited, 0)}번·제한 끊김(1008·1009·1013) ${rows.reduce((a, r) => a + r.limitCloses, 0)}번`,
      );
      await ctxH.close();
      await ctxU.close();
    });

    // 한 판 내내(A·B 첫 탭) 서버가 제한으로 끊은 연결이 없어야 한다(1008 홍수·1009 크기·1013 연결 수)
    const closes = [...(await wsStat(A)).closes, ...(await wsStat(B)).closes];
    const limitCloses = closes.filter((c) => c === 1008 || c === 1009 || c === 1013);
    ok(limitCloses.length === 0, `운영 제한값 아래 한 판 동안 제한 끊김(1008·1009·1013) ${limitCloses.length}번(닫힘 코드 전체: ${closes.join(',') || '없음'})`);
    await ctxA.close();
    await ctxB.close();
  } catch (e) {
    failures.push(`예외: ${e && e.message ? e.message : String(e)}`);
    console.error(e);
  } finally {
    await browser.close();
    stopServer();
  }

  if (consoleErrors.length) {
    for (const c of consoleErrors) console.log(`  ! ${c}`);
  }
  ok(consoleErrors.length === 0, '브라우저 콘솔 오류 없음');
  console.log(`\n결과: 통과 ${passed}, 실패 ${failures.length}`);
  if (failures.length) {
    for (const f of failures) console.log(`  실패: ${f}`);
    process.exit(1);
  }
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
