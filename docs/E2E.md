# 브라우저 E2E · 모바일 에뮬레이션 점검

> `npm run e2e` (= `node e2e/run.mjs`)의 준비·실행 방법과 마지막 실행 결과를 적는다. 원자료는 실행할 때마다 다시 써지는 `e2e/out/report.json`(git 제외)이다.
> 이 문서의 표는 **2026-11-30 5차 실행 결과**를 옮긴 것이다(S4·합계 점검 수와 `[D7-ROTATE-REVEAL]` 값은 아래 6차 팀장 통합 실행) — `npm run e2e -- --ports 8831-8839` 를 기본 헤드리스 셸로 1회(14:32:48~14:33:59 UTC, 종료 코드 0), 같은 명령을 전체 Chrome 실행 파일(`E2E_CHROMIUM_PATH`)로 1회(14:34:11~14:35:23 UTC, 종료 코드 0). 그 뒤 예전 빌드 비교(§7, S4 만)로 `e2e/out` 이 덮여서 헤드리스 셸로 같은 명령을 1회 더 돌렸다(14:39:38~14:40:48 UTC, 종료 코드 0). 세 번 모두 빌드부터 다시 했고 단계·점검·경고·셀렉터 숫자가 같다. 그 뒤 하네스 재실행(15:12:52~15:14:02 UTC, `--ports 8841-8849`)과 파서 최종 수정 뒤 문서 재실행(15:44:12~15:45:22 UTC, `--ports 8861-8869`), 6차 하네스(16:40:54~16:42:06 UTC, `--ports 8871-8879`)·6차 최종 수정 작업자(`--ports 8881-8889`)·6차 문서 재실행(17:31:26~17:32:37 UTC, `--ports 8891-8899`, 헤드리스 셸, 빌드부터)도 같은 숫자다(7/7, 단계 142/142, 점검 273/273, 경고 0·관찰 5, 셀렉터 329번·대체 0, `[LAND-FIT]` 288/332px, `[JUMP-ROTATE]` 4/4). **6차 팀장 통합**: S4 회전 단계에 `[D7-ROTATE-REVEAL]` error 점검 2개(세로 프로필 Pixel 7·iPad 각 1개)를 넣어 S4 점검 109 → 111, 합계 273 → 275. 첫 실행(`--ports 8901-8909`)은 iPad 세로 → 가로에서 초점 이동 버튼이 화면 밖으로 남는 결함을 찾아 6/7·점검 274/275(§6·§7), 클라이언트 수정 뒤 `NODE_PATH=/opt/node22/lib/node_modules PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers npm run e2e -- --ports 8911-8919`(헤드리스 셸, 빌드부터, 17:53:37~17:54:51 UTC — report.json startedAt·finishedAt, **지금 `e2e/out` 의 산출물**)로 7/7, 단계 142/142, 점검 275/275, 경고 0·관찰 5, 알려진 문제 0, 셀렉터 329번·대체 0, `[LAND-FIT]` 288/332px, `[JUMP-ROTATE]` 4/4, `[D7-ROTATE-REVEAL]` 2/2. 4차(12:29~12:37 UTC) 결과와 다른 곳은 그 자리에 '4차' 값을 함께 적었다. 다시 실행해 숫자가 달라지면 report.json 을 기준으로 고친다.
> 모든 결과는 **헤드리스 Chromium 에뮬레이션**이다. 실기기·WebKit(Safari) 엔진은 검증하지 않았다(§5).

## 1. 준비와 실행

### 준비 — Playwright

이 저장소는 `playwright` 를 `package.json` 에 넣지 않는다(브라우저 내려받기와 설치 크기 때문). `e2e/run.mjs` 는 `playwright` → `playwright-core` 순서로 찾는다. 둘 다 없으면 아래 안내를 한국어로 보이고 **종료 코드 2** 로 끝난다(빌드·서버를 띄우기 전).

