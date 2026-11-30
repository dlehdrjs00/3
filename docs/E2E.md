# 브라우저 E2E · 모바일 에뮬레이션 점검

> `npm run e2e` (= `node e2e/run.mjs`)의 준비·실행 방법과 마지막 실행 결과를 적는다. 원자료는 실행할 때마다 다시 써지는 `e2e/out/report.json`(git 제외)이다.
> 이 문서의 표는 **2026-11-30 3차 실행 결과**(11:07 UTC, 종료 코드 0)를 옮긴 것이다. 다시 실행해 숫자가 달라지면 report.json 을 기준으로 고친다.
> 모든 결과는 **헤드리스 Chromium 에뮬레이션**이다. 실기기·WebKit(Safari) 엔진은 검증하지 않았다(§5).

## 1. 준비와 실행

### 준비 — Playwright

이 저장소는 `playwright` 를 `package.json` 에 넣지 않는다(브라우저 내려받기와 설치 크기 때문). `e2e/run.mjs` 는 `playwright` → `playwright-core` 순서로 찾는다. 둘 다 없으면 아래 안내를 한국어로 보이고 **종료 코드 2** 로 끝난다(빌드·서버를 띄우기 전).

| 상황 | 할 일 |
|---|---|
| 처음 설치 | `npm i -D playwright@1.63.0 && npx playwright install chromium` (1.63.0 = 이 문서의 결과를 낸 판) |
| 전역에 이미 설치됨 | `NODE_PATH="$(npm root -g)" npm run e2e` |
| 브라우저가 다른 폴더에 미리 깔림(설치 금지 환경) | 내려받지 말고 위치만 알린다: `PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers npm run e2e` |
| chrome 실행 파일을 직접 지정 | `E2E_CHROMIUM_PATH=/경로/chrome npm run e2e` (또는 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`) |

- 이 문서의 실행 환경은 전역 `NODE_PATH`(`/usr/local/lib/node_modules_global`)로 `playwright` 를, `PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers` 로 브라우저를 찾았다. **여기서 `npx playwright install` 을 돌리면 안 된다**(다른 폴더에 받아 기존 브라우저를 못 찾게 된다).
- 실행 파일 경로가 틀리거나 브라우저를 띄우지 못하면, 기대한 실행 파일 경로와 `PLAYWRIGHT_BROWSERS_PATH` 값을 보이고 종료 코드 2 로 끝난다.
- 확인한 실패 경로(2026-11-30): `NODE_PATH=` 로 비우면 '찾지 못했다 + 준비 방법 3가지' 후 exit 2. `E2E_CHROMIUM_PATH=/nonexistent/chrome` 은 exit 2. 빈 폴더를 `PLAYWRIGHT_BROWSERS_PATH` 로 주면 'Executable doesn't exist …' + 안내 후 exit 2. `E2E_CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome`(헤드리스 셸이 아닌 전체 Chrome)은 정상 실행(§6 FAV-1).

### 실행

```bash
npm run e2e                          # 전용 빌드 → 방 서버(자식 프로세스) → S1~S6 → 서버 종료 → 보고서
node e2e/run.mjs --skip-build        # e2e/out/dist 를 다시 쓰지 않고 실행(이미 빌드했을 때)
node e2e/run.mjs --dist <폴더>       # 빌드하지 않고 이미 만든 다른 클라이언트 빌드로 실행(예전 빌드와 비교, §7)
node e2e/run.mjs --only S1,S4        # 일부 시나리오만
node e2e/run.mjs --quiet             # 단계 로그 줄이기
node e2e/run.mjs --help              # 사용법
```

종료 코드: **0** 모두 통과 · **1** 시나리오 실패(또는 빌드·서버 실패, 빈 포트 없음) · **2** 환경 준비 안 됨(playwright·브라우저 없음).

순서:

1. **전용 빌드** — `vite build --config apps/client/vite.config.ts --outDir <저장소>/e2e/out/dist --emptyOutDir`. `apps/client/dist` 는 건드리지 않는다. (vite 설정의 `root` 가 `apps/client` 라서 상대 `outDir` 은 `apps/client` 기준이 된다 → 절대 경로로 넘긴다.)
2. **방 서버** — `CAGE_PORT=<8811~8819 중 빈 포트> CAGE_HOST=127.0.0.1 CAGE_DB=:memory: CAGE_STATIC=e2e/out/dist tsx apps/server/src/main.ts` 를 자식 프로세스(별도 프로세스 그룹)로 띄우고 `/healthz` 가 200 이 될 때까지 기다린다. 끝나면 그룹 전체에 SIGTERM(5초 뒤 SIGKILL). E2E 프로세스가 중간에 죽어도 `exit`·신호 처리기가 서버를 끈다.
3. **시나리오** — Playwright Chromium 하나를 띄우고 시나리오마다 새 브라우저 컨텍스트를 만든다(컨텍스트 = 기기 하나, localStorage 분리).
4. **산출물** — `e2e/out/report.json`(시나리오별 단계·점검·측정값, `summary.counts` 에 등급별 합계), `e2e/out/screens/*.png`(실패 단계는 `FAIL-*`), `e2e/out/downloads/`(도록 HTML/JSON), `e2e/out/build.log`, `e2e/out/server.log`.

전체 소요: 약 57초(빌드 0.7초 + 시나리오 약 55초).

### 파일

```
e2e/run.mjs                       진입점(Playwright 찾기·안내, 빌드·서버·시나리오·보고서·종료 코드)
e2e/lib/proc.mjs                  전용 빌드, 빈 포트 고르기, 서버 자식 프로세스 시작·종료
e2e/lib/helpers.mjs               기록기(Scenario), 콘솔·페이지 오류·HTTP 오류·WebSocket 프레임 감시, 견고한 셀렉터,
                                  넘침·터치 목표·초점 링·배지 점검, 3차 재측정(낱말 중간 줄바꿈·상단 막대·첫 행동 버튼·tick 표기)
e2e/lib/flows.mjs                 화면 조작 흐름(로비·과거·미래·1장 묶음) — 버튼·입력만 쓰고 서버 영수증(committed)까지 확인
e2e/scenarios/s1-two-player.mjs   S1 두 사람 실플레이(어둠 경로 + 빛새 경로)
e2e/scenarios/s2-practice-catalog.mjs  S2 1인 연습(연습 안내) → 도록(인쇄·HTML/JSON 저장)
e2e/scenarios/s3-resume.mjs       S3 재접속(이어하기) + 로비 오류 문구
e2e/scenarios/s4-devices.mjs      S4 기기 매트릭스(Pixel 7·iPad gen 7 × 세로·가로) + 회전 상태 유지
e2e/scenarios/s5-keyboard.mjs     S5 키보드 전용
e2e/scenarios/s6-color.mjs        S6 색 비의존 + 심사서·해석 상태 표시
```

### 판정 규칙

- **단계(step)** 가 실패하면 그 시나리오는 멈추고 `fail`. 실패 단계의 스크린숏을 남긴다.
- **점검(check)** 은 세 등급: `error`(실패로 집계), `warn`(관찰만 — 종료 코드에 넣지 않음), `known`(이미 보고한 제품 버그 — 버그 ID 를 달고 기록만). 3차 실행에서 `known` 은 0개다(2차의 BUG-presence-stale 이 고쳐져 `error` 점검으로 올렸다).
- 2차에서 경고였던 관찰(E2E-1~7)은 해결이 확인되어 **회귀 점검(`error`)** 으로 올렸다. 점검 이름 앞에 `[E2E-n]` 을 붙인다.
- 명령을 보내는 모든 조작은 화면 변화가 아니라 **그 좌석 소켓이 받은 영수증**(`{t:'receipt', receipt.status:'committed'}`)으로 확인한다.
- 부드러운 스크롤(`scrollIntoView({behavior:'smooth'})`)을 쓰는 곳(로비 오류 끌어오기, 바로 가기 링크)은 위치가 100ms 간격으로 세 번 같아질 때까지 기다린 뒤 잰다.

### 셀렉터 정책

`data-testid` 를 먼저 찾고, 없거나 바뀌면 **역할·접근성 이름(글자)** 으로 대체한다(`e2e/lib/helpers.mjs` 의 `pick`). 어떤 전략으로 찾았는지는 report.json `selectors.byStrategy` 에 남는다.
3차 실행: 조회 306번, **대체(fallback) 0번**. testid 가 있는 곳은 모두 testid 로 찾았다 — `room-code`, `seat-switch-past|future`, `future-screen`, `future-part-<부위 이름>`, `catalog`, `catalog-print`, `catalog-save-html|json`, `catalog-reopen`, `lobby-*`, `past-*`, `tut-guide`·`tut-now`·`tut-switch`, `past-jump`, `future-review-optional`, `conn-banner`, `[data-parse-kind]`.
testid 가 없어 처음부터 역할·CSS 로 찾는 곳(대체 아님): 면 바로 가기 `group "면 바로 가기" > button`, `textbox "과거형 문장"`·`"전시 제목"`, `region "실시간 해석"`, `region "≡ 증거 보드"`, `button "저장하고 심사 받기"`, `button "제출 — 과거에게 기능 부여"`, 판정 `.fx-verdict-main`, 미래 `button "다음 장으로"`, 전시실 `tab`, 도록 `button "◀ 게임 화면으로"`, 빚 `.past-debts`.

## 2. 환경

| 항목 | 값 |
|---|---|
| OS | Linux 6.18.44-fc-v880 (linux/x64), 헤드리스 |
| Node | v22.23.5 |
| Playwright | 1.63.0 (`/opt/node-tools/node_modules/playwright`, 전역 `NODE_PATH` 로 찾음) |
| 브라우저 엔진 | Chromium 158.0.8127.36 (Playwright 내장, `PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers`, 헤드리스 모드 = chromium_headless_shell-1243) |
| WebKit | **설치 안 됨** → iPad Safari 엔진 동작은 미검증 |
| 방 서버 | `apps/server/src/main.ts`, 127.0.0.1:8811, `CAGE_DB=:memory:`, 정적 파일 `e2e/out/dist` |
| 로케일 | `ko-KR` |
| 클라이언트 | 작업 트리(기준 커밋 891a5cb + 3차 규칙·파서·방 서버·클라이언트 수정, 커밋 전) |

### 에뮬레이션 프로필 (Playwright `devices`, 엔진은 모두 Chromium)

| 검수 ID | 프로필 | 뷰포트(CSS px) | DPR | isMobile / hasTouch | User-Agent | 프로필 기본 엔진 |
|---|---|---|---|---|---|---|
| M-android-portrait | `Pixel 7` | 412×839 | 2.625 | ✓ / ✓ | `Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.8010.12 Mobile Safari/537.36` | chromium |
| M-android-landscape | `Pixel 7 landscape` | 863×360 | 2.625 | ✓ / ✓ | (위와 같음) | chromium |
| M-ipad-portrait | `iPad (gen 7)` | 810×1080 | 2 | ✓ / ✓ | `Mozilla/5.0 (iPad; CPU OS 12_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6 Mobile/15E148 Safari/604.1` | **webkit → Chromium 으로 대체 실행** |
| M-ipad-landscape | `iPad (gen 7) landscape` | 1080×810 | 2 | ✓ / ✓ | (위와 같음) | **webkit → Chromium 으로 대체 실행** |
| (S5) | 데스크톱 | 1280×800 | 1 | ✗ / ✗ | Chromium 기본 | chromium |
| (S6) | 데스크톱 ×2 | 1280×860 | 1 | ✗ / ✗ | Chromium 기본 | chromium |

회전은 같은 컨텍스트에서 `page.setViewportSize` 로 세로 ↔ 같은 기기 가로 프로필의 뷰포트(Pixel 7: 412×839 ↔ 863×360, iPad: 810×1080 ↔ 1080×810)를 오간다. 실제 기기 회전(방향 이벤트·주소창 변화)과는 다르다.
iPad 프로필은 화면 크기·DPR·터치·UA 만 흉내 낸 것이다. Safari(WebKit)의 레이아웃·`100dvh`·가상 키보드·입력 확대·`<dialog>` 동작은 이 결과로 보장되지 않는다.

## 3. 시나리오 결과 (2026-11-30, `npm run e2e` 전체 6/6 통과, 종료 코드 0)

| ID | 내용 | 결과 | 단계 | 점검(error) | 경고(warn) | 알려진 문제 | 시간 |
|---|---|---|---|---|---|---|---|
| S1 | 두 사람 실플레이 — 과거 = Pixel 7 에뮬, 미래 = iPad (gen 7) 에뮬 | **통과** | 29/29 | 29/29 | 0 | 0 | 10.7초 |
| S2 | 1인 연습(연습 안내) → 1장 관문 → 도록(인쇄·HTML/JSON 저장) | **통과** | 15/15 | 5/5 | 0 | 0 | 3.4초 |
| S3 | 재접속(이어하기) + 로비 오류 문구 | **통과** | 9/9 | 13/13 | 0 | 0 | 3.6초 |
| S4 | 기기 매트릭스 4프로필 × 5화면 + 회전 | **통과** | 44/44 | 91/91 | 2 (관찰 4) | 0 | 27.3초 |
| S5 | 키보드 전용(Tab/Shift+Tab/Enter/Space/화살표) | **통과** | 12/12 | 26/26 | 0 | 0 | 4.2초 |
| S6 | 색 비의존 + 심사서·해석 상태 | **통과** | 14/14 | 26/26 | 0 | 0 | 5.6초 |
| 합계 | | **6/6** | **123/123** | **190/190** | **2** (관찰 4) | **0** | 약 55초 |

하네스를 고친 뒤 `npm run e2e` 를 네 번(마지막 11:07 UTC) 돌려 네 번 모두 같은 결과였다(6/6, 190/190, 경고 2). 전체 Chrome 실행 파일(`E2E_CHROMIUM_PATH`)로도 6/6, 190/190 이고 경고가 하나 더(FAV-1, §6) 나온다.
경고 2건은 모두 **넓은 배치의 가로 화면에서 첫 행동 버튼이 첫 화면 밖**이라는 관찰이다(M-android-landscape 2.29화면, M-ipad-landscape 1.22화면 — 팀장 결정 '넓은 배치는 지도 → 행동 유지', §6 LAND-1).

2차(2026-11-30 08:56) 대비: S1 16/17+known 1 → 29/29, S3 7/8+warn 1 → 13/13, S4 48/52+warn 4 → 91/91+warn 2(새 관찰), S5 21/23+warn 2 → 26/26, S6 19/20+known 1 → 26/26.

### S1 두 사람 실플레이 — 단계

A) 어둠 경로 (방 1)

1. 과거(Pixel 7): 로비에서 역할 라벨 `과거 · 광부` → `방 만들기` → 상단 방 코드(`room-code`, 5자리) 읽기.
2. 미래(iPad): 역할 라벨 `미래 · 고고학자` → 방 코드 입력 → `들어가기`.
3. **상대 접속 표시(BUG-presence-stale 해결 확인)**: 미래가 입장하자 과거 화면이 명령 없이 바로 `● 미래 접속 중`, 미래 화면은 `● 과거 접속 중`.
4. **인물(SA-R51)**: 과거 '지금 칸'(갱도 입구)에 `☺ 동료 광부 — … (사람은 기능의 대상이 아니다)`. 미래 좌석이 받은 모든 프레임에 `person:`·`☺`·인물 라벨이 없음.
5. **1장 과거 소개문(SA-R10)**: 역할 소개에 `빗장 있는 속 빈 새장` 과 `쓰임은 미래의 설명이 정한다`.
6. **좁은 배치(3차)**: Pixel 7 세로 2인 과거 화면의 칸 순서 `행동 → 역할 소개 → 지도 → 신호 → 나머지`, 첫 행동 버튼 `등잔 심지를 새장 안쪽에 문지르기` 가 문서 431~475px(화면 839px의 0.51) — 첫 화면 안. 지도는 1128px. (2차 빌드: 1308px = 1.56화면, §7)
7. 과거: `등잔 심지를 새장 안쪽에 문지르기` → 이동 목록 `좁은 통로로` → `어두운 갈림길로` → `갈림길 옆 받침대에 물건 올려 두기`.
8. 미래: 면 `앞면`→부위 `빗장`, `안쪽 들여다보기`→`안쪽 바닥`, `출토 맥락`→`출토 맥락` 조사 → 문장 `광부들은 이 새장에 어둠을 잡아두었다`(뜻 확정 칸 `어둠 담기`) → 인용 3 → `저장하고 심사 받기` → `승인` → `제출 — 과거에게 기능 부여`.
9. 과거: `◐ 새장을 열어 어둠 담기 → 지금 칸` → 드러난 표식(이번 실행 `세모`) → 같은 이름의 발판 → `관문 통과 — 발판을 밟아 관문 열기`. 두 화면 모두 `관문이 열렸다`.
10. **E2E-4**: 미래 화면 글자에 영문 `tick` 0곳, `시각 N` 15곳.
11. **확정 직후 재접속**: 과거 페이지를 닫고 같은 컨텍스트 새 페이지 → 로비 `이어하기` → 관문 배너, `joined` 뷰가 같은 좌석·단계 `gate`·지층 1개, 미래 전시품 수 변화 없음.
12. 과거 `다음 장으로` → 두 화면 `2장 · 종루`. 종루 마당에 `☺ … 아이 … (사람은 기능의 대상이 아니다)`, 미래 프레임에 인물 정보 없음.
13. 과거: 빚 `열림 — 관문 전에 회수` → 종루 마당(햇빛)에서 `새장의 어둠 풀어 주기` → `회수함` + `종루 마당에서 풀었다 — 한낮에 잠깐 어둑해졌다가 흩어졌다.` / 미래 `회수됨`.
14. 두 사람 화면 넘침·터치 목표: 과거 Pixel 7 조작 요소 14개, 미래 iPad 22개 — 넘침 0, 44px 미만 0.

B) 빛새 경로 (방 2): 안쪽 그을음 → `화로 방으로` → 받침대 → 미래 같은 세 부위·`광부들은 불이 죽으면 그 혼을 새에 담아 데리고 다녔다`(`불의 혼 나르기`) → 승인·제출 → 과거 `화로에서 불씨 담기` → 입구 → 통로 → 갈림길 → `빛새 놓아주기` → 표식(이번 실행 `동그라미`) → 관문 → 미래 `다음 장으로` → 전시실 탭 `그을린 벽돌` → `윗면` 조사로 가리키는 면(이번 실행 `북쪽`) 읽기 → 그 면 조사 → 빚 `회수됨`(`벽돌 북쪽 면에서 지난 지층의 빛새 자국을 확인했다.`) / 과거 `회수함`. A 와 B 의 회수 문장이 서로 다름.

정보 분리(각 방): 좌석 소켓이 받은 모든 뷰(`joined`·`receipt`·`view`)를 깊이 우선으로 훑어 미래 뷰에 `secrets / revealed / map / resources / hand / position / vessel / world`, 과거 뷰에 `papers / evidence / citedEvidenceIds / rawText / museum / exhibits / usedEvidence / knowledge / secrets` 키가 **0개**(A: 미래 16·과거 3+14, B: 20·20). 받은 뷰의 `role` 도 모두 자기 좌석.

**입장 멱등 비밀(RR-13)**: 방마다 `create`·`join` 3건이 모두 `claimNonce`(소문자 hex 64자, 서로 다름)를 보냈고, 두 좌석이 받은 모든 프레임 어디에도 그 원문이 없다.

### S2 1인 연습 → 도록

`1인 연습 시작`(소켓 2개) → **연습 안내**(`tut-guide`) 시작 단계 `data-step="trace"`(흔적 남기기, 과거 차례) → 1장 조작. 좌석 교대는 연습 안내의 `…좌석으로 바꾸기`(`tut-switch`)를 썼다: 2회(단계 `investigate`, `use`), 위쪽 교대 막대 0회.
관문 직후 도록: `도판 1`·`마지막 면`·`연습 도록`, 아이의 일기 `아빠가 갱도에서 밤 한 줌을 새장에 담아 왔다.`, 연습 안내 `data-step="complete"` + `연습 완료`.
`⎙ 인쇄`(`catalog-print`) → `window.print` 1회. `⇩ HTML로 저장` → `cage-catalog-<방코드>.html`(4,635자, `<script>` 없음). `⇩ JSON으로 저장` → `.json`(1,831자, 키 `format, schema, roomCode, catalog, savedAt`, `catalog.entries` 1개). print 매체에서 도구 막대 `display:none`. `◀ 게임 화면으로` → `도록 다시 보기`(`catalog-reopen`) 왕복.

### S3 재접속 · 로비 오류

로비 오류(Pixel 7 세로, 새 컨텍스트):

| 입력 | 보인 글자 | 확인 |
|---|---|---|
| `AB` (짧음) | `△ 방 코드 5자리를 모두 입력하세요.` | 입력 칸 아래 `role=alert`, `#lobby-code` `aria-invalid="true"`, `join` 을 보내지 않음 |
| `ZZZZZ` (없는 방) | `✕ 그런 방 코드가 없습니다.` | 서버 `{t:'error', code:'room_not_found'}`, 화면 글자는 한국어 문장(영문 코드 노출 없음), `role=alert`, 첫 화면 안(top 393px / 839px, 로비가 부드럽게 끌어옴), 로비에 머무르고 좌석 표를 만들지 않음 |

재접속: 과거 흔적·이동·받침대 → 과거 페이지 닫기 → 그동안 미래 `빗장` 조사 → 다른 기기가 같은 방 코드로 과거 좌석 시도 → `그 역할은 이미 다른 사람이 앉아 있습니다…` 거절 → 원래 기기 새 페이지 로비 맨 위 `이어하기` 카드(방 코드 보임) → **E2E-6**: `이어하기` 버튼 문서 120px(화면 839px의 0.14, 2차 1380px) → `resume`(재접속 키) 전송, 같은 좌석 `past`, 버전 증가, 위치 `crossroads`, 흔적 1, 단계 `excavate`/`review`, 화면 `지금 선 칸 · 어두운 갈림길`, 복귀 뒤 이동 커밋.

### S4 기기 매트릭스

프로필마다 1인 연습 방에서 **모든 조작을 `tap()`** 으로 한다(좌석 교대 막대 포함). 화면 5개: 로비 / 과거 탐색(입장 직후) / 미래 심사(승인 직후) / 과거 시험(표식 드러난 뒤) / 도록.

| 검수 ID | (a) 가로 넘침 | (b) 터치 목표 ≥44×44 | (c) tap → 명령 | (d) 오류 | (e) 낱말 중간 줄바꿈 [E2E-5] | 화면 전환 [E2E-1] | 상단 막대 [E2E-7] |
|---|---|---|---|---|---|---|---|
| M-android-portrait (412×839) | 5화면 0 (scrollWidth 412) | 6·17·46·29·8개, 미달 0, 예외 0 | `create` 1회, 1장 명령 13개 보냄·13개 커밋 | 0 | 버튼 65개 중 0곳 | 과거 탐색 scrollY 0, 도록 0 | `static`, 57px(0.07화면), 400px 내리면 사라짐 |
| M-android-landscape (863×360) | 0 (863) | 6·13·41·24·8개, 미달 0 | 13/13 | 0 | 0곳 | 0, 0 | **`static`**, 53px(0.15화면), 내리면 사라짐 (2차: sticky 62px 고정) |
| M-ipad-portrait (810×1080) | 0 (810) | 6·13·41·24·8개, 미달 0 | 13/13 | 0 | 0곳 | 0, 0 | `sticky` 61px, `scroll-padding-top: 76px` |
| M-ipad-landscape (1080×810) | 0 (1080) | 6·13·41·24·8개, 미달 0 | 13/13 | 0 | 0곳 | 0, 0 | `sticky` 61px, `scroll-padding-top: 76px` |

첫 행동 버튼(연습 — 위쪽 연습 안내가 먼저 있음, 관찰):

| 검수 ID | 배치 | 칸 순서 | 첫 행동 버튼 | 판정 |
|---|---|---|---|---|
| M-android-portrait | 좁은 | 행동 → 역할 소개 → 지도 → 신호 → 나머지 | 734~778px / 839 = 0.87화면 | 첫 화면 안 |
| M-ipad-portrait | 넓은 | 역할 소개 → 지도 → 신호 → 행동 → 나머지 | 914~958px / 1080 = 0.85화면 | 첫 화면 안 |
| M-android-landscape | 넓은 | (위와 같음) | 824px / 360 = **2.29화면** | 경고(LAND-1) |
| M-ipad-landscape | 넓은 | (위와 같음) | 990px / 810 = **1.22화면** | 경고(LAND-1) |

좁은 화면 바로 가기(`past-jump`, Pixel 7 세로): `지도` 링크 tap → 지도 패널이 화면 맨 위(top 0)로 오고 초점도 지도 패널로 옮겨짐.

**회전(세로 → 가로 → 세로)**:

| 대상 | M-android-portrait (412 ↔ 863, 좁은 ↔ 넓은 배치가 바뀜) | M-ipad-portrait (810 ↔ 1080, 넓은 배치 그대로) |
|---|---|---|
| 미래 논문 작성: 원문 `광부들은 이 새장에 어둠을 잡아두었다`, 제목 `어둠을 가두던 새장`, 인용 1개 | 세 시점 모두 같은 값·같은 인용 | 같음 |
| 원문 칸 DOM(미리 붙인 표식)·초점 | 같은 DOM, 초점 유지 | 같음 |
| 과거 되감기 확인 대화(`<dialog>` 모달, 시험 단계) | 열린 채 남음, 초점이 대화 안, 행동 패널 같은 DOM. `취소` 뒤 닫히고 되감기 명령을 보내지 않음 | 같음 |

점검 방법: (a) `scrollWidth ≤ innerWidth` 그리고 SVG 내부를 뺀 보이는 요소의 `right ≤ innerWidth`(가로 스크롤 컨테이너 안은 제외). (b) 보이는 `button, a[href], input, select, textarea, summary, [role=button|tab|checkbox|radio]` 사각형(숨은 radio/checkbox 는 감싼 label), 문장 속 인라인 링크만 예외(이번 0개). (e) 버튼 글자를 한 글자씩 `Range.getClientRects()` 로 재어, 띄어쓰기 없는 두 글자(한글·영문·숫자) 사이에서 줄의 top 이 바뀌면 낱말 중간 줄바꿈으로 센다(1px 이하 sr-only·SVG 제외). 입력 글꼴 16px 미만(iOS 초점 확대 유발)은 모든 화면 0개.

### S5 키보드 전용 (데스크톱 1280×800, 포인터 사용 없음)

| 목표 | 키 | 초점 링 |
|---|---|---|
| 로비 역할 radio | Tab 1회 → `→` 로 미래, `←` 로 과거 | label 고리(`.role-option:focus-within`) |
| `1인 연습 시작` | Tab 4회 → Enter | outline 3px |
| `등잔 심지를 새장 안쪽에 문지르기` | Tab 8회 → Space(커밋) | outline 3px |
| 지도 칸 `좁은 통로` (SVG `g[role=button]`) | Shift+Tab 4회 → Enter(커밋) | SVG 고리(`.pm-focus`) |
| 지도 칸 `어두운 갈림길` | Tab 1회 → Enter(커밋) | SVG 고리 |
| `갈림길 옆 받침대에 물건 올려 두기` | Tab 9회 → Enter(커밋) | outline 3px |
| 좌석 교대 `⌕ 미래` | Shift+Tab 14회 → Enter | outline 3px |
| 유물 돌리기 무대 → 면 | Tab 7회(첫 번째), 이후 부위 버튼에서 Shift+Tab 6회 → `→`, `←←` | outline 3px |
| 부위 `빗장`·`안쪽 바닥`·`출토 맥락` | Tab 6회 → Enter(각각 커밋) | outline 3px |
| 증거 체크박스 3개 | Tab 1회 → Space ×3 | outline 3px |
| `과거형 문장` textarea | Tab 3회 → 타자 → `해석 후보` | outline 3px |
| `초안 저장(새 논문)` → `심사 받기` | Tab 3회·2회 → Enter(커밋) → 심사서 `승인` | outline 3px |

총 Tab/Shift+Tab 89회(2차 127회). 초점 정지 19곳 모두 초점 링 보임, 화면 안, 상단 막대에 가리지 않음.
**E2E-2**: 명령 9개 뒤 초점이 body 로 빠진 곳 0(2차 6곳). 조사 뒤 초점은 같은 부위 버튼(`… — 조사함`), 받침대 뒤에는 `행동` 패널, 초안 저장 뒤 `고쳐 저장`, 심사 뒤 `다시 심사 받기`.
**E2E-3**: 상단 막대 `sticky` 61px, `html { scroll-padding-top: 76px }`, 가린 초점 0곳(2차 지도 칸 2곳).
**E2E-5**: 과거 화면 버튼 11개 낱말 중간 줄바꿈 0곳. 이동 버튼 4개 폭 216px·높이 61px(`→ 좁은 통로로 이동` 한 줄 + 조명 줄).
**E2E-4**: 미래 증거 보드 `생성 시각 1 · 지층 v2 · 조사 시각 6` 처럼 `시각 N`, 영문 `tick` 0곳.

### S6 색 비의존 · 심사서 · 해석 상태

두 사람 방(데스크톱 컨텍스트 2개)에서 1장(기각 → 부정문 → 승인·정설 미달 → 승인·정설) → 2장 빚 열림 → 회수까지 진행하며 8개 화면 상태를 검사.

- `.badge` 88개(S1·S2 화면 3곳 27개 포함 115개) 모두 기호(`.badge-sym`)와 글자(`.badge-text`). `tone-*` 색 클래스 요소 153개 모두 글자 있음.
- 연결 상태: 상단 배지 `✓ 연결됨`.
- 기각: `✕` + `기각 — 제의용 도구, 재검토 대기` + 다음 행동(문장 `광부들은 이 새장으로 순간이동했다`, 제목 `만능 열쇠`). 전시실에 `제의용 도구, 재검토 대기`.
- **Q-1**: 기각 뒤 전시실 탭·증거 보드 묶음의 유물 이름은 `이름 모를 쇠살 물건` — 기각 제목 `만능 열쇠` 를 쓰지 않음.
- **부정문**: `광부들은 이 새장에 어둠을 잡아두지 않았다` → 해석 상태 줄 `≠ 부정문 — 유물이 한 일을 주장하지 않아 후보를 내지 않습니다. 타일로 뜻을 확정하세요.`(`data-parse-kind="negation"`), 후보 줄 없음.
- **승인·정설 미달**(빗장 + 안쪽 바닥만 인용): `✓ 승인` + 점선 상자 `☆ 정설까지 더 필요한 근거(선택)` · `승인·제출에는 지장이 없습니다…` · `＋ 선택 ⌖ 출토 맥락 — 관련 출토 맥락(정설 요건 — 선택)`(`future-review-optional`). 필수 `부족한 근거` 머리말은 없음.
- **승인·정설**(맥락까지 3개 인용): `✓ 승인`, 선택 항목 상자 없음.
- 빚: 과거 `△ 열림 — 관문 전에 회수` → `✓ 회수함`, 미래 `○ 열림` → `● 회수됨`.
- **상대 접속(BUG-presence-stale 해결 확인)**: 미래가 페이지를 닫자 과거 배지가 명령 없이 `◌ 미래 연결 끊김`(기호 + 글자).

## 4. 검수 ID별 기록

| 검수 ID | 실행 환경 | 입력 | 관측 | 판정 | 증거 종류 |
|---|---|---|---|---|---|
| M-android-portrait | Chromium 158 headless(Linux), Playwright 1.63 `Pixel 7` (412×839, DPR 2.625, isMobile, hasTouch, Android Chrome 153 UA) | 로비 → tap 으로 1인 연습 1장 → 도록, 회전(412↔863), 바로 가기 | 5화면 넘침 0·미달 0·낱말 중간 줄바꿈 0, tap 13/13 커밋, 오류 0, 전환 scrollY 0, 상단 막대 static, 첫 행동 0.87화면, 회전 뒤 미래 작성·과거 대화 보존 | 통과(에뮬레이션) | emulation |
| M-android-landscape | 같은 엔진, `Pixel 7 landscape` (863×360) | 같음(회전 제외) | 넘침 0·미달 0·줄바꿈 0, 13/13, 오류 0, 상단 막대 static(53px, 내리면 사라짐). 첫 행동 버튼 2.29화면(경고 LAND-1) | 부분 통과(에뮬레이션) | emulation |
| M-ipad-portrait | 같은 엔진, `iPad (gen 7)` (810×1080, DPR 2, iPad Safari UA — 엔진은 Chromium) | 같음 + 회전(810↔1080) + S1·S2 미래·연습 | 넘침 0·미달 0·줄바꿈 0, 13/13, 오류 0, sticky + scroll-padding 76px, 첫 행동 0.85화면, 회전 보존 | 통과(에뮬레이션) | emulation |
| M-ipad-landscape | 같은 엔진, `iPad (gen 7) landscape` (1080×810) | 같음(회전 제외) | 넘침 0·미달 0·줄바꿈 0, 13/13, 오류 0. 첫 행동 버튼 1.22화면(경고 LAND-1) | 부분 통과(에뮬레이션) | emulation |
| M-ipad-safari-engine | WebKit 미설치 | — | Safari(WebKit) 엔진에서 실행하지 못함 | **미검증** | unverified |
| M-android-chrome-real | 실기기 없음 | — | — | **미검증** | unverified |
| M-ipad-safari-real | 실기기 없음 | — | — | **미검증** | unverified |
| A11Y-keyboard | Chromium 158 데스크톱 1280×800, 포인터 없음 | S5 표 | 목표 19곳 도달·명령 9개 커밋, 초점 링 19/19, 초점 유실 0, 가림 0, Tab 89회 | 통과 | automated-test |
| A11Y-focus-not-obscured | 같음 + S4 iPad(sticky) | 지도 칸 초점, scroll-padding 측정 | 가린 초점 0, `scroll-padding-top 76px ≥ 막대 61px` | 통과 | automated-test |
| A11Y-touch-target | S4 4프로필 × 5화면 + S1 두 사람 화면 2개 | 보이는 조작 요소 사각형 | 44×44 미달 0, 예외 0 | 통과(에뮬레이션) | emulation |
| A11Y-color-independent | Chromium 158 데스크톱 | S6 8화면 + S1·S2 3화면 | 배지 115개·tone 153개 모두 기호/글자, 연결·심사(기각/승인/선택 근거)·부정문·빚·상대 접속 상태 글자 표시 | 통과 | automated-test |
| A11Y-lobby-errors | Chromium 158, Pixel 7 에뮬 | 짧은 코드 `AB`, 없는 코드 `ZZZZZ` | 한국어 문장, `role=alert`, `aria-invalid`, 첫 화면 안 | 통과 | automated-test |
| E2E-two-player-ch1 | Chromium 158, 과거 Pixel 7 · 미래 iPad 컨텍스트 2개 | S1 A·B | 두 경로 모두 UI 조작만으로 1장 관문 → 2장 빚 회수, 결과 문장 서로 다름 | 통과 | automated-test |
| E2E-practice-catalog | Chromium 158, iPad 에뮬 | S2 | 연습 안내 trace → complete, 안내 버튼으로 교대 2회, 도록 인쇄 1회·HTML/JSON 내용 확인 | 통과 | automated-test |
| E2E-resume | Chromium 158, Pixel 7·iPad 에뮬 | S3 + S1 A-11 | 같은 좌석 최신 뷰, 방 코드만으로 좌석 탈취 거절, 확정 직후 재접속 중복 없음 | 통과 | automated-test |
| E2E-info-separation | S1 A·B 프레임 | 좌석별 받은 뷰 키 검사 + 인물 정보 + claimNonce 원문 | 금지 키 0, 미래 프레임 인물 정보 0, claimNonce 원문 0 | 통과 | automated-test |
| E2E-rotation | Chromium 158, Pixel 7·iPad 에뮬, `setViewportSize` | S4 회전 | 미래 작성(원문·제목·인용·DOM·초점)·과거 `<dialog>` 모두 보존 | 통과(에뮬레이션) | emulation |
| E2E-1 화면 전환 스크롤 | S4 4프로필 | 로비 → 과거, 관문 → 도록 | scrollY 0 / 0 (2차 586~944) | 해결 확인 | emulation |
| E2E-2 초점 유실 | S5 | 키보드 명령 9개 | body 로 빠짐 0 (2차 6) | 해결 확인 | automated-test |
| E2E-3 초점 가림 | S5 | 초점 정지 19곳 | 가림 0, scroll-padding 76px (2차 2곳) | 해결 확인 | automated-test |
| E2E-4 tick 표기 | S1(iPad)·S5(데스크톱) 미래 화면 | 화면 글자 검사 | `tick` 0, `시각 N` 15곳·있음 | 해결 확인 | automated-test |
| E2E-5 낱말 중간 줄바꿈 | S4 4프로필 × 5화면(버튼 260개) + S5 1280 과거(11개) | 글자별 줄 위치 | 0곳 (2차 `→ 화로 방으로 이 / 동`) | 해결 확인 | emulation |
| E2E-6 이어하기 위치 | S3 Pixel 7 세로 | 저장된 좌석이 있는 로비 | 120px = 0.14화면 (2차 1380px) | 해결 확인 | emulation |
| E2E-7 가로 휴대폰 상단 막대 | S4 Pixel 7 가로 863×360 | 상단 막대 위치·스크롤 | static, 내리면 사라짐 (2차 sticky 62px 고정) | 해결 확인 | emulation |
| E2E-narrow-first-action | S1 Pixel 7 세로 2인 | 과거 탐색 첫 화면 | 0.51화면, 행동이 지도보다 먼저 (2차 빌드 1.56화면) | 통과 | emulation |

## 5. 실기기 · 에뮬레이션 · 미검증 구분

| 대상 | 상태 | 근거 |
|---|---|---|
| Android Chrome **실기기** | 미검증 | 이 환경에 기기 없음 |
| iPad Safari **실기기** | 미검증 | 이 환경에 기기 없음 |
| WebKit(Safari) **엔진** | 미검증 | Playwright WebKit 미설치(설치 금지) |
| Android Chrome 크기·DPR·터치·UA | 에뮬레이션 통과(가로는 첫 행동 위치 경고) | S4 M-android-* (엔진은 데스크톱 Chromium 158 이라 실제 Chrome 153 모바일과 다를 수 있음) |
| iPad 크기·DPR·터치·UA | 에뮬레이션 통과(가로는 첫 행동 위치 경고) | S4 M-ipad-* (엔진은 Chromium) |
| 회전 중 상태 유지 | 에뮬레이션 통과 | `setViewportSize` 로 뷰포트만 바꿈. 실제 방향 전환 이벤트·주소창 높이 변화·Safari 의 회전 재배치는 미검증 |
| 가상 키보드가 화면을 가릴 때 배치, 핀치 줌, 실제 손가락 크기·제스처 | 미검증 | 에뮬레이션으로 재현 불가 |
| 실제 인쇄 미리보기·종이 쪽 나눔 | 미검증 | `window.print` 호출과 print 매체 CSS(도구 막대 숨김)만 확인 |
| 네트워크 끊김 → 자동 재연결·입장 재시도(RR-13) | 미검증(E2E) | 서버·클라이언트 단위 테스트(`apps/server/test/claim-nonce.server.test.ts` 등) 범위. E2E 는 `claimNonce` 형식·비공개와 페이지 닫기 → '이어하기'만 시험 |
| 방이 사라진 뒤 안내(`✕ 방 사라짐`) | 미검증(E2E) | 서버 재시작이 필요해 이 E2E 에 넣지 않음. 클라이언트 작업자의 실제 서버 테스트(session-errors)로 확인됨 |
| 사람 대상 재미·균형(C6) | 자동 테스트 대상 아님 | `docs/PLAYTEST.md` 로 인계 |

### 사람이 실기기에서 볼 점검 목록 (인계)

iPad(Safari)와 Android Chrome 휴대폰 각각에서, 두 기기로 한 방에 들어가 1장을 끝까지 해 본다.

1. **`<dialog>` 확인 대화** — 과거 시험 단계에서 `되감기` → 대화가 화면 가운데 뜨고 뒤 화면이 눌리지 않는지, Esc(외장 키보드)·`취소`로 닫히고 초점이 `되감기` 버튼으로 돌아오는지. iPad Safari 의 `showModal` 동작.
2. **`100dvh`·주소창** — 휴대폰 세로에서 스크롤할 때 주소창이 줄었다 늘었다 해도 상단 막대·토스트·연결 배너가 겹치거나 튀지 않는지. 가로(높이 360 안팎)에서 상단 막대가 따라 내려오지 않는지.
3. **가상 키보드 가림** — 미래 `과거형 문장`·`전시 제목` 입력 중 키보드가 `저장하고 심사 받기`·실시간 해석을 가리는지, 로비 방 코드 입력 중 `들어가기`가 가려지는지.
4. **입력 확대** — iPad Safari 에서 입력 칸에 초점이 갈 때 화면이 확대되지 않는지(에뮬레이션 측정은 모든 입력 글꼴 ≥16px).
5. **회전 중 상태 유지** — 문장·제목을 쓰고 인용을 체크한 채 기기를 돌렸다 되돌려 값·인용·초점이 남는지. 과거 되감기 대화를 연 채 돌려 대화가 남는지. 휴대폰 가로에서는 연습 안내와 머리가 첫 화면을 다 차지하고 첫 행동 버튼이 약 2화면 아래에 있으니(LAND-1) 실제로 불편한지 기록.
6. **인쇄 미리보기** — 도록 `⎙ 인쇄` → 미리보기에서 도구 막대·연습 안내·토스트가 빠지고 도판이 쪽 중간에서 잘리지 않는지, 저장한 HTML 을 다른 기기에서 열어 같은 내용인지.
7. **터치** — 지도 칸·이동 버튼·면 바로 가기·증거 체크박스를 실제 손가락으로 눌러 잘못 눌림이 없는지. `바로 가기` 링크가 해당 패널로 부드럽게 내려가는지.
8. **긴 버튼 줄바꿈** — 3장 관문 선택지(`◇ 청동판으로 빛을 던져 북쪽 기둥으로 마지막 신호 내기` 등)가 휴대폰 360px 폭에서 낱말 중간에서 끊기지 않고 버튼 높이가 지나치지 않은지(E2E 는 1·2장까지만 진행 — 3장 미측정).

## 6. 알려진 문제 · 관찰 (3차 실행 기준)

| ID | 심각도 | 위치 | 재현 | 상태 |
|---|---|---|---|---|
| BUG-presence-stale | minor | `apps/client/src/state/selectors.ts` `withLivePresence`, `App.tsx` | 2차: 상대 입장·퇴장이 다음 명령까지 화면에 안 보임 | **해결 확인** — S1·S6 `error` 점검 통과(입장 직후 `● 미래 접속 중`, 퇴장 직후 `◌ 미래 연결 끊김`, 미래 화면 `● 과거 접속 중`) |
| E2E-1 화면 전환 스크롤 | minor | `App.tsx` 화면 전환 | 2차: 과거 화면 scrollY 586~928, 도록 292~944 | **해결 확인** — 4프로필 모두 0 |
| E2E-2 초점 유실 | minor | `App.tsx` `useFocusRescue`, 미래 busy → `aria-disabled` | 2차: 명령 뒤 body 로 빠짐 6곳 | **해결 확인** — 0곳 |
| E2E-3 초점 가림 | minor | `tutorial.css` `scroll-padding-top: 76px`(≥641 폭·≥481 높이) | 2차: 지도 칸 2곳 | **해결 확인** — 0곳 |
| E2E-4 tick 표기 | cosmetic | 미래 `EvidenceBoard`·`RecordPanels`·`HintPanel` | 2차: `생성 tick 1` | **해결 확인** — `시각 N` |
| E2E-5 이동 버튼 줄바꿈 | cosmetic | `base.css`·`past.css` keep-all, `.pm-move-list` 최소 폭 | 2차: `→ 화로 방으로 이 / 동` | **해결 확인** — 버튼 271개 0곳(891a5cb 빌드는 같은 측정으로 S4 7화면 합계 24곳·S5 2곳, §7) |
| E2E-6 이어하기 위치 | minor | `Lobby.tsx` `lobby-resume-top` | 2차: 1380px | **해결 확인** — 120px |
| E2E-7 가로 휴대폰 상단 막대 | cosmetic | `base.css` `@media (max-height: 480px)` | 2차: sticky 62px(17%) 고정 | **해결 확인** — static, 내리면 사라짐 |
| Q-1 기각 제목이 유물 이름으로 | 설계 질문 | `packages/game-cage/src/views.ts` `titleCountsAsName` | 2차: 기각 제목 `만능 열쇠`가 전시실 탭·증거 묶음 이름 | **해결**(views.ts titleCountsAsName — 기각 제목은 유물 이름으로 쓰지 않음). S6 `[Q-1]` 점검 통과 |
| LAND-1 가로 화면 첫 행동 위치 | minor(관찰) | `apps/client/src/screens/past/layout.ts` `PAST_SLOT_ORDER.wide` | 연습 과거 탐색: Pixel 7 가로 863×360 첫 행동 버튼 824px = 2.29화면(연습 안내·머리·역할 소개·지도·신호가 먼저), iPad 가로 1080×810 990px = 1.22화면 | 팀장 결정(넓은 배치 지도 → 행동 유지)대로. S4 `warn`. 제안: 높이 ≤480 넓은 배치에서만 패널 열을 행동 → 신호로, 또는 연습 안내를 접어 시작 |
| FAV-1 파비콘 404 | cosmetic(관찰) | `apps/client/index.html` (아이콘 링크 없음) | 전체 Chrome 실행 파일(`E2E_CHROMIUM_PATH`)로 돌리면 첫 페이지가 `/favicon.ico` 를 요청해 404 + 콘솔 오류 1줄. 헤드리스 셸(기본)은 요청하지 않아 안 보임. 실기기 브라우저는 요청한다 | 보고. 제안: `<head>` 에 `<link rel="icon" href="data:,">`(또는 SVG 아이콘). E2E 는 이 404 만 `warn` 으로 떼어 남긴다 |

## 7. 예전 빌드와 비교 — 새 점검이 결함을 잡는가

새로 넣은 회귀 점검이 실제로 결함을 잡는지, 같은 하네스·같은 서버(작업 트리)로 **2차 커밋 891a5cb 의 클라이언트 빌드**를 돌려 보았다(`git archive 891a5cb apps/client packages` → scratchpad 빌드 → `node e2e/run.mjs --dist <폴더>`).

| 시나리오 | 891a5cb 클라이언트 | 작업 트리(3차) |
|---|---|---|
| S1 | 실패 — 점검 25/29: 좁은 배치 첫 행동 1.56화면, `tick` 남음(`시각 N` 0곳), `claimNonce` 안 보냄 ×2 | 29/29 |
| S2 | 통과 5/5 | 5/5 |
| S3 | 통과 13/13 | 13/13 |
| S4 | 실패 — 점검 76/85 + 단계 1 실패: 낱말 중간 줄바꿈 7화면 합계 24곳(화면당 1~10곳), 회전 때 되감기 대화 사라짐·행동 패널 다시 만들어짐(취소 버튼 30초 대기 실패), 첫 행동 1.65화면 | 91/91 |
| S5 | 실패 — 점검 24/26: 1280 과거 버튼 줄바꿈 2곳, `tick` 남음 | 26/26 |
| S6 | 실패 — 부정문 해석 상태 줄(`data-parse-kind`) 없음에서 멈춤 | 26/26 |

## 8. 다른 작업자가 화면을 바꿀 때

- testid 가 바뀌어도 역할·글자 대체로 대부분 계속 돈다. 대체로도 못 찾으면 그 단계가 `찾지 못함: <무엇> (시도: testid, role…)` 로 실패하고 `e2e/out/screens/S?-FAIL-*.png` 가 남는다. report.json `selectors.fallbackCount` 가 0 이 아니면 testid 가 바뀐 곳이 있다는 뜻이다.
- 버튼 글자(접근성 이름)를 바꿀 때는 `e2e/lib/flows.mjs` 의 정규식(예: `/저장하고 심사 받기/`, `/제출 — 과거에게 기능 부여/`, `/면 바로 가기/`, `'새 논문으로 시작'`, `/인용 모두 해제/`)을 함께 고친다.
- E2E 가 기대는 표시: 과거 `.past-grid > .past-slot-*`(칸 순서), `#past-actions .pa-btn`, `[data-testid=past-here] .feat-sym`, `.past-intro`, `.past-head-badges`, 미래 `.fx-chips`, `#fx-raw`·`#fx-title`, `.fx-evidence input[type=checkbox]`, `.fx-ev-group-title`, `[data-parse-kind]`, `[data-testid=future-review-optional]`, `.fx-review`, 로비 `.lobby-field-error`·`#lobby-code-err`·`[data-testid=lobby-error]`, 공통 `.topbar`, `dialog[open]`·`[data-testid=confirm-cancel]`.
- 미래 화면에 testid 를 더 붙이면(제안: `future-face-<면 이름>`, `future-raw`, `future-title`, `future-save-review`, `future-submit`, `future-advance`, `future-verdict`, `catalog-back`) 셀렉터가 자동으로 그것을 먼저 쓰도록 `flows.mjs` 후보 맨 앞에 넣으면 된다.