| 상황 | 할 일 |
|---|---|
| 처음 설치 | `npm i -D playwright@1.63.0 && npx playwright install chromium` (1.63.0 = 이 문서의 결과를 낸 판) |
| 전역에 이미 설치됨 | `NODE_PATH="$(npm root -g)" npm run e2e` |
| 브라우저가 다른 폴더에 미리 깔림(설치 금지 환경) | 내려받지 말고 위치만 알린다: `PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers npm run e2e` |
| chrome 실행 파일을 직접 지정(전체 Chrome) | `E2E_CHROMIUM_PATH=/경로/chrome npm run e2e` (또는 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`) |

- 이 문서의 실행 환경은 전역 `NODE_PATH`(`/usr/local/lib/node_modules_global`)로 `playwright` 를, `PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers` 로 브라우저를 찾았다. **여기서 `npx playwright install` 을 돌리면 안 된다**(다른 폴더에 받아 기존 브라우저를 못 찾게 된다).
- 전체 Chrome 실행 파일: `/opt/pw-browsers/chromium-1243/chrome-linux64/chrome`(헤드리스 셸이 아닌 판). 기본 실행은 같은 판의 헤드리스 셸(`chromium_headless_shell-1243`)을 쓴다. 둘의 차이는 §6 FAV-1(전체 Chrome 만 `/favicon.ico` 를 요청).
- 실행 파일 경로가 틀리거나 브라우저를 띄우지 못하면, 기대한 실행 파일 경로와 `PLAYWRIGHT_BROWSERS_PATH` 값을 보이고 종료 코드 2 로 끝난다(3차에 확인한 실패 경로: `NODE_PATH=` 비움, `E2E_CHROMIUM_PATH=/nonexistent/chrome`, 빈 `PLAYWRIGHT_BROWSERS_PATH` → 모두 exit 2).

### 실행

```bash
npm run e2e                          # 전용 빌드 → 방 서버(자식 프로세스) → S1~S7 → 서버 종료 → 보고서
npm run e2e -- --ports 8821-8823     # 방 서버 포트 범위를 바꿔(기본 8811-8819) 다른 실행과 겹치지 않게. E2E_PORTS=8821-8823 도 같다
node e2e/run.mjs --skip-build        # e2e/out/dist 를 다시 쓰지 않고 실행(이미 빌드했을 때)
node e2e/run.mjs --dist <폴더>       # 빌드하지 않고 이미 만든 다른 클라이언트 빌드로 실행(예전 빌드와 비교, §7)
node e2e/run.mjs --only S1,S7        # 일부 시나리오만
node e2e/run.mjs --quiet             # 단계 로그 줄이기
node e2e/run.mjs --help              # 사용법
```

종료 코드: **0** 모두 통과 · **1** 시나리오 실패(또는 빌드·서버 실패, 빈 포트 없음) · **2** 환경 준비 안 됨(playwright·브라우저 없음).

순서:

1. **전용 빌드** — `vite build --config apps/client/vite.config.ts --outDir <저장소>/e2e/out/dist --emptyOutDir`. `apps/client/dist` 는 건드리지 않는다. (vite 설정의 `root` 가 `apps/client` 라서 상대 `outDir` 은 `apps/client` 기준이 된다 → 절대 경로로 넘긴다.)
2. **방 서버** — `CAGE_PORT=<포트 범위 중 빈 포트> CAGE_HOST=127.0.0.1 CAGE_DB=:memory: CAGE_STATIC=e2e/out/dist tsx apps/server/src/main.ts` 를 자식 프로세스(별도 프로세스 그룹)로 띄우고 `/healthz` 가 200 이 될 때까지 기다린다. 끝나면 그룹 전체에 SIGTERM(5초 뒤 SIGKILL). E2E 프로세스가 중간에 죽어도 `exit`·신호 처리기가 서버를 끈다.
3. **시나리오** — Playwright Chromium 하나를 띄우고 시나리오마다 새 브라우저 컨텍스트를 만든다(컨텍스트 = 기기 하나, localStorage 분리). S7 은 시작 전에 `tsx e2e/lib/ch3-prep.ts <ws 주소> <경로>` 자식 프로세스(WS 봇 두 좌석)로 방을 3장 관문 직전까지 진행한다(§3 S7).
4. **산출물** — `e2e/out/report.json`(시나리오별 단계·점검·측정값, `summary.counts` 에 등급별 합계, `env.browserMode` 에 헤드리스 셸/전체 Chrome 구분), `e2e/out/screens/*.png`(실패 단계는 `FAIL-*`), `e2e/out/downloads/`(도록 HTML/JSON), `e2e/out/build.log`, `e2e/out/server.log`.

전체 소요: 약 71초(빌드 0.75초 + 시나리오 약 70초 — S4 36초가 가장 길다. 4차 66초·S4 31초에서 5차 회전 점검 4단계와 844×390 측정이 늘었다). 6차 팀장 통합 실행은 약 74초(빌드 0.8초, S4 39.7초 — `[D7-ROTATE-REVEAL]` 의 위치 측정 대기가 늘었다).

### 파일

```
e2e/run.mjs                       진입점(Playwright 찾기·안내, 빌드·서버·시나리오·보고서·종료 코드, --ports)
e2e/lib/proc.mjs                  전용 빌드, 빈 포트 고르기, 서버 자식 프로세스 시작·종료
e2e/lib/helpers.mjs               기록기(Scenario), 콘솔·페이지 오류·HTTP 오류·WebSocket 프레임 감시, 견고한 셀렉터,
                                  넘침·터치 목표·초점 링·배지 점검, 낱말 중간 줄바꿈·상단 막대·첫 행동 버튼·tick 표기,
                                  [FAV-1] 아이콘 링크·/favicon.ico 404, 초점 요소 표식(activeKey)
e2e/lib/flows.mjs                 화면 조작 흐름(로비·과거·미래·1장 묶음) — 버튼·입력만 쓰고 서버 영수증(committed)까지 확인
e2e/lib/ch3-prep.ts               S7 준비: WS 봇 두 좌석(scripts/lib 의 리플레이 봇 부품)으로 3장 관문 직전까지 → 좌석 표 JSON
                                  (5차: tsconfig.json include 에 "e2e/**/*.ts" 를 넣어 `npx tsc --noEmit -p tsconfig.json` 이 검사한다 — 오류 0)
e2e/scenarios/s1-two-player.mjs   S1 두 사람 실플레이(어둠 경로 + 빛새 경로)
e2e/scenarios/s2-practice-catalog.mjs  S2 1인 연습(연습 안내) → 도록(인쇄·HTML/JSON 저장)
e2e/scenarios/s3-resume.mjs       S3 재접속(이어하기) + 로비 오류 문구
e2e/scenarios/s4-devices.mjs      S4 기기 매트릭스(Pixel 7·iPad gen 7 × 세로·가로) + 회전(상태·초점·빠른 이동·초점 요소 화면 안) + LAND-1·LAND-FIT + FAV-1 링크
e2e/scenarios/s5-keyboard.mjs     S5 키보드 전용
e2e/scenarios/s6-color.mjs        S6 색 비의존 + 심사서·해석 상태(부정문·부정 축약·읽은 칸 부족·사전에 없음)
e2e/scenarios/s7-garden.mjs       S7 3장(정원) 관문 긴 버튼(360×740·390×844·1280) + 관문 통과 + 도록 마지막 면·사건 시제
```

### 판정 규칙

- **단계(step)** 가 실패하면 그 시나리오는 멈추고 `fail`. 실패 단계의 스크린숏을 남긴다.
- **점검(check)** 은 세 등급: `error`(실패로 집계), `warn`(관찰만 — 종료 코드에 넣지 않음), `known`(이미 보고한 제품 버그 — 버그 ID 를 달고 기록만). 5차 실행에서 `known` 은 0개다.
- 해결이 확인된 지적은 **회귀 점검(`error`)** 으로 올린다. 점검 이름 앞에 ID 를 붙인다: `[E2E-n]`(2차 관찰), `[LAND-1]`·`[FAV-1]`·`[R3-CLIENT-ROTATE-MOVE-FOCUS]`·`[R3-CLIENT-SPARSE-STATUS]`·`[NEG-CONTRACTION]`·`[E2E-ch3]`·`[TENSE]`(4차), `[LAND-FIT]`(5차 결정 7 — 휴대폰 가로 첫 행동 버튼이 첫 화면 안)·`[JUMP-ROTATE]`(5차 결정 9 — 빠른 이동 회전 초점, R4-CLIENT-JUMPNAV-ROTATE-FOCUS 회귀 점검), `[D7-ROTATE-REVEAL]`(6차 팀장 통합, 결정 D7 — 회전 전·가로·세로 복귀 모두 초점 이동 버튼이 화면 안).
- 명령을 보내는 모든 조작은 화면 변화가 아니라 **그 좌석 소켓이 받은 영수증**(`{t:'receipt', receipt.status:'committed'}`)으로 확인한다.
- 부드러운 스크롤(`scrollIntoView({behavior:'smooth'})`)을 쓰는 곳(로비 오류 끌어오기, 바로 가기 링크)은 위치가 100ms 간격으로 세 번 같아질 때까지 기다린 뒤 잰다. `[D7-ROTATE-REVEAL]` 의 초점 요소 위치(`focusSight`)는 회전 뒤 `settle(400)` 에 더해 400ms 를 먼저 기다리고(클라이언트가 창 크기 변화가 가라앉은 뒤 `SIGHT_SETTLE_MS` 500 + 50ms 에 보이게 하므로), 그 뒤 위치·scrollY 가 120ms 간격으로 세 번 같아질 때까지(최대 25회 ≈ 3초) 잰다.
- 기준은 결과에 맞춰 바꾸지 않는다. LAND-1 목표(휴대폰 가로 ≤1.2화면, iPad 가로 ≤1.0화면)는 4차 팀장 지시값이다. 5차 결정 7(휴대폰 가로 863×360·844×390 에서 첫 행동 버튼 bottom ≤ 화면 높이)은 클라이언트 수정으로 달성되어, 3차부터 '첫 화면 안' 관찰(`warn`)이던 휴대폰 가로 점검을 `[LAND-FIT]` 회귀 점검(`error`)으로 올렸다(844×390 은 같은 컨텍스트에서 `setViewportSize` 로 크기만 바꿔 잰다). 다른 프로필의 '[새 배치] 첫 화면 안'은 관찰(`warn`) 그대로다.

### 셀렉터 정책

`data-testid` 를 먼저 찾고, 없거나 바뀌면 **역할·접근성 이름(글자)** 으로 대체한다(`e2e/lib/helpers.mjs` 의 `pick`). 어떤 전략으로 찾았는지는 report.json `selectors.byStrategy` 에 남는다.
5차 실행: 조회 329번, **대체(fallback) 0번**(두 번 모두, 4차와 같음). 빠른 이동 회전 점검(`[JUMP-ROTATE]`)은 `[data-testid=past-jump|future-jump] a` 를 바로 찾는다(조회 기록에 넣지 않음 — 없으면 단계 실패). 4차에 클라이언트가 붙인 testid 를 후보 맨 앞에 넣었다 — `future-raw`, `future-title`, `future-save-review`, `future-submit`(`data-paper-id`), `future-advance`, `future-verdict`(`data-verdict`, 안의 `.fx-verdict-main` 글자를 읽음), `future-face-<면 id>`(면 이름 → id 표 `FACE_ID`: 앞면 front · 안쪽 들여다보기 inside · 윗면 top · 밑면 bottom · 출토 맥락 site · 안쪽 면 back · 동/북/서쪽 면 east/north/west), `catalog-back`. 그 밖에 testid 로 찾는 곳: `room-code`, `seat-switch-past|future`, `future-screen`, `future-part-<부위 이름>`, `catalog`, `catalog-print`, `catalog-save-html|json`, `catalog-reopen`, `lobby-*`, `past-*`(`past-action-<type>` + `data-payload`, `past-move-<칸>`), `tut-guide`·`tut-now`·`tut-switch`, `past-jump`, `future-review-optional`, `future-preserve`, `conn-banner`, `[data-parse-kind]`.
testid 가 없어 처음부터 역할·CSS 로 찾는 곳(대체 아님): `region "실시간 해석"`, `region "≡ 증거 보드"`, `region "⚖ 심사서"`(S6), 전시실 `tab`, 빚 `.past-debts`·`.fx-debts`.

## 2. 환경

| 항목 | 값 |
|---|---|
| OS | Linux 6.18.44-fc-v880 (linux/x64), 헤드리스 |
| Node | v22.23.5 |
| Playwright | 1.63.0 (`/opt/node-tools/node_modules/playwright`, 5차 실행은 `NODE_PATH=/opt/node22/lib/node_modules` — 같은 폴더로 가는 심볼릭 링크 — 로 찾음) |
| 브라우저 엔진 | Chromium 158.0.8127.36 (`PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers`). 기본 = 헤드리스 셸(`chromium_headless_shell-1243`), 전체 Chrome 실행 = `E2E_CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome`(헤드리스 모드) |
| WebKit | **설치 안 됨** → iPad·iPhone Safari 엔진 동작은 미검증 |
| 방 서버 | `apps/server/src/main.ts`, 127.0.0.1:8831(`--ports 8831-8839`), `CAGE_DB=:memory:`, 정적 파일 `e2e/out/dist` |
| 로케일 | `ko-KR` |
| 클라이언트·엔진 | 작업 트리(기준 커밋 c227de2 + 5차 파서·사전(parser5)·과거 화면 낮은 배치(client5) 수정, 커밋 전) |

### 에뮬레이션 프로필 (Playwright `devices`, 엔진은 모두 Chromium)

| 검수 ID | 쓰는 곳 | 프로필 | 뷰포트(CSS px) | DPR | isMobile / hasTouch | User-Agent | 프로필 기본 엔진 |
|---|---|---|---|---|---|---|---|
| M-android-portrait | S1 과거·S3·S4 | `Pixel 7` | 412×839 | 2.625 | ✓ / ✓ | `Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.8010.12 Mobile Safari/537.36` | chromium |
| M-android-landscape | S4 | `Pixel 7 landscape` | 863×360 | 2.625 | ✓ / ✓ | (위와 같음) | chromium |
| M-ipad-portrait | S1 미래·S2·S3·S4 | `iPad (gen 7)` | 810×1080 | 2 | ✓ / ✓ | `Mozilla/5.0 (iPad; CPU OS 12_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6 Mobile/15E148 Safari/604.1` | **webkit → Chromium 으로 대체 실행** |
| M-ipad-landscape | S4 | `iPad (gen 7) landscape` | 1080×810 | 2 | ✓ / ✓ | (위와 같음) | **webkit → Chromium 으로 대체 실행** |
| M-phone-360 | S7 | `Galaxy S8` | 360×740 | 3 | ✓ / ✓ | `Mozilla/5.0 (Linux; Android 7.0; SM-G950U Build/NRD90M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.8010.12 Mobile Safari/537.36` | chromium |
| M-phone-390 | S7 | `iPhone 13` + 뷰포트를 화면 크기 390×844 로 | 390×844 | 3 | ✓ / ✓ | `Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6 Mobile/15E148 Safari/604.1` | **webkit → Chromium 으로 대체 실행** |
| (S5·S7) | S5·S7 | 데스크톱 | 1280×800 | 1 | ✗ / ✗ | Chromium 기본 | chromium |
| (S6) | S6 | 데스크톱 ×2 | 1280×860 | 1 | ✗ / ✗ | Chromium 기본 | chromium |

회전은 같은 컨텍스트에서 `page.setViewportSize` 로 세로 ↔ 같은 기기 가로 프로필의 뷰포트(Pixel 7: 412×839 ↔ 863×360, iPad: 810×1080 ↔ 1080×810)를 오간다. 실제 기기 회전(방향 이벤트·주소창 변화)과는 다르다.
iPad·iPhone 프로필은 화면 크기·DPR·터치·UA 만 흉내 낸 것이다. Safari(WebKit)의 레이아웃·`100dvh`·가상 키보드·입력 확대·`<dialog>` 동작은 이 결과로 보장되지 않는다. M-phone-390 의 844px 높이는 주소창·도구 막대가 없는 화면 전체 높이라 실제 Safari 보다 세로가 넉넉하다.

## 3. 시나리오 결과 (2026-11-30 5차, `npm run e2e -- --ports 8831-8839` 전체 7/7 통과, 종료 코드 0 — S4·합계 점검 수는 6차 팀장 통합 `--ports 8911-8919`)

| ID | 내용 | 결과 | 단계 | 점검(error) | 경고(warn) | 알려진 문제 | 시간 |
|---|---|---|---|---|---|---|---|
| S1 | 두 사람 실플레이 — 과거 = Pixel 7 에뮬, 미래 = iPad (gen 7) 에뮬 | **통과** | 29/29 | 30/30 | 0 | 0 | 10.7초 |
| S2 | 1인 연습(연습 안내) → 1장 관문 → 도록(인쇄·HTML/JSON 저장) | **통과** | 15/15 | 6/6 | 0 | 0 | 4.1초 |
| S3 | 재접속(이어하기) + 로비 오류 문구 | **통과** | 9/9 | 14/14 | 0 | 0 | 3.5초 |
| S4 | 기기 매트릭스 4프로필 × 5화면 + 회전(상태·초점·빠른 이동·초점 요소 화면 안) + LAND-1·LAND-FIT | **통과** | **50/50** | **111/111** | **0** (관찰 3) | 0 | 36.3초(6차 통합 39.7초) |
| S5 | 키보드 전용(Tab/Shift+Tab/Enter/Space/화살표) | **통과** | 12/12 | 27/27 | 0 | 0 | 3.7초 |
| S6 | 색 비의존 + 심사서·해석 상태 | **통과** | 17/17 | 31/31 | 0 | 0 | 5.5초 |
| S7 | 3장(정원) 관문 긴 버튼 + 관문 통과 + 도록 마지막 면 | **통과** | 10/10 | 56/56 | 0 (관찰 2) | 0 | 6.3초 |
| 합계 | | **7/7** | **142/142** | **275/275** | **0** (관찰 5) | **0** | 약 71초(6차 통합 약 74초) |

6차 팀장 통합 실행(17:53, `--ports 8911-8919`)에서 점검이 늘어난 곳은 S4 의 `[D7-ROTATE-REVEAL]` 2개(109 → 111, 합계 273 → 275)뿐이고 단계·경고·관찰 수와 다른 시나리오 점검 수는 5차와 같다. 그 실행의 시나리오별 시간은 S1 10.5 · S2 4.0 · S3 3.4 · S4 39.7 · S5 3.9 · S6 5.2 · S7 5.8초.
시간은 첫 헤드리스 셸 실행(14:32) 값이다(세 번째 실행은 전체 약 70초, 시나리오별 ±0.7초 안). **전체 Chrome 실행 파일**(`E2E_CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome`, 14:34 UTC, 빌드부터)로도 같은 숫자다(7/7, 단계 142/142, 점검 273/273, 경고 0, 관찰 5, 셀렉터 329번·대체 0, 시나리오별 시간은 ±0.5초 안). `[FAV-1] /favicon.ico 404 없음` 점검 10개(시나리오마다 1개, S4 는 프로필마다 1개)가 두 실행 모두 통과했다(콘솔·HTTP 404 0건, S4 네 프로필의 `/favicon.ico` 요청 0건). 실행 사이에 점검 이름이 다른 곳은 S7 관문 버튼 크기 나열 순서 3곳뿐이다(첫 실행 대비 전체 Chrome 실행은 ① ACE 방, 세 번째 실행은 ② ADF 방 — 방마다 맞는 기둥이 달라 활성 버튼 자리가 바뀜. 크기 값 자체는 같음).
'관찰'은 통과한 `warn` 점검이다(S4 세 프로필의 '[새 배치] 첫 화면 안', S7 1·2장 사건 시제 2개). **4차까지 남아 있던 경고 1건**(Pixel 7 가로 863×360 연습 첫 행동 버튼 아래 끝 443px 가 첫 화면 밖)은 5차 클라이언트 수정(client5)으로 288~332px 가 되어 사라졌고, 그 점검을 `[LAND-FIT]` 회귀 점검(`error`)으로 올렸다(§3 S4, §6).

4차(2026-11-30 12:29) 대비: S4 단계 46 → 50(`[JUMP-ROTATE]` 과거·미래 × 두 회전 쌍 = 4단계), 점검 103 → 109(`[JUMP-ROTATE]` 4, `[LAND-FIT]` 2 — 863×360 은 warn 에서 error 로 옮겼고 844×390 은 새로 잼), warn 4(실패 1) → 3(실패 0). 다른 시나리오는 단계·점검 수가 4차와 같다.

### S1 두 사람 실플레이 — 단계

A) 어둠 경로 (방 1)

1. 과거(Pixel 7): 로비에서 역할 라벨 `과거 · 광부` → `방 만들기` → 상단 방 코드(`room-code`, 5자리) 읽기.
2. 미래(iPad): 역할 라벨 `미래 · 고고학자` → 방 코드 입력 → `들어가기`.
3. **상대 접속 표시**: 미래가 입장하자 과거 화면이 명령 없이 바로 `● 미래 접속 중`, 미래 화면은 `● 과거 접속 중`.
4. **인물(SA-R51)**: 과거 '지금 칸'(갱도 입구)에 `☺ 동료 광부 — … (사람은 기능의 대상이 아니다)`. 미래 좌석이 받은 모든 프레임에 `person:`·`☺`·인물 라벨이 없음.
5. **1장 과거 소개문(SA-R10)**: 역할 소개에 `빗장 있는 속 빈 새장` 과 `쓰임은 미래의 설명이 정한다`.
6. **좁은 배치**: Pixel 7 세로 2인 과거 화면의 칸 순서 `행동 → 역할 소개 → 지도 → 신호 → 나머지`, 첫 행동 버튼 `등잔 심지를 새장 안쪽에 문지르기` 가 문서 431~475px(화면 839px의 0.51) — 첫 화면 안. 지도는 1128px.
7. 과거: `등잔 심지를 새장 안쪽에 문지르기` → 이동 목록 `좁은 통로로` → `어두운 갈림길로` → `갈림길 옆 받침대에 물건 올려 두기`.
8. 미래: 면 `앞면`(`future-face-front`)→부위 `빗장`, `안쪽 들여다보기`(`future-face-inside`)→`안쪽 바닥`, `출토 맥락`→`출토 맥락` 조사 → 원문 칸(`future-raw`)에 `광부들은 이 새장에 어둠을 잡아두었다`(뜻 확정 칸 `어둠 담기`) → 인용 3 → `저장하고 심사 받기`(`future-save-review`) → 판정 `승인`(`future-verdict` `data-verdict=approved`) → `제출 — 과거에게 기능 부여`(`future-submit`).
9. 과거: `◐ 새장을 열어 어둠 담기 → 지금 칸` → 드러난 표식 → 같은 이름의 발판 → `관문 통과 — 발판을 밟아 관문 열기`. 두 화면 모두 `관문이 열렸다`.
10. **E2E-4**: 미래 화면 글자에 영문 `tick` 0곳, `시각 N` 15곳.
11. **확정 직후 재접속**: 과거 페이지를 닫고 같은 컨텍스트 새 페이지 → 로비 `이어하기` → 관문 배너, `joined` 뷰가 같은 좌석·단계 `gate`·지층 1개, 미래 전시품 수 변화 없음.
12. 과거 `다음 장으로` → 두 화면 `2장 · 종루`. 종루 마당에 `☺ … 아이 … (사람은 기능의 대상이 아니다)`, 미래 프레임에 인물 정보 없음.
13. 과거: 빚 `열림 — 관문 전에 회수` → 종루 마당(햇빛)에서 `새장의 어둠 풀어 주기` → `회수함` + `종루 마당에서 풀었다 — 한낮에 잠깐 어둑해졌다가 흩어졌다.` / 미래 `회수됨`.
14. 두 사람 화면 넘침·터치 목표: 과거 Pixel 7 조작 요소 14개, 미래 iPad 22개 — 넘침 0, 44px 미만 0.

B) 빛새 경로 (방 2): 안쪽 그을음 → `화로 방으로` → 받침대 → 미래 같은 세 부위·`광부들은 불이 죽으면 그 혼을 새에 담아 데리고 다녔다`(`불의 혼 나르기`) → 승인·제출 → 과거 `화로에서 불씨 담기` → 입구 → 통로 → 갈림길 → `빛새 놓아주기` → 표식 → 관문 → 미래 `다음 장으로`(`future-advance`) → 전시실 탭 `그을린 벽돌` → `윗면` 조사로 가리키는 면(이번 실행 `동쪽`) 읽기 → 그 면(`future-face-east`) 조사 → 빚 `회수됨`(`벽돌 동쪽 면에서 지난 지층의 빛새 자국을 확인했다.`) / 과거 `회수함`. A 와 B 의 회수 문장이 서로 다름.

정보 분리(각 방): 좌석 소켓이 받은 모든 뷰(`joined`·`receipt`·`view`)를 깊이 우선으로 훑어 미래 뷰에 `secrets / revealed / map / resources / hand / position / vessel / world`, 과거 뷰에 `papers / evidence / citedEvidenceIds / rawText / museum / exhibits / usedEvidence / knowledge / secrets` 키가 **0개**(A: 미래 16·과거 3+14, B: 20·20). 받은 뷰의 `role` 도 모두 자기 좌석.
**입장 멱등 비밀(RR-13)**: 방마다 `create`·`join` 3건이 모두 `claimNonce`(소문자 hex 64자, 서로 다름)를 보냈고, 두 좌석이 받은 모든 프레임 어디에도 그 원문이 없다.

### S2 1인 연습 → 도록

`1인 연습 시작`(소켓 2개) → **연습 안내**(`tut-guide`) 시작 단계 `data-step="trace"`(흔적 남기기, 과거 차례) → 1장 조작. 좌석 교대는 연습 안내의 `…좌석으로 바꾸기`(`tut-switch`)를 썼다: 2회(단계 `investigate`, `use`), 위쪽 교대 막대 0회.
관문 직후 도록: `도판 1`·`마지막 면`·`연습 도록`, 아이의 일기 `아빠가 갱도에서 밤 한 줌을 새장에 담아 왔다.`, 연습 안내 `data-step="complete"` + `연습 완료`.
`⎙ 인쇄`(`catalog-print`) → `window.print` 1회. `⇩ HTML로 저장` → `cage-catalog-<방코드>.html`(4,635자, `<script>` 없음). `⇩ JSON으로 저장` → `.json`(1,831자, 키 `format, schema, roomCode, catalog, savedAt`, `catalog.entries` 1개). print 매체에서 도구 막대 `display:none`. `◀ 게임 화면으로`(`catalog-back`) → `도록 다시 보기`(`catalog-reopen`) 왕복.

### S3 재접속 · 로비 오류

로비 오류(Pixel 7 세로, 새 컨텍스트):

| 입력 | 보인 글자 | 확인 |
|---|---|---|
| `AB` (짧음) | `△ 방 코드 5자리를 모두 입력하세요.` | 입력 칸 아래 `role=alert`, `#lobby-code` `aria-invalid="true"`, `join` 을 보내지 않음 |
| `ZZZZZ` (없는 방) | `✕ 그런 방 코드가 없습니다.` | 서버 `{t:'error', code:'room_not_found'}`, 화면 글자는 한국어 문장(영문 코드 노출 없음), `role=alert`, 첫 화면 안(top 393px / 839px, 로비가 부드럽게 끌어옴), 로비에 머무르고 좌석 표를 만들지 않음 |

재접속: 과거 흔적·이동·받침대 → 과거 페이지 닫기 → 그동안 미래 `빗장` 조사 → 다른 기기가 같은 방 코드로 과거 좌석 시도 → `그 역할은 이미 다른 사람이 앉아 있습니다…` 거절 → 원래 기기 새 페이지 로비 맨 위 `이어하기` 카드(방 코드 보임) → **E2E-6**: `이어하기` 버튼 문서 120px(화면 839px의 0.14) → `resume`(재접속 키) 전송, 같은 좌석 `past`, 버전 증가, 위치 `crossroads`, 흔적 1, 단계 `excavate`/`review`, 화면 `지금 선 칸 · 어두운 갈림길`, 복귀 뒤 이동 커밋.

### S4 기기 매트릭스

프로필마다 1인 연습 방에서 **모든 조작을 `tap()`** 으로 한다(좌석 교대 막대 포함). 화면 5개: 로비 / 과거 탐색(입장 직후) / 미래 심사(승인 직후) / 과거 시험(표식 드러난 뒤) / 도록.

| 검수 ID | (a) 가로 넘침 | (b) 터치 목표 ≥44×44 | (c) tap → 명령 | (d) 오류 | (e) 낱말 중간 줄바꿈 [E2E-5] | 화면 전환 [E2E-1] | 상단 막대 [E2E-7] | [FAV-1] 아이콘 링크 |
|---|---|---|---|---|---|---|---|---|
| M-android-portrait (412×839) | 5화면 0 (scrollWidth 412) | 6·17·46·29·8개, 미달 0, 예외 0 | `create` 1회, 1장 명령 13개 보냄·13개 커밋 | 0 | 버튼 65개 중 0곳 | 과거 탐색 scrollY 0, 도록 0 | `static`, 57px(0.07화면), 400px 내리면 사라짐 | data: SVG 1개, 150×150 으로 그려짐 |
| M-android-landscape (863×360) | 0 (863) | 6·13·41·24·8개, 미달 0 | 13/13 | 0 | 0곳 | 0, 0 | `static`, 53px(0.15화면), 내리면 사라짐 | 같음 |
| M-ipad-portrait (810×1080) | 0 (810) | 6·13·41·24·8개, 미달 0 | 13/13 | 0 | 0곳 | 0, 0 | `sticky` 61px, `scroll-padding-top: 76px` | 같음 |
| M-ipad-landscape (1080×810) | 0 (1080) | 6·13·41·24·8개, 미달 0 | 13/13 | 0 | 0곳 | 0, 0 | `sticky` 61px, `scroll-padding-top: 76px` | 같음 |

첫 행동 버튼(연습 과거 탐색 — 위쪽 연습 안내가 먼저 있음). 화면 수 = 버튼 top / 화면 높이. 첫 행동 버튼은 네 프로필 모두 `등잔 심지를 새장 안쪽에 문지르기`.

| 검수 ID | 배치 | 칸 순서(DOM) | 첫 행동 버튼 | 4차 | 3차 | 판정 |
|---|---|---|---|---|---|---|
| M-android-portrait | 좁은 | 행동 → 역할 소개 → 지도 → 신호 → 나머지 | 683~727px / 839 = 0.81화면 | 0.81 | 0.87 | 첫 화면 안(관찰 `warn` 통과) |
| M-ipad-portrait | 넓은 | 역할 소개 → 지도 → 신호 → 행동 → 나머지 | 821~865px / 1080 = 0.76화면 | 0.76 | 0.85 | 첫 화면 안(관찰 통과) |
| M-android-landscape | 낮고 넓은(높이 ≤480, `data-layout="wideShort"`, `is-wide is-short`) | 역할 소개 → 지도 → **행동 → 신호** → 나머지 | **288~332px / 360 = 0.80화면** | 399~443(1.11) | 2.29 | **[LAND-FIT] 통과(bottom 332 ≤ 360)**, [LAND-1] 통과(≤1.2) |
| (같은 컨텍스트, 뷰포트만 844×390) | 낮고 넓은 | 같음 | **288~332px / 390 = 0.74화면**, 가로 넘침 0 | 399~443(1.02 — 4차 상태를 client5 가 잰 값, 4차 E2E 는 이 크기를 재지 않음) | — | **[LAND-FIT] 통과(bottom 332 ≤ 390)** |
| M-ipad-landscape | 넓은 | 역할 소개 → 지도 → 신호 → 행동 → 나머지 | 733~777px / 810 = 0.90화면 | 0.90 | 1.22 | [LAND-1] 통과(≤1.0), 첫 화면 안(관찰 통과) |

5차 클라이언트 수정(client5)은 낮고 넓은 배치에서 `<main data-layout="wideShort">` 를 두 열 격자로 만들어(왼쪽 열 장 머리 → 역할 소개 → 지도, 오른쪽 열 행동 → 신호 → 나머지, `.past-grid` 는 `display: contents`) 행동 패널이 장 머리와 같은 줄에서 시작하게 했다. DOM 순서·칸 순서 값(`PAST_SLOT_ORDER`)은 바뀌지 않아 위 '칸 순서' 열과 E2E 의 `.past-grid > .past-slot-*` 조회는 4차와 같다. 다른 세 프로필의 측정값도 4차와 같다.

좁은 화면 바로 가기(`past-jump`, Pixel 7 세로): `지도` 링크 tap → 지도 패널이 화면 맨 위(top 0)로 오고 초점도 지도 패널로 옮겨짐.

**회전(세로 → 가로 → 세로)**:

| 대상 | M-android-portrait (412 ↔ 863, 좁은 ↔ 낮고 넓은 배치가 바뀜) | M-ipad-portrait (810 ↔ 1080, 넓은 배치 그대로) |
|---|---|---|
| **[R3-CLIENT-ROTATE-MOVE-FOCUS]** 과거 탐색 이동 버튼 `past-move-furnace`(→ 화로 방으로 이동)에 초점 | 가로·세로 복귀 모두 초점 요소 `data-testid=past-move-furnace` (배치 `narrow → is-wide is-short → narrow`) | 같음 (`is-wide` 그대로) |
| **[D7-ROTATE-REVEAL]**(6차 팀장 통합, 결정 D7) 같은 단계에서 그 이동 버튼의 위치 — top/bottom ≤ 창 높이(1px 여유), 스크롤이 멈춘 뒤 | 세로 389/450 ≤ 839 → 가로 299/360 ≤ 360 → 세로 복귀 334/395 ≤ 839 (배치 값이 바뀌는 회전 — `useKeepFocusAcross` 경로) | 세로 877/939 ≤ 1080 → 가로 749/810 ≤ 810 → 세로 복귀 738/800 ≤ 1080, scrollY 0 → 139 → 139 (배치 값이 그대로인 회전 — 창 크기 변화가 가라앉은 뒤 경로). 첫 실행(수정 전): 가로 888/949 > 810 으로 **실패**(§6·§7) |
| **[JUMP-ROTATE]**(5차) 과거 빠른 이동(`past-jump`) 첫 링크 `▸ 행동` 에 초점 — 412×839 ↔ 863×360 | 가로: 빠른 이동이 사라지고 초점 `h1#past-chapter-title`(`1장 · 갱도`) → 세로 복귀: 빠른 이동은 다시 그려지고 초점은 `#past-chapter-title` 에 남음 | 해당 없음(810px 는 넓은 배치라 빠른 이동을 그리지 않음) |
| **[JUMP-ROTATE]** 같은 점검 — 뷰포트만 390×844 ↔ 844×390 | 같음(`#past-chapter-title` → `#past-chapter-title`) | 해당 없음 |
| **[JUMP-ROTATE]** 미래 빠른 이동(`future-jump`) 첫 링크 `⌕ 유물 뷰어` 에 초점 — 412×839 ↔ 863×360 (논문 작성 회전 직후 같은 미래 화면) | 가로: `h1#fx-chapter-title` → 세로 복귀: 빠른 이동 다시 그려짐, 초점 `#fx-chapter-title` 유지 | 해당 없음 |
| **[JUMP-ROTATE]** 같은 점검 — 뷰포트만 390×844 ↔ 844×390 | 같음(`#fx-chapter-title` → `#fx-chapter-title`) | 해당 없음 |
| 미래 논문 작성: 원문 `광부들은 이 새장에 어둠을 잡아두었다`, 제목 `어둠을 가두던 새장`, 인용 1개 | 세 시점 모두 같은 값·같은 인용 | 같음 |
| 원문 칸 DOM(미리 붙인 표식)·초점 | 같은 DOM, 초점 유지 | 같음 |
| 과거 되감기 확인 대화(`<dialog>` 모달, 시험 단계) | 열린 채 남음, 초점이 대화 안, 행동 패널 같은 DOM. `취소` 뒤 닫히고 되감기 명령을 보내지 않음 | 같음 |

`[JUMP-ROTATE]` 의 기대 복귀 대상은 각 화면 제목 h1 의 id 다(`apps/client/src/screens/PastScreen.tsx`·`FutureScreen.tsx` 의 `JumpNav fallback`, 빠른 이동 `<nav>` 의 `data-focus-fallback` 값과 같음). 점검은 '세로에서 초점이 빠른 이동 안의 `<a>`' · '가로에서 빠른 이동 없음 + 초점 id = 제목' · '세로 복귀에서 빠른 이동 있음 + 초점 id = 제목' 을 모두 요구한다. 세로로 되돌릴 때 초점이 빠른 이동 링크로 돌아가지 않고 제목에 남는 것은 `ui/keepFocus.ts` 의 정의된 동작이다(초점 요소가 아직 붙어 있으면 건드리지 않음). 390×844 쌍은 Pixel 7 컨텍스트(DPR 2.625, Android UA)에서 뷰포트 크기만 바꾼 것이다. 기대 id 는 일부러 글자로 적어 두었다(`e2e/scenarios/s4-devices.mjs` `JUMP_NAV`) — 제목 id 나 대체 초점 규칙이 바뀌면 E2E 가 알린다.

점검 방법: (a) `scrollWidth ≤ innerWidth` 그리고 SVG 내부를 뺀 보이는 요소의 `right ≤ innerWidth`(가로 스크롤 컨테이너 안은 제외). (b) 보이는 `button, a[href], input, select, textarea, summary, [role=button|tab|checkbox|radio]` 사각형(숨은 radio/checkbox 는 감싼 label), 문장 속 인라인 링크만 예외(이번 0개). (e) 버튼 글자를 한 글자씩 `Range.getClientRects()` 로 재어, 띄어쓰기 없는 두 글자(한글·영문·숫자) 사이에서 줄의 top 이 바뀌면 낱말 중간 줄바꿈으로 센다(1px 이하 sr-only·SVG 제외). 회전 초점: 이동 버튼에 `focus()` 를 준 뒤 `setViewportSize` 로 가로·세로를 오가며 `document.activeElement` 의 `data-testid` 를 비교. `[D7-ROTATE-REVEAL]`(6차 통합)은 같은 단계의 세 시점(회전 전·가로·세로 복귀)에서 `focusSight` 로 초점 요소의 `getBoundingClientRect()` top·bottom 과 `innerHeight` 를 재어 셋 다 `top ≥ -1` · `bottom ≤ 창 높이 + 1` 이어야 통과한다(측정 대기는 §1 판정 규칙, 값은 report.json S4 `profiles[].rotation.moveFocus.sight`). 빠른 이동은 `[data-testid=past-jump|future-jump] a` 첫 링크에 `focus()` 를 준 뒤 같은 방식으로 `document.activeElement` 의 `id`·빠른 이동 포함 여부를 비교(각 시점 400ms 대기). 입력 글꼴 16px 미만(iOS 초점 확대 유발)은 모든 화면 0개.

### S5 키보드 전용 (데스크톱 1280×800, 포인터 사용 없음)

| 목표 | 키 | 초점 링 |
|---|---|---|
| 로비 역할 radio | Tab 1회 → `→` 로 미래, `←` 로 과거 | label 고리(`.role-option:focus-within`) |
| `1인 연습 시작` | Tab → Enter | outline 3px |
| `등잔 심지를 새장 안쪽에 문지르기` | Tab → Space(커밋) | outline 3px |
| 지도 칸 `좁은 통로` (SVG `g[role=button]`) | Shift+Tab → Enter(커밋) | SVG 고리(`.pm-focus`) |
| 지도 칸 `어두운 갈림길` | Tab → Enter(커밋) | SVG 고리 |
| `갈림길 옆 받침대에 물건 올려 두기` | Tab → Enter(커밋) | outline 3px |
| 좌석 교대 `⌕ 미래` | Shift+Tab → Enter | outline 3px |
| 유물 돌리기 무대 → 면 | Tab, 이후 부위 버튼에서 Shift+Tab → `→`, `←←` | outline 3px |
| 부위 `빗장`·`안쪽 바닥`·`출토 맥락` | Tab → Enter(각각 커밋) | outline 3px |
| 증거 체크박스 3개 | Tab → Space ×3 | outline 3px |
| `과거형 문장` textarea | Tab → 타자 → `해석 후보` | outline 3px |
| `초안 저장(새 논문)` → `심사 받기` | Tab → Enter(커밋) → 심사서 `승인` | outline 3px |

총 Tab/Shift+Tab 89회. 초점 정지 19곳 모두 초점 링 보임, 화면 안, 상단 막대에 가리지 않음.
**E2E-2**: 명령 9개 뒤 초점이 body 로 빠진 곳 0. **E2E-3**: 상단 막대 `sticky` 61px, `html { scroll-padding-top: 76px }`, 가린 초점 0곳. **E2E-5**: 과거 화면 버튼 11개 낱말 중간 줄바꿈 0곳, 이동 버튼 4개 폭 216px·높이 61px. **E2E-4**: 미래 증거 보드 `시각 N`, 영문 `tick` 0곳.

### S6 색 비의존 · 심사서 · 해석 상태

두 사람 방(데스크톱 컨텍스트 2개)에서 1장(기각 → 해석 상태 4종 → 승인·정설 미달 → 승인·정설) → 2장 빚 열림 → 회수까지 진행하며 화면 상태를 검사.

- `.badge` 115개(S1·S2 화면 3곳 포함)·`tone-*` 색 클래스 요소 153개 모두 기호(`.badge-sym`)와 글자(`.badge-text`) 또는 글자 있음.
- 연결 상태: 상단 배지 `✓ 연결됨`.
- 기각: `✕` + `기각 — 제의용 도구, 재검토 대기` + 다음 행동(문장 `광부들은 이 새장으로 순간이동했다`, 제목 `만능 열쇠`). 전시실에 `제의용 도구, 재검토 대기`.
- **Q-1**: 기각 뒤 전시실 탭·증거 보드 묶음의 유물 이름에 기각 제목 `만능 열쇠` 를 쓰지 않음.
- 해석 상태 줄(`[data-parse-kind]`, 화면에 하나만):

| 원문 | `data-parse-kind` | 상태 줄 | 함께 확인 |
|---|---|---|---|
| `광부들은 이 새장에 어둠을 잡아두지 않았다` | `negation` | `≠ 부정문 — 유물이 한 일을 주장하지 않아 후보를 내지 않습니다. 타일로 뜻을 확정하세요.` | 후보 줄 없음 |
| **`새장에 어둠을 담진 않았다`**(부정 축약, 4차) | `negation` | `≠ 부정문 — …` | 후보 줄 없음 |
| **`광부들은 정오의 해를 한 조각 잘라 틈에 넣었다`**(읽은 칸 부족, 4차) | **`sparse`** | **`△ 읽은 뜻이 모자람 — 전시 제목으로 보존합니다. 타일로 뜻을 확정하세요.`** | 메모 `문장에서 읽은 것은 ‘넣었다’(작용)뿐입니다 — …`, 보존 안내 `문장에서 읽은 칸이 모자라 해석 후보를 내지 않습니다.`, 작성 칸 어디에도 `사전에 없는 표현`·`사전이 이 문장의 뜻을 모릅니다` 없음, 후보 줄 없음 |
| `이 물건은 아름다웠다`(대조) | `unknown` | `? 사전에 없는 표현 — 전시 제목으로 보존합니다. …` | `읽은 뜻이 모자람` 없음 |

- **승인·정설 미달**(빗장 + 안쪽 바닥만 인용): `✓ 승인` + 점선 상자 `☆ 정설까지 더 필요한 근거(선택)` · `승인·제출에는 지장이 없습니다…` · `＋ 선택 ⌖ 출토 맥락 — …`(`future-review-optional`). 필수 `부족한 근거` 머리말은 없음.
- **승인·정설**(맥락까지 3개 인용): `✓ 승인`, 선택 항목 상자 없음.
- 빚: 과거 `△ 열림 — 관문 전에 회수` → `✓ 회수함`, 미래 `○ 열림` → `● 회수됨`.
- **상대 접속**: 미래가 페이지를 닫자 과거 배지가 명령 없이 `◌ 미래 연결 끊김`(기호 + 글자).

### S7 3장(정원) 관문 · 도록 마지막 면 (4차 신설)

1·2장을 화면으로 매번 다 하면 오래 걸리므로 준비만 봇이 한다.

1. **준비(WS 봇)** — `e2e/lib/ch3-prep.ts` 가 방 하나를 만들고 두 좌석(과거·미래)을 소켓으로 앉힌다. 리플레이 러너와 같은 봇 부품(`scripts/lib/bots.ts`·`routes.ts`·`wsSeat.ts`)으로 각 좌석이 받은 뷰의 `actions` 에서만 골라 1장 관문 → 2장(빚 회수·관문) → 3장 흔적·받침대·논문(심사·제출)·기능 사용(문양 드러남) → **신호대로 이동**까지 하고, 관문은 누르지 않은 채 소켓을 닫는다. 좌석 표(`roomId·seatId·reconnectKey`)를 JSON 으로 내보낸다. 소요 0.1~0.2초(명령 과거 25~39·미래 26).
2. **이어받기(브라우저)** — 기기(컨텍스트)마다 그 좌석 표를 로비 저장소(`cage-scholars:tickets:v1`)에 둔 채 연다 = 전에 그 좌석에 앉았던 기기. 로비 `이어하기` 목록에 방 코드 → `이어하기` tap/click → `resume` 전송, `joined` 뷰가 `past`·3장 `garden`·`trial`·위치 `tower`.
3. **측정** — 관문 버튼 3개(`past-action-pressGate`, `data-payload={"choice":"east|west|north"}`).
4. **관문 통과** — 마지막 기기가 맞는 기둥 버튼을 눌러 영수증 `committed` → 도록 화면.

| 방(경로) | 관문 라벨(2장 고착 기능) | 측정 순서 | 관문을 누른 기기 |
|---|---|---|---|
| ① ACE | `◎ 청동판을 울려 동쪽/서쪽/북쪽 기둥으로 마지막 신호 내기` (공명) | 390×844 → 360×740 → 1280 | 데스크톱 1280 click |
| ② ADF | `◇ 청동판으로 빛을 던져 동쪽/서쪽/북쪽 기둥으로 마지막 신호 내기` (반사) | 1280 → 390×844 → 360×740 | 휴대폰 360×740 tap |

관문 버튼 측정 (버튼 폭 × 높이 / 라벨 줄 수, 비활성 버튼은 아래에 이유 `기둥 문양이 맞지 않아 신호가 닿지 않는다.` 가 붙는다):

| 기기 | ◎ 공명 라벨 (비활성 ×2 · 활성) | ◇ 반사 라벨 (비활성 ×2 · 활성) | 낱말 중간 줄바꿈 | 가로 넘침 | 터치 ≥44 | 화면 버튼 전체 줄바꿈 | 화면 조작 요소 |
|---|---|---|---|---|---|---|---|
| M-phone-360 (360×740) | 298×78 (라벨 2줄+이유 1줄) · 298×61 (2줄) | 298×78 (2줄+1줄) · 298×61 (2줄) | **0** | **0** (scrollWidth 360) | ✓ | 11·12개 중 0곳 | 21·22개 미달 0 |
| M-phone-390 (390×844) | 328×78 (2줄+1줄) · 328×61 (2줄) | 328×78 (2줄+1줄) · 328×61 (2줄) | **0** | **0** (390) | ✓ | 11·12개 중 0곳 | 21·22개 미달 0 |
| 데스크톱 1280×800 | 257×94 (2줄+2줄) · 257×61 (2줄) | **257×116 (3줄+2줄)** · 257×61 (2줄) | **0** | **0** (1280) | ✓ | 11·12개 중 0곳 | 16·17개 미달 0 |

글꼴 16px. 휴대폰 두 폭에서는 두 라벨 모두 2줄이다. 데스크톱은 넓은 배치의 행동 열이 257px 로 휴대폰보다 좁아 `◇ … 던져 동쪽 기둥으로 …` 비활성 버튼이 라벨 3줄 + 이유 2줄 = 116px 로 가장 높다(낱말 중간 끊김·넘침은 없음 — 관찰).

도록(관문 직후, 두 방 모두 scrollY 0 에서 시작):

| 항목 | ① ACE (데스크톱) | ② ADF (휴대폰 360) |
|---|---|---|
| 엔트리 | `도판 1 · 1장 · 갱도` / `도판 2 · 2장 · 종루` / `도판 3 · 3장 · 정원` | 같음 |
| 3장 사건 **[TENSE]** | `우물물 한 그릇을 떴다` · `연못에 물을 부었다` ×2 · `부표가 일어서며 깃발 문양이 드러났다 (★ 별)` · **`청동판을 신호대에 매달아 울렸다`**`(종루에서 고착된 ◎ 공명) — 같은 문양의 기둥으로 마지막 신호가 닿았다` — 마디 7개 모두 과거형, `울린다` 없음 | `거름판의 흙을 걸러 내자 수차가 돌며 문양이 드러났다` · **`청동판으로 노을빛을 던졌다`**`(종루에서 고착된 ◇ 반사) — …닿았다` — 마디 3개 모두 과거형, `던진다` 없음 |
| 3장 사용 시설 | 우물 · 부표 · **청동판(공명)** · 신호 기둥 | 거름판 · 수차 · **청동판(반사)** · 신호 기둥 |
| 마지막 면(`마지막 면 — 실제로 쓴 경로와 유물`) 3장 줄 | `3장 · 정원 · 물 옮기기 · 손잡이와 구멍 난 면이 있는 수로 그릇 — 시설: 우물 · 부표 · 청동판(공명) · 신호 기둥` | `3장 · 정원 · 물 거르기 · … — 시설: 거름판 · 수차 · 청동판(반사) · 신호 기둥` |
| 맺음말 | `저녁 무렵 청동판 소리가 정원 끝까지 갔다. 학계에서는 이것을 새장으로 본다.` | `저녁 무렵 청동판 빛이 먼 망루에 닿았다. 학계에서는 이것을 새장으로 본다.` |
| 1·2장 사건 시제(관찰 `warn`) | 현재형 0 | 현재형 0 |
| 도록 화면 점검 | 넘침 0 · 조작 5개 미달 0 · 버튼 5개 줄바꿈 0 | 같음(360×740) |

과거형 판정(`tenseAudit`): 괄호를 떼고 `—`·`.`·`·` 로 나눈 마디가 `…다` 로 끝나면 `다` 앞 음절 받침이 ㅆ 이어야 한다(`울렸다`·`닿았다`·`있었다`). `있다`(지금 상태)는 현재형으로 센다. 3장 사건은 버튼 라벨 꼴(`…기 —`)도 없어야 한다.

## 4. 검수 ID별 기록

| 검수 ID | 실행 환경 | 입력 | 관측 | 판정 | 증거 종류 |
|---|---|---|---|---|---|
| M-android-portrait | Chromium 158 헤드리스 셸(Linux), Playwright 1.63 `Pixel 7` (412×839, DPR 2.625, isMobile, hasTouch, Android Chrome 153 UA) | 로비 → tap 으로 1인 연습 1장 → 도록, 회전(412↔863), 바로 가기, 빠른 이동 회전(412↔863·뷰포트만 390↔844) | 5화면 넘침 0·미달 0·낱말 중간 줄바꿈 0, tap 13/13 커밋, 오류 0, 전환 scrollY 0, 상단 막대 static, 첫 행동 0.81화면, 회전 뒤 이동 버튼 초점·미래 작성·과거 대화 보존, 빠른 이동 회전 초점이 과거·미래 제목으로(4/4) | 통과(에뮬레이션) | emulation |
| M-android-landscape | 같은 엔진, `Pixel 7 landscape` (863×360) | 같음(회전 제외) + 뷰포트만 844×390 으로 첫 행동 버튼 재측정 | 넘침 0·미달 0·줄바꿈 0, 13/13, 오류 0, 상단 막대 static. 첫 행동 버튼 288~332px: 863×360 에서 0.80화면, 844×390 에서 0.74화면 — 두 크기 모두 첫 화면 안([LAND-FIT] 통과, LAND-1 ≤1.2 통과). 4차: 399~443px, 아래 끝이 첫 화면 밖(경고) | 통과(에뮬레이션) | emulation |
| M-ipad-portrait | 같은 엔진, `iPad (gen 7)` (810×1080, DPR 2, iPad Safari UA — 엔진은 Chromium) | 같음 + 회전(810↔1080) + S1·S2 미래·연습 | 넘침 0·미달 0·줄바꿈 0, 13/13, 오류 0, sticky + scroll-padding 76px, 첫 행동 0.76화면, 회전 보존(이동 버튼 초점 포함) | 통과(에뮬레이션) | emulation |
| M-ipad-landscape | 같은 엔진, `iPad (gen 7) landscape` (1080×810) | 같음(회전 제외) | 넘침 0·미달 0·줄바꿈 0, 13/13, 오류 0. 첫 행동 버튼 733~777px = 0.90화면(LAND-1 ≤1.0 통과, 첫 화면 안) | 통과(에뮬레이션) | emulation |
| M-phone-360 | 같은 엔진, `Galaxy S8` (360×740, DPR 3, isMobile, hasTouch, Android 7 Chrome 153 UA) | S7: 이어하기로 3장 시험 → 관문 버튼 측정(두 방) → tap 으로 관문 → 도록 | 관문 버튼 298×61~78, 라벨 2줄, 낱말 중간 줄바꿈 0, 넘침 0, 터치 미달 0, 도록 넘침·미달·줄바꿈 0 | 통과(에뮬레이션) | emulation |
| M-phone-390 | 같은 엔진, `iPhone 13` UA·DPR 3, 뷰포트 390×844(화면 크기), isMobile, hasTouch — 엔진은 Chromium | S7: 이어하기 → 관문 버튼 측정(두 방) | 328×61~78, 라벨 2줄, 줄바꿈 0, 넘침 0, 미달 0 | 통과(에뮬레이션) | emulation |
| M-ipad-safari-engine | WebKit 미설치 | — | Safari(WebKit) 엔진에서 실행하지 못함 | **미검증** | unverified |
| M-android-chrome-real | 실기기 없음 | — | — | **미검증** | unverified |
| M-ipad-safari-real | 실기기 없음 | — | — | **미검증** | unverified |
| A11Y-keyboard | Chromium 158 데스크톱 1280×800, 포인터 없음 | S5 표 | 목표 19곳 도달·명령 9개 커밋, 초점 링 19/19, 초점 유실 0, 가림 0, Tab 89회 | 통과 | automated-test |
| A11Y-focus-not-obscured | 같음 + S4 iPad(sticky) | 지도 칸 초점, scroll-padding 측정 | 가린 초점 0, `scroll-padding-top 76px ≥ 막대 61px` | 통과 | automated-test |
| A11Y-focus-rotation | Chromium 158, Pixel 7·iPad 세로 에뮬, `setViewportSize` | 과거 이동 버튼 초점 → 가로 → 세로 (R3-CLIENT-ROTATE-MOVE-FOCUS) | 가로·세로 복귀 모두 같은 `past-move-furnace` (3차 빌드: body 로 빠짐, §7) | 통과(에뮬레이션) | emulation |
| A11Y-jumpnav-rotation (5차) | Chromium 158, Pixel 7 세로 에뮬, `setViewportSize` 412×839↔863×360 · 390×844↔844×390 | 과거·미래 빠른 이동 첫 링크 초점 → 가로 → 세로 ([JUMP-ROTATE], R4-CLIENT-JUMPNAV-ROTATE-FOCUS) | 가로에서 빠른 이동이 사라지면 초점이 `#past-chapter-title`·`#fx-chapter-title` 로, 세로 복귀 뒤에도 같은 제목(4쌍 모두). 3차 빌드: 4쌍 모두 가로·세로 복귀 body(§7) | 통과(에뮬레이션) | emulation |
| A11Y-rotate-reveal (6차 팀장 통합, 결정 D7) | Chromium 158 헤드리스 셸, Pixel 7·iPad 세로 에뮬, `setViewportSize` 412×839↔863×360 · 810×1080↔1080×810 | 과거 이동 버튼 초점 → 가로 → 세로 (`[D7-ROTATE-REVEAL]`, 스크롤이 멈춘 뒤 위치) | Pixel 7 389/450 ≤ 839 → 299/360 ≤ 360 → 334/395 ≤ 839, iPad 877/939 ≤ 1080 → 749/810 ≤ 810 → 738/800 ≤ 1080. 수정 전 첫 실행: iPad 가로 888/949 > 810 실패(§6) | 통과(에뮬레이션) | emulation |
| A11Y-touch-target | S4 4프로필 × 5화면 + S1 두 사람 화면 2개 + S7 3기기 × 두 방 + 도록 | 보이는 조작 요소 사각형 | 44×44 미달 0, 예외 0 | 통과(에뮬레이션) | emulation |
| A11Y-color-independent | Chromium 158 데스크톱 | S6 화면 8곳 + S1·S2 3곳, 해석 상태 4종 | 배지 115개·tone 153개 모두 기호/글자, 연결·심사·부정문(≠)·읽은 칸 부족(△)·사전에 없음(?)·빚·상대 접속 상태 글자 표시 | 통과 | automated-test |
| A11Y-lobby-errors | Chromium 158, Pixel 7 에뮬 | 짧은 코드 `AB`, 없는 코드 `ZZZZZ` | 한국어 문장, `role=alert`, `aria-invalid`, 첫 화면 안 | 통과 | automated-test |
| E2E-two-player-ch1 | Chromium 158, 과거 Pixel 7 · 미래 iPad 컨텍스트 2개 | S1 A·B | 두 경로 모두 UI 조작만으로 1장 관문 → 2장 빚 회수, 결과 문장 서로 다름 | 통과 | automated-test |
| E2E-practice-catalog | Chromium 158, iPad 에뮬 | S2 | 연습 안내 trace → complete, 안내 버튼으로 교대 2회, 도록 인쇄 1회·HTML/JSON 내용 확인, `catalog-back` 왕복 | 통과 | automated-test |
| E2E-resume | Chromium 158, Pixel 7·iPad 에뮬 | S3 + S1 A-11 + S7 이어하기 6회 | 같은 좌석 최신 뷰, 방 코드만으로 좌석 탈취 거절, 확정 직후 재접속 중복 없음, 봇이 앉았던 좌석을 저장된 표로 이어받음 | 통과 | automated-test |
| E2E-info-separation | S1 A·B 프레임 | 좌석별 받은 뷰 키 검사 + 인물 정보 + claimNonce 원문 | 금지 키 0, 미래 프레임 인물 정보 0, claimNonce 원문 0 | 통과 | automated-test |
| E2E-rotation | Chromium 158, Pixel 7·iPad 에뮬, `setViewportSize` | S4 회전 | 이동 버튼 초점·미래 작성(원문·제목·인용·DOM·초점)·과거 `<dialog>` 모두 보존. 6차 통합: 초점 이동 버튼이 세 시점 모두 화면 안(A11Y-rotate-reveal) | 통과(에뮬레이션) | emulation |
| E2E-ch3 | Chromium 158, S7 (360×740·390×844 에뮬 + 데스크톱 1280) | 3장 관문 버튼(◎ 공명·◇ 반사 라벨) 측정 → 관문 tap/click → 도록 | 낱말 중간 줄바꿈 0, 넘침 0, 터치 ≥44, 라벨 2줄(데스크톱 비활성 ◇ 3줄), 관문 통과 → 도록 3도판·마지막 면 청동판 시설·맺음말 | 통과(에뮬레이션) | emulation |
| E2E-ch3-tense | S7 도록 + 준비 봇의 3장 시험 사건 | 3장 사건 문장 | 마지막 신호 `울렸다`/`던졌다`, 현재형 마디 0 (3차 엔진: `울린다`/`던진다` 로 실패, §7) | 통과 | automated-test |
| E2E-sparse-status | Chromium 158 데스크톱(S6) | `광부들은 정오의 해를 한 조각 잘라 틈에 넣었다` | `data-parse-kind="sparse"`, `△ 읽은 뜻이 모자람`, `사전에 없는 표현` 동시 표시 없음 (3차 빌드: `? 사전에 없는 표현`) | 통과 | automated-test |
| E2E-neg-contraction | 같음 | `새장에 어둠을 담진 않았다` | `≠ 부정문`, 후보 줄 없음 (3차 빌드: 후보 1줄) | 통과 | automated-test |
| E2E-favicon | 전체 Chrome 158 실행 파일(헤드리스) S1~S7 + 헤드리스 셸 S4 4프로필 | `<head>` 아이콘 링크, 콘솔·HTTP `/favicon.ico` 404 | data: SVG 링크 1개(150×150 으로 그려짐), 404 0건 (3차 빌드 + 전체 Chrome: S1 에서 404 1건) | 해결 확인 | automated-test |
| E2E-land1 | S4 Pixel 7 가로·iPad 가로 | 연습 과거 탐색 첫 행동 버튼 | 0.80화면(≤1.2)·0.90화면(≤1.0) (4차 1.11·0.90, 3차 2.29·1.22) | 해결 유지 | emulation |
| E2E-land-fit (5차 결정 7) | S4 Pixel 7 가로 863×360 + 같은 컨텍스트 뷰포트만 844×390 | 연습 과거 탐색 첫 행동 버튼 아래 끝 | 332 ≤ 360 · 332 ≤ 390 (4차 443 > 360, 3차 868 > 360) | 해결 확인 — `[LAND-FIT]` 회귀 점검(`error`) 2개 | emulation |
| E2E-1 화면 전환 스크롤 | S4 4프로필 + S7 도록 | 로비 → 과거, 관문 → 도록 | scrollY 0 / 0 | 해결 유지 | emulation |
| E2E-2 초점 유실 | S5 | 키보드 명령 9개 | body 로 빠짐 0 | 해결 유지 | automated-test |
| E2E-3 초점 가림 | S5 | 초점 정지 19곳 | 가림 0, scroll-padding 76px | 해결 유지 | automated-test |
| E2E-4 tick 표기 | S1(iPad)·S5(데스크톱) 미래 화면 | 화면 글자 검사 | `tick` 0, `시각 N` 15곳·있음 | 해결 유지 | automated-test |
| E2E-5 낱말 중간 줄바꿈 | S4 4프로필 × 5화면(버튼 260개) + S5 1280 과거(11개) + S7 3기기(관문 버튼 18번·화면 버튼 69번·도록 10번) | 글자별 줄 위치 | 0곳 | 해결 유지 | emulation |
| E2E-6 이어하기 위치 | S3 Pixel 7 세로 | 저장된 좌석이 있는 로비 | 120px = 0.14화면 | 해결 유지 | emulation |
| E2E-7 가로 휴대폰 상단 막대 | S4 Pixel 7 가로 863×360 | 상단 막대 위치·스크롤 | static 53px, 내리면 사라짐 | 해결 유지 | emulation |
| E2E-narrow-first-action | S1 Pixel 7 세로 2인 | 과거 탐색 첫 화면 | 0.51화면, 행동이 지도보다 먼저 | 통과 | emulation |

## 5. 실기기 · 에뮬레이션 · 미검증 구분

| 대상 | 상태 | 근거 |
|---|---|---|
| Android Chrome **실기기** | 미검증 | 이 환경에 기기 없음 |
| iPad·iPhone Safari **실기기** | 미검증 | 이 환경에 기기 없음 |
| WebKit(Safari) **엔진** | 미검증 | Playwright WebKit 미설치(설치 금지) |
| Android Chrome 크기·DPR·터치·UA (412×839·863×360·360×740) | 에뮬레이션 통과(5차: 가로 휴대폰 첫 행동 버튼 경고 해소) | S4 M-android-*, S7 M-phone-360 (엔진은 데스크톱 Chromium 158 이라 실제 Chrome 153 모바일과 다를 수 있음) |
| iPad·iPhone 크기·DPR·터치·UA (810×1080·1080×810·390×844) | 에뮬레이션 통과 | S4 M-ipad-*, S7 M-phone-390 (엔진은 Chromium) |
| 3장 관문 긴 버튼·도록 마지막 면 | 에뮬레이션 통과 | S7 (준비는 WS 봇, 관문·도록은 브라우저 조작). 1·2장을 화면으로 이어서 하는 3장 전체 화면 흐름은 S1(1·2장)과 S7(3장)로 나눠 본다 |
| 회전 중 상태·초점 유지(이동 버튼·빠른 이동·작성 칸·확인 대화), 회전 뒤 초점 이동 버튼이 화면 안(6차 통합 `[D7-ROTATE-REVEAL]` — 배치가 바뀌는 Pixel 7 회전과 배치가 그대로인 iPad 회전) | 에뮬레이션 통과 | `setViewportSize` 로 뷰포트만 바꿈. 실제 방향 전환 이벤트·주소창 높이 변화·Safari 의 회전 재배치는 미검증. 390×844↔844×390 은 Pixel 7 컨텍스트에서 크기만 바꾼 것(iPhone UA·DPR 아님) |
| `/favicon.ico` 요청 | 전체 Chrome 헤드리스로 확인 | 실기기 브라우저(탭 아이콘·홈 화면 추가)는 미검증 |
| 가상 키보드가 화면을 가릴 때 배치, 핀치 줌, 실제 손가락 크기·제스처 | 미검증 | 에뮬레이션으로 재현 불가 |
| 실제 인쇄 미리보기·종이 쪽 나눔 | 미검증 | `window.print` 호출과 print 매체 CSS(도구 막대 숨김)만 확인 |
| 네트워크 끊김 → 자동 재연결·입장 재시도(RR-13) | 미검증(E2E) | 서버·클라이언트 단위 테스트 범위. E2E 는 `claimNonce` 형식·비공개와 페이지 닫기 → '이어하기'만 시험 |
| 방이 사라진 뒤 안내(`✕ 방 사라짐`) | 미검증(E2E) | 서버 재시작이 필요해 이 E2E 에 넣지 않음. 클라이언트 테스트(session-errors)로 확인됨 |
| 사람 대상 재미·균형(C6) | 자동 테스트 대상 아님 | `docs/PLAYTEST.md` 로 인계 |

### 사람이 실기기에서 볼 점검 목록 (인계)

iPad(Safari)와 Android Chrome 휴대폰 각각에서, 두 기기로 한 방에 들어가 끝까지(3장 도록) 해 본다.

1. **`<dialog>` 확인 대화** — 과거 시험 단계에서 `되감기` → 대화가 화면 가운데 뜨고 뒤 화면이 눌리지 않는지, Esc(외장 키보드)·`취소`로 닫히고 초점이 `되감기` 버튼으로 돌아오는지. iPad Safari 의 `showModal` 동작.
2. **`100dvh`·주소창** — 휴대폰 세로에서 스크롤할 때 주소창이 줄었다 늘었다 해도 상단 막대·토스트·연결 배너가 겹치거나 튀지 않는지. 가로(높이 360 안팎)에서 상단 막대가 따라 내려오지 않는지.
3. **가상 키보드 가림** — 미래 `과거형 문장`·`전시 제목` 입력 중 키보드가 `저장하고 심사 받기`·실시간 해석을 가리는지, 로비 방 코드 입력 중 `들어가기`가 가려지는지.
4. **입력 확대** — iPad Safari 에서 입력 칸에 초점이 갈 때 화면이 확대되지 않는지(에뮬레이션 측정은 모든 입력 글꼴 ≥16px).
5. **회전 중 상태·초점 유지** — 문장·제목을 쓰고 인용을 체크한 채 기기를 돌렸다 되돌려 값·인용·초점이 남는지. 외장 키보드로 과거 이동 버튼에 초점을 둔 채 돌려 초점이 같은 버튼에 남고 그 버튼이 화면 안에 보이는지(6차 D7 — 휴대폰과 iPad 처럼 돌려도 배치가 그대로인 기기 모두), `바로 가기` 링크에 초점을 둔 채 가로로 돌리면 초점이 화면 제목으로 가는지(빠른 이동은 가로에서 사라짐). 휴대폰 가로에서 첫 행동 버튼이 스크롤 없이 첫 화면 안에 보이는지 — 에뮬레이션은 863×360·844×390 에서 버튼 아래 끝이 332px(0.92·0.85화면)로 여유가 28~58px 뿐이고, 실제 기기는 주소창·도구 막대가 화면 높이를 더 줄일 수 있다(LAND-FIT).
6. **인쇄 미리보기** — 도록 `⎙ 인쇄` → 미리보기에서 도구 막대·연습 안내·토스트가 빠지고 도판이 쪽 중간에서 잘리지 않는지, 저장한 HTML 을 다른 기기에서 열어 같은 내용인지.
7. **터치** — 지도 칸·이동 버튼·면 바로 가기·증거 체크박스를 실제 손가락으로 눌러 잘못 눌림이 없는지. `바로 가기` 링크가 해당 패널로 부드럽게 내려가는지.
8. **3장 긴 버튼** — 관문 선택지(`◎ 청동판을 울려 …` / `◇ 청동판으로 빛을 던져 북쪽 기둥으로 마지막 신호 내기`)가 실제 휴대폰 글꼴(삼성·iOS 한글 글꼴)에서도 낱말 중간에서 끊기지 않고 2줄 안팎인지(에뮬레이션은 이 환경의 글꼴로만 잼).
9. **탭 아이콘** — 브라우저 탭·홈 화면 추가에서 등잔 빛 새장 아이콘이 보이고, 서버 로그에 `/favicon.ico` 404 가 없는지.

## 6. 알려진 문제 · 관찰 (5차 실행 기준)

| ID | 심각도 | 위치 | 재현 | 상태 |
|---|---|---|---|---|
| LAND-1 가로 화면 첫 행동 위치 | minor(관찰) | `apps/client/src/screens/past/layout.ts` `PAST_SLOT_ORDER.wideShort`, `past.css` `.past[data-layout='wideShort']`, `tutorial/guideLayout.ts` | 3차: Pixel 7 가로 2.29화면, iPad 가로 1.22화면. 4차: 1.11·0.90화면, Pixel 7 가로 버튼 아래 끝 443px > 360px(`warn` 1건) | **해결 확인(5차 결정 7 목표 달성)** — Pixel 7 가로 863×360 288~332px(0.80화면), 뷰포트만 844×390 288~332px(0.74화면): 두 크기 모두 버튼 전체가 첫 화면 안. S4 `[LAND-FIT]` `error` 2개·`[LAND-1]` `error` 2개 통과, 경고 0. iPad 가로 0.90화면 그대로 |
| FAV-1 파비콘 404 | cosmetic | `apps/client/index.html` 등 `<head>` | 3차: 전체 Chrome 실행 파일로 첫 페이지가 `/favicon.ico` 를 요청해 404 + 콘솔 오류 1줄 | **해결 확인** — data: SVG 아이콘 링크(외부 파일 없음, 150×150 으로 그려짐). 전체 Chrome(`E2E_CHROMIUM_PATH`)으로 S1~S7 `[FAV-1]` 점검 모두 통과(404 0건). 같은 조건에서 3차 빌드는 S1 에서 404 1건으로 실패(§7). 헤드리스 셸은 원래 요청하지 않아 기본 실행에서는 `[FAV-1] 아이콘 링크` 점검이 실질 검사다 |
| E2E-ch3 3장 긴 버튼 미측정 | 검증 공백 | E2E 범위 | 3차: E2E 는 1·2장까지만 진행 — 3장 관문 선택지 줄바꿈·도록 마지막 면 미측정 | **해결(측정함)** — S7 신설. 360×740·390×844·1280 에서 두 라벨 모두 낱말 중간 줄바꿈 0·넘침 0·터치 ≥44, 휴대폰 라벨 2줄. 3차 클라이언트로 같은 S7 을 돌려도 통과 — 측정 공백이었을 뿐 결함은 아니었다 |
| 3장 사건 시제 | cosmetic | `packages/game-cage/src/content/chapters.ts` `FINAL_SIGNAL_TEXT` | 3차: 도록 3장 사건 `청동판을 신호대에 매달아 울린다` / `청동판으로 노을빛을 던진다`(현재형) | **해결 확인** — `울렸다` / `던졌다`. S7 `[TENSE]` 점검 통과. 3차 서버·클라이언트로 S7 을 돌리면 이 두 점검만 실패(§7) |
| R3-CLIENT-ROTATE-MOVE-FOCUS | minor(a11y) | `apps/client/src/ui/keepFocus.ts` | 3차: 휴대폰 세로에서 이동 버튼에 초점 → 가로 → 세로 뒤 초점이 body | **해결 확인** — S4 Pixel 7·iPad 세로에서 같은 `past-move-furnace`. 3차 빌드: Pixel 7 에서 body(§7) |
| R4-CLIENT-JUMPNAV-ROTATE-FOCUS (빠른 이동 회전 초점) | minor(a11y) | `apps/client/src/ui/JumpNav.tsx`(`data-focus-fallback`)·`ui/keepFocus.ts` | 4차 후속 지적: 좁은 배치 전용 빠른 이동 링크에 초점을 둔 채 가로로 돌리면 링크가 사라져 초점이 body | **해결 확인(5차 E2E 회귀 점검 신설, 결정 9)** — S4 `[JUMP-ROTATE]` 4개(과거·미래 × 412×839↔863×360·390×844↔844×390): 가로에서 `#past-chapter-title`/`#fx-chapter-title`, 세로 복귀 뒤에도 같은 제목. 3차 빌드로 같은 S4 를 돌리면 4개 모두 가로·세로 복귀 body 로 실패(§7) |
| D7-SAME-LAYOUT-ROTATE (6차 팀장 통합 — `[D7-ROTATE-REVEAL]` 첫 실행이 찾음) | minor(a11y) | `apps/client/src/ui/keepFocus.ts`(`FocusSight.shownBeforeResize`, `watchSight` 의 `settled`) | 첫 실행(`--ports 8901-8909`): M-ipad-portrait 810×1080 → 1080×810 은 두 방향 모두 넓은 배치(`is-wide`)라 배치 값이 바뀌지 않아 `useKeepFocusAcross` 의 D7 스크롤이 돌지 않았고, 초점 이동 버튼이 세로 877/939 ≤ 1080 → 가로 888/949 > 810 으로 화면 밖에 남음 — 6/7, 점검 274/275 | **해결 확인** — 창 크기 변화가 가라앉은 뒤(`SIGHT_SETTLE_MS` 500 + 50ms) 크기가 바뀌기 전 화면 안이던 초점 요소가 지금 화면 밖이면 보이게 스크롤. 재실행(`--ports 8911-8919`) iPad 가로 749/810 ≤ 810, 7/7·275/275. 회귀 테스트 `test/regression/wave6.final.test.ts` D7-SAME-LAYOUT-ROTATE 6개 |
| R3-CLIENT-SPARSE-STATUS | minor | `apps/client/src/screens/future/statusText.ts` | 3차: 읽은 칸 부족 문장이 `? 사전에 없는 표현` 으로 보이고 메모는 '읽은 것은 ‘넣었다’…' 라 서로 어긋남 | **해결 확인** — `△ 읽은 뜻이 모자람`(`data-parse-kind="sparse"`), `사전에 없는 표현` 동시 표시 없음 |
| R3-PARSER-NEG-CONTRACTION (화면) | minor | 파서 | 3차: `새장에 어둠을 담진 않았다` 가 후보 1개 | **해결 확인(화면)** — `≠ 부정문`, 후보 줄 없음 |
| 데스크톱 3장 비활성 관문 버튼 높이 | 관찰 | `past.css` 넓은 배치 행동 열(257px) | 1280×800 에서 `◇ 청동판으로 빛을 던져 동쪽 기둥으로 …` 비활성 버튼이 라벨 3줄 + 이유 2줄 = 116px | 보고만(결함 아님 — 줄바꿈·넘침 없음). 휴대폰(298·328px)보다 데스크톱 행동 열이 좁다 |
| BUG-presence-stale · E2E-1~7 · Q-1 | — | — | 2·3차 | 해결 유지(회귀 점검 통과) |

## 7. 예전 빌드와 비교 — 새 점검이 결함을 잡는가

4차에 넣은 회귀 점검이 실제로 결함을 잡는지, 같은 하네스로 **3차 커밋 28bd9ab** 를 돌려 보았다(`git archive 28bd9ab apps/client apps/server packages` → scratchpad 에서 클라이언트 빌드).

- (가) **3차 클라이언트 + 작업 트리 서버**, 전체 Chrome 실행 파일(`E2E_CHROMIUM_PATH=… node e2e/run.mjs --dist <28bd9ab 빌드>`):

| 시나리오 | 28bd9ab 클라이언트 | 작업 트리(4차) |
|---|---|---|
| S1 | 실패 29/30 — `[FAV-1]` 콘솔 `Failed to load resource … 404 [/favicon.ico]` 1건 | 30/30 |
| S2·S3·S5 | 통과 6/6·14/14·27/27 | 같음 |
| S4 | 실패 96/103 — `[FAV-1] 아이콘 링크 0개` ×4, `[R3-CLIENT-ROTATE-MOVE-FOCUS]` Pixel 7 `past-move-furnace → body → body`, `[LAND-1]` Pixel 7 가로 2.29화면·iPad 가로 1.22화면 | 103/103 |
| S6 | 실패 28/31 — `[NEG-CONTRACTION]` 상태 줄 없음·후보 1줄, `[R3-CLIENT-SPARSE-STATUS]` `? 사전에 없는 표현`(+ 보존 안내 `사전이 이 문장의 뜻을 모릅니다`) ×2 (첫 비교에서는 이 단계가 기대 상태를 기다리다 멈춰, 해석 상태 점검을 멈추지 않는 꼴로 고친 뒤 헤드리스 셸로 S6 만 다시 돌린 숫자) | 31/31 |
| S7 | 통과 56/56(관문 버튼은 3차 클라이언트도 줄바꿈·넘침 없음) | 56/56 |

- (나) **3차 서버 + 3차 클라이언트**로 S7 만: `[TENSE]` 두 점검만 실패 — 도록 3장 사건 `청동판을 신호대에 매달아 울린다(…)`, `청동판으로 노을빛을 던진다(…)`. 나머지 54개 통과.

### 5차 — 새 S4 점검(`[JUMP-ROTATE]`·`[LAND-FIT]`)을 예전 클라이언트로

5차 S4(단계 50·점검 109)를 작업 트리 서버 + 예전 클라이언트 빌드로 돌렸다(헤드리스 셸, `node e2e/run.mjs --only S4 --ports 8831-8839 --dist <빌드>`). 예전 빌드는 scratchpad 에서 `git archive <커밋> apps/client packages package.json tsconfig.json` 를 풀고 저장소 `node_modules` 를 링크해 같은 `vite build` 로 만들었다(28bd9ab 빌드는 4차 비교 때 만든 것을 다시 씀).

| 클라이언트 | S4 | 실패한 점검 |
|---|---|---|
| 28bd9ab(3차) | 실패 — 단계 50/50, 점검 96/109, warn 실패 1 | `[FAV-1] 아이콘 링크 0개` ×4, `[R3-CLIENT-ROTATE-MOVE-FOCUS]`(가로·세로 복귀 body), **`[JUMP-ROTATE]` ×4**(과거·미래 × 두 쌍 모두 가로 body → 세로 복귀 body, 빠른 이동에 `data-focus-fallback` 없음), **`[LAND-FIT]` ×2**(863×360·844×390 모두 첫 행동 버튼 824~868px), `[LAND-1]` ×2(2.29·1.22화면). warn: iPad 가로 '[새 배치]' 990~1034px > 810 |
| c227de2(4차 커밋) | 실패 — 단계 50/50, 점검 107/109 | **`[LAND-FIT]` ×2만** — 863×360·844×390 모두 첫 행동 버튼 399~443px(bottom 443 > 360·390, 1.11·1.02화면). `[JUMP-ROTATE]` 4개는 통과(4차 후속 수정 `data-focus-fallback` 이 들어 있음) |
| 작업 트리(5차) | 통과 — 50/50, 109/109 | 없음 |

즉 `[JUMP-ROTATE]` 는 빠른 이동 대체 초점이 없는 빌드(3차)를, `[LAND-FIT]` 는 5차 낮은 배치 수정 전 빌드(3·4차)를 잡는다. c227de2 의 399~443px 는 client5 가 보고한 '전' 값(863×360·844×390 모두 399/443)과 같다.

### 6차 팀장 통합 — 새 점검 `[D7-ROTATE-REVEAL]` 이 수정 전 작업 트리에서 결함을 잡음

따로 예전 빌드를 만들지 않았다. 점검을 넣은 뒤 첫 실행(`npm run e2e -- --ports 8901-8909`, 헤드리스 셸, 그때의 작업 트리 — 6차 최종 수정 fix6 까지 들어간 클라이언트)이 곧 '수정 전' 비교다.

| 클라이언트 | 전체 | 실패한 점검 |
|---|---|---|
| 6차 작업 트리(팀장 통합 수정 전) | 실패 — 6/7 시나리오, 점검 274/275 | **`[D7-ROTATE-REVEAL]` M-ipad-portrait 1개** — 세로 877/939 ≤ 1080 → 가로 888/949 > 810(화면 밖). 810×1080 ↔ 1080×810 은 두 방향 모두 넓은 배치라 배치 값이 바뀌지 않아 `useKeepFocusAcross` 의 D7 스크롤이 돌지 않았다. M-android-portrait(배치가 바뀌는 회전)는 통과 |
| 작업 트리(팀장 통합 수정 뒤 — `keepFocus.ts` `shownBeforeResize`·`settled`) | 통과 — 7/7, 142/142, 275/275 | 없음 |

즉 `[D7-ROTATE-REVEAL]` 는 배치 전환 경로만 보이게 하던 6차 최종 클라이언트를 잡는다. 999cbce(5차) 빌드로는 돌리지 않았다.

## 8. 다른 작업자가 화면을 바꿀 때

- testid 가 바뀌어도 역할·글자 대체로 대부분 계속 돈다. 대체로도 못 찾으면 그 단계가 `찾지 못함: <무엇> (시도: testid, role…)` 로 실패하고 `e2e/out/screens/S?-FAIL-*.png` 가 남는다. report.json `selectors.fallbackCount` 가 0 이 아니면 testid 가 바뀐 곳이 있다는 뜻이다.
- 버튼 글자(접근성 이름)를 바꿀 때는 `e2e/lib/flows.mjs` 의 대체 정규식(예: `/저장하고 심사 받기/`, `/제출 — 과거에게 기능 부여/`, `/면 바로 가기/`, `'새 논문으로 시작'`, `/인용 모두 해제/`)과 면 이름 → id 표 `FACE_ID` 를 함께 고친다.
- E2E 가 기대는 표시: 과거 `.past-grid > .past-slot-*`(칸 순서)·`.past-grid.is-wide/.is-short`, `#past-actions .pa-btn`·`.pa-btn-text`·`.pa-btn-reason`, `[data-testid=past-here] .feat-sym`, `.past-intro`, `.past-head-badges`, 미래 `.fx-chips`, `#fx-composer`, `.fx-evidence input[type=checkbox]`, `.fx-ev-group-title`, `[data-parse-kind]`(화면에 하나)·`.fx-parse-count`·`.fx-parse-notes li`, `[data-testid=future-preserve]`, `[data-testid=future-review-optional]`, `.fx-review`, `.fx-verdict-main`, 도록 `.cat-entry`·`.cat-plate`·`h3.cat-h`('사용 시설'·'그날의 사건')·`.cat-last`·`.cat-route li`·`.cat-closing`, 로비 `.lobby-field-error`·`#lobby-code-err`·`[data-testid=lobby-error]`·`[data-testid=lobby-tickets]`, 공통 `.topbar`, `dialog[open]`·`[data-testid=confirm-cancel]`, `<head> link[rel~=icon]`, 빠른 이동 `[data-testid=past-jump|future-jump] a`·`data-focus-fallback` 과 화면 제목 `h1#past-chapter-title`·`h1#fx-chapter-title`(S4 `[JUMP-ROTATE]` — 제목 id 를 바꾸면 `e2e/scenarios/s4-devices.mjs` 의 `JUMP_NAV` 를 함께 고친다).
- `[D7-ROTATE-REVEAL]`(S4 `focusSight`)은 클라이언트가 창 크기 변화가 가라앉은 뒤(`apps/client/src/ui/keepFocus.ts` `SIGHT_SETTLE_MS` 500 + 50ms) 보이게 한다는 시간에 기대어 회전 뒤 800ms 부터 잰다 — `SIGHT_SETTLE_MS` 를 늘리면 `focusSight` 의 첫 대기(400ms)도 함께 늘린다.
- 로비 좌석 표 저장 키(`cage-scholars:tickets:v1`, `{gameId, roomId, roomCode, seatId, reconnectKey}` 배열)를 바꾸면 S7 의 이어받기가 깨진다 — `e2e/scenarios/s7-garden.mjs` 의 `TICKETS_KEY` 를 함께 고친다.
- 3장 관문·마지막 신호 문구(`FINAL_SIGNAL_TEXT`)를 바꾸면 S7 의 `FINAL` 표(기호·choice·action·facility·diary)를 함께 고친다 — 일부러 상수를 가져오지 않고 글자를 적어 두어, 문구가 바뀌면 E2E 가 알린다.
