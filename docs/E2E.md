# 브라우저 E2E · 모바일 에뮬레이션 점검

> `npm run e2e` (= `node e2e/run.mjs`)의 준비·실행 방법과 마지막 실행 결과를 적는다. 기본 결과 폴더 `e2e/out/`(git 제외)는 다음 실행이 덮어쓴다. **8차부터 실행마다 report.json·console.log 를 `e2e/runs/<시각>-<엔진>-<설명>/` 에 보존한다**(덮어쓰지 않음 — 규칙 [`../e2e/runs/README.md`](../e2e/runs/README.md)).
> **8차(2026-12-02) — 대상: 8차 코드 커밋 `dadaaa4`**(커밋 전 작업 트리 — HEAD `2a19d30` + 미커밋 favcap·d7ctl·patch8c 하네스·테스트 변경, docs/QA.md 머리말). **Playwright WebKit 을 처음 실제로 돌렸다**(WebKit 26.6, 리눅스 헤드리스 — iPad Safari 실기기 아님, 설치는 §1 'WebKit 이 있는 기계에서 돌리기'). **마지막 실행(8차 최종 재검증 verify8c, 2026-12-02 UTC, 차례로 — 겹친 실행 0)**: Chromium `NODE_PATH=/opt/node22/lib/node_modules PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers npm run e2e -- --ports 9241-9249`(기본 헤드리스 셸, 14:29:14~14:31:07) — `e2e/runs/20261202T1429Z-chromium-final8c/`, WebKit 같은 명령에 `PLAYWRIGHT_BROWSERS_PATH=/opt/pw-webkit` · `--engine webkit` 2회(14:32:06~14:35:31 · 14:35:40~14:39:07) — `e2e/runs/20261202T1432Z-webkit-final8c/` · `e2e/runs/20261202T1435Z-webkit-final8c-2/`, 전체 Chrome 실행 파일 `E2E_CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome` 1회(14:39:12~14:41:05) — `e2e/runs/20261202T1439Z-chromium-final8c-fullchrome/`. 기본 실행 세 번은 모두 **실패 0** · 단계 151/151 · error 점검 284/284 · 경고 0(관찰 5) · 건너뜀 10(모두 비핵심 `[FAV-1]` 404 — 시작 탐침 0건이라 판정 불가, 핵심 흐름 0) · 종료 코드 0 이고, 시나리오 '통과'는 셋 다 **0/7**(7개 모두 `pass-skip` — 통과로 세지 않음)이다. 전체 Chrome 1회는 시작 탐침이 판정 가능(서버 1 · 감시 1)으로 보아 `[FAV-1]` 10건까지 점검해 **7/7** · 151/151 · 294/294 · 건너뜀 0 · 종료 코드 0. 8차에 바뀐 판정 세 가지: `[D7-NO-DRAG]` 대칭 판정 → 무효 대조 재시도·판정 불가(종료 코드 4) → 새 브라우저 컨텍스트 대조, `[FAV-1]` 404 는 판정할 수 있는 실행에서만 — 판정 가능 여부는 실행 파일 이름이 아니라 실행 시작 탐침으로(그래서 기본 Chromium 실행도 `pass-skip`), S4 `[JUMP-ROTATE]`·S5 초점 정지는 렌더링 프레임 뒤에 잼(모두 §1 판정 규칙). 8차 보강 중간 재검증(verify8b 12:01~12:10, `--ports 9131-9139` — 기본 실행 세 번 같은 숫자), 8차 중간 실행(verify8 09:14~09:25 — Chromium 7/7 · 294/294 는 헤드리스 셸이 판정할 수 없는 `[FAV-1]` 10건을 통과로 셈, WebKit 282/284 → 284/284)과 실행별 표·실패 분류는 §3 과 docs/QA.md §12.10.
> **7차(2026-12-01, 이전 기준) — 대상: 7차 코드 커밋 `83972a1`.** 하네스가 브라우저 엔진을 고를 수 있게 되었다(`--engine chromium` / `--engine webkit`, §1). 마지막 Chromium 실행은 팀장 통합 최종 재실행 `NODE_PATH=/opt/node22/lib/node_modules PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers npm run e2e -- --ports 8961-8969`(헤드리스 셸, 빌드부터, report.json startedAt 03:12:45.712Z ~ finishedAt 03:14:18.938Z, 코드·테스트는 `83972a1` 과 같음, **지금 `e2e/out` 의 산출물** — 그 전 7차/fix7 실행 `--ports 8951-8959` 02:47:37~02:49:10Z 도 같은 숫자): 7/7 시나리오, 단계 151/151, error 점검 292/292, 경고 0·관찰 5, 알려진 문제 0, 건너뜀 0, 셀렉터 337번·대체 0, 종료 코드 0, 약 93초. 같은 명령에 `--engine webkit` 을 붙인 실행(03:14:19 UTC, 결과 `e2e/out/webkit/report.json`)은 이 환경에 WebKit 실행 파일이 없어(설치 금지 — 설치 시도는 권한 정책으로 거부) **환경 준비 실패, 종료 코드 3, 시나리오 7개 모두 미실행**이다 — WebKit 의 단계·점검 숫자는 없고 통과로 세지 않는다. 7차의 다른 실행(e2e7·harness7·review7)과 새 점검은 §3·§7, 검수 기록은 docs/QA.md §11·§12.9.
> 이전 기록(6차까지): 이 문서의 '4차'·'5차'·'6차' 표기 값은 **2026-11-30 5차 실행 결과**를 옮긴 것이다(S4·합계 점검 수와 `[D7-ROTATE-REVEAL]` 값은 아래 6차 팀장 통합 실행) — `npm run e2e -- --ports 8831-8839` 를 기본 헤드리스 셸로 1회(14:32:48~14:33:59 UTC, 종료 코드 0), 같은 명령을 전체 Chrome 실행 파일(`E2E_CHROMIUM_PATH`)로 1회(14:34:11~14:35:23 UTC, 종료 코드 0). 그 뒤 예전 빌드 비교(§7, S4 만)로 `e2e/out` 이 덮여서 헤드리스 셸로 같은 명령을 1회 더 돌렸다(14:39:38~14:40:48 UTC, 종료 코드 0). 세 번 모두 빌드부터 다시 했고 단계·점검·경고·셀렉터 숫자가 같다. 그 뒤 하네스 재실행(15:12:52~15:14:02 UTC, `--ports 8841-8849`)과 파서 최종 수정 뒤 문서 재실행(15:44:12~15:45:22 UTC, `--ports 8861-8869`), 6차 하네스(16:40:54~16:42:06 UTC, `--ports 8871-8879`)·6차 최종 수정 작업자(`--ports 8881-8889`)·6차 문서 재실행(17:31:26~17:32:37 UTC, `--ports 8891-8899`, 헤드리스 셸, 빌드부터)도 같은 숫자다(7/7, 단계 142/142, 점검 273/273, 경고 0·관찰 5, 셀렉터 329번·대체 0, `[LAND-FIT]` 288/332px, `[JUMP-ROTATE]` 4/4). **6차 팀장 통합**: S4 회전 단계에 `[D7-ROTATE-REVEAL]` error 점검 2개(세로 프로필 Pixel 7·iPad 각 1개)를 넣어 S4 점검 109 → 111, 합계 273 → 275. 첫 실행(`--ports 8901-8909`)은 iPad 세로 → 가로에서 초점 이동 버튼이 화면 밖으로 남는 결함을 찾아 6/7·점검 274/275(§6·§7), 클라이언트 수정 뒤 `NODE_PATH=/opt/node22/lib/node_modules PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers npm run e2e -- --ports 8911-8919`(헤드리스 셸, 빌드부터, 17:53:37~17:54:51 UTC — report.json startedAt·finishedAt, 6차 마지막 산출물)로 7/7, 단계 142/142, 점검 275/275, 경고 0·관찰 5, 알려진 문제 0, 셀렉터 329번·대체 0, `[LAND-FIT]` 288/332px, `[JUMP-ROTATE]` 4/4, `[D7-ROTATE-REVEAL]` 2/2. 4차(12:29~12:37 UTC) 결과와 다른 곳은 그 자리에 '4차' 값을 함께 적었다. 다시 실행해 숫자가 달라지면 report.json 을 기준으로 고친다.
> 나온 결과는 **헤드리스 Chromium 에뮬레이션**과 (8차부터) **리눅스 헤드리스 Playwright WebKit** 이다. 실기기(Android Chrome·iPad Safari)는 미검증이다(§5). Playwright WebKit 결과는 iPad Safari 실기기 결과와 따로 적고, 그 결과로 실기기 칸을 채우지 않는다.

## 1. 준비와 실행

### 준비 — Playwright

이 저장소는 `playwright` 를 `package.json` 에 넣지 않는다(브라우저 내려받기와 설치 크기 때문). `e2e/run.mjs` 는 `playwright` → `playwright-core` 순서로 찾는다. 둘 다 없으면 아래 안내를 한국어로 보이고 **종료 코드 2** 로 끝난다(빌드·서버를 띄우기 전).

| 상황 | 할 일 |
|---|---|
| 처음 설치 | `npm i -D playwright@1.63.0 && npx playwright install chromium` (1.63.0 = 이 문서의 결과를 낸 판) |
| 전역에 이미 설치됨 | `NODE_PATH="$(npm root -g)" npm run e2e` |
| 브라우저가 다른 폴더에 미리 깔림(설치 금지 환경) | 내려받지 말고 위치만 알린다: `PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers npm run e2e` |
| chrome 실행 파일을 직접 지정(전체 Chrome) | `E2E_CHROMIUM_PATH=/경로/chrome npm run e2e` (또는 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`) |
| WebKit 으로 돌리기(8차에 실제로 성공한 방법) | 하네스가 불러올 **Playwright 패키지**와 **WebKit 브라우저** 둘 다 필요하다. 같은 Playwright 패키지의 `cli.js` 로 `install webkit`(+ 리눅스는 `install-deps webkit`, root)을 하고, 실행할 때 `NODE_PATH`(패키지 위치)와 `PLAYWRIGHT_BROWSERS_PATH`(브라우저 위치)를 설치 때와 같게 준다 — 아래 'WebKit 이 있는 기계에서 돌리기'. `npx playwright install webkit` 으로 브라우저만 받으면 하네스가 패키지를 못 찾거나(종료 코드 2) 다른 판·다른 폴더의 브라우저를 찾지 못할 수 있다(종료 코드 3). 실행 파일을 직접 주려면 `E2E_WEBKIT_PATH=/경로/pw_run.sh` |

- 이 문서의 실행 환경은 전역 `NODE_PATH`(`/usr/local/lib/node_modules_global`)로 `playwright` 를, `PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers` 로 브라우저를 찾았다. **여기서 `npx playwright install` 을 돌리면 안 된다**(다른 폴더에 받아 기존 브라우저를 못 찾게 된다). 8차 실행은 모두 `NODE_PATH=/opt/node22/lib/node_modules`(Playwright 1.63.0 — 실제 위치 `/opt/node-tools/node_modules/playwright`, 심볼릭 링크)로 패키지를 찾고, Chromium 은 `PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers`, WebKit 은 `PLAYWRIGHT_BROWSERS_PATH=/opt/pw-webkit` 로 브라우저를 찾았다(두 브라우저 폴더를 나눔).
- 전체 Chrome 실행 파일: `/opt/pw-browsers/chromium-1243/chrome-linux64/chrome`(헤드리스 셸이 아닌 판). 기본 실행은 같은 판의 헤드리스 셸(`chromium_headless_shell-1243`)을 쓴다. 둘의 차이는 §6 FAV-1(전체 Chrome 만 `/favicon.ico` 를 요청). 8차/d7anchor 부터 `[FAV-1] /favicon.ico 404 없음` 은 판정할 수 있는 실행에서만 점검하고, 그 밖은 사유를 적고 비핵심 건너뜀이다 — 판정 가능 여부는 8차/favcap 부터 실행 파일 이름이 아니라 **실행 시작 탐침**이 정한다(§1 판정 규칙, report `env.faviconCheck`). 이 환경에서는 전체 Chrome 실행 파일(`E2E_CHROMIUM_PATH`)만 탐침 1건 · 1건이라 판정 가능이고, 기본 헤드리스 셸은 0건이라 건너뜀 — 시나리오 상태가 `pass-skip` 이 되어 기본 실행의 '통과'는 0/7 로 센다(종료 코드는 0). 이 경로(`chrome-linux64/chrome`)는 환경이 둔 sh 래퍼로, `--headless` 이면 같은 판의 `real/chrome-linux64/chrome`(전체 Chrome for Testing)을 띄운다(verify8c 실행 중 `ps`).
- 실행 파일 경로가 틀리거나 브라우저를 띄우지 못하면, 기대한 실행 파일 경로와 `PLAYWRIGHT_BROWSERS_PATH` 값을 보이고 종료 코드 2 로 끝난다(3차에 확인한 실패 경로: `NODE_PATH=` 비움, `E2E_CHROMIUM_PATH=/nonexistent/chrome`, 빈 `PLAYWRIGHT_BROWSERS_PATH` → 모두 exit 2. 7차에 다시 확인: `E2E_CHROMIUM_PATH=/nonexistent/chrome` → chromium-path-missing 2, `NODE_PATH=` 비움 → playwright-missing 2).
- **WebKit 이 있을 때(8차)**: `/opt/pw-webkit/webkit-2359/pw_run.sh`(WebKit 26.6)를 띄워 S1~S7 을 돌린다. report.json `env.engine` webkit, `env.browserVersion` 26.6, `env.browserExecutable`, `env.browsersPath`, `env.browserMode` 'Playwright webkit(헤드리스) · 실기기 Safari 아님'. WebKit 26.6 은 아이콘 링크가 없어도 `/favicon.ico` 를 요청하지 않아 시작 탐침이 0건(상한 5000ms 시간 초과)이므로 `[FAV-1] /favicon.ico 404 없음` 점검이 건너뜀이라(판정 불가 — §6, 404 를 실제로 잡았을 때만 실패로 남김) 시나리오 상태가 `pass-skip` 이 되고 통과로 세지 않는다(핵심 흐름이 아니라 종료 코드는 0).
- **WebKit 이 없을 때(7차)**: `--engine webkit` 인데 실행 파일이 없거나(engine-missing) 띄우지 못하면(engine-launch-failed) 기대한 경로·있는 브라우저 목록·준비 방법을 보이고 **종료 코드 3** 으로 끝난다. 빌드·서버는 띄우지 않고, 고른 시나리오를 모두 `status: 'not-run'` 으로 적어 `summary.notRun`·`summary.setupFailed: true` 로 따로 센다(통과로 세지 않음). report.json 에 `setupError = { kind: 'engine-missing' | 'engine-launch-failed', engine, detail }` 이 남는다. 스크립트는 **아무것도 설치하지 않는다**(설치 명령은 안내로 출력만). 이 문서의 실행 환경(`/opt/pw-browsers` 에 chromium·chromium_headless_shell·ffmpeg 뿐, 설치 금지)에서는 7차의 WebKit 실행 다섯 번이 모두 engine-missing·종료 코드 3 이었다(기대 실행 파일 `/opt/pw-browsers/webkit-2359/pw_run.sh`). 7차에 확인한 실패 경로: 기본 위치에 없음 → engine-missing, `E2E_WEBKIT_PATH=/nonexistent/...` → engine-missing, `E2E_WEBKIT_PATH=/bin/true`·`/bin/false` → engine-launch-failed(모두 3), `--engine firefox` → 알 수 없는 엔진 2(Firefox 는 `devices` 의 isMobile 을 지원하지 않아 고를 수 없게 했다).

### 실행

```bash
npm run e2e                          # 전용 빌드 → 방 서버(자식 프로세스) → S1~S7 → 서버 종료 → 보고서
npm run e2e -- --ports 8821-8823     # 방 서버 포트 범위를 바꿔(기본 8811-8819) 다른 실행과 겹치지 않게. E2E_PORTS=8821-8823 도 같다
node e2e/run.mjs --skip-build        # e2e/out/dist 를 다시 쓰지 않고 실행(이미 빌드했을 때)
node e2e/run.mjs --dist <폴더>       # 빌드하지 않고 이미 만든 다른 클라이언트 빌드로 실행(예전 빌드와 비교, §7)
node e2e/run.mjs --only S1,S7        # 일부 시나리오만
node e2e/run.mjs --quiet             # 단계 로그 줄이기
node e2e/run.mjs --help              # 사용법
npm run e2e -- --engine webkit       # 7차: WebKit 으로 같은 S1~S7(E2E_ENGINE=webkit 도 같음). 결과는 e2e/out/webkit/ — Chromium 결과(e2e/out)를 덮지 않는다
npm run e2e:webkit                   # 위와 같음(package.json scripts)
node e2e/run.mjs --out <폴더>        # 결과 폴더 지정: report.json·screens·downloads·dist·build.log·server.log 모두 그 아래
E2E_WEBKIT_PATH=/경로/pw_run.sh npm run e2e -- --engine webkit   # WebKit 실행 파일 직접 지정
```

종료 코드: **0** 모두 통과(핵심 흐름이 아닌 건너뜀만 있으면 0 — 상태와 요약에는 드러남) · **1** 시나리오 실패(또는 빌드·서버 실패, 빈 포트 없음) · **2** 환경 준비 안 됨(playwright·Chromium 없음, 알 수 없는 엔진, `--only` 에 없는 시나리오 ID·고른 시나리오 0개 — 7차 팀장 통합) · **3** 고른 엔진(chromium 밖, 예: webkit)의 실행 파일이 없거나 띄우지 못함 — 시나리오는 모두 '미실행' · **4** 실패는 없지만 핵심 흐름 점검(`[F1-…]`~`[F6-…]`·`[D7-…]`)이 건너뜀(전제 불성립 등) — 핵심 흐름 미검증(7차/fix7). 여러 사람이 동시에 돌릴 때는 `--ports` 와 `--out` 을 서로 다르게 준다.

순서:

1. **전용 빌드** — `vite build --config apps/client/vite.config.ts --outDir <저장소>/e2e/out/dist --emptyOutDir`. `apps/client/dist` 는 건드리지 않는다. (vite 설정의 `root` 가 `apps/client` 라서 상대 `outDir` 은 `apps/client` 기준이 된다 → 절대 경로로 넘긴다.)
2. **방 서버** — `CAGE_PORT=<포트 범위 중 빈 포트> CAGE_HOST=127.0.0.1 CAGE_DB=:memory: CAGE_STATIC=e2e/out/dist tsx apps/server/src/main.ts` 를 자식 프로세스(별도 프로세스 그룹)로 띄우고 `/healthz` 가 200 이 될 때까지 기다린다. 끝나면 그룹 전체에 SIGTERM(5초 뒤 SIGKILL). E2E 프로세스가 중간에 죽어도 `exit`·신호 처리기가 서버를 끈다.
3. **시나리오** — 고른 엔진(기본 Chromium, 7차부터 `--engine webkit` 이면 WebKit — `playwright[engine].launch`)의 브라우저 하나를 띄우고 시나리오마다 새 브라우저 컨텍스트를 만든다(컨텍스트 = 기기 하나, localStorage 분리). S7 은 시작 전에 `tsx e2e/lib/ch3-prep.ts <ws 주소> <경로>` 자식 프로세스(WS 봇 두 좌석)로 방을 3장 관문 직전까지 진행한다(§3 S7).
4. **산출물** — 결과 폴더(기본 `e2e/out`, WebKit 은 `e2e/out/webkit`, `--out` 이면 그 폴더) 아래 report.json(시나리오별 단계·점검·측정값, `summary.counts` 에 등급별 합계, `env.browserMode` 에 헤드리스 셸/전체 Chrome 구분. 7차부터 `command`·`target`(HEAD·브랜치·작업 트리 변경 파일)·`outDir`·`env.engine`·`env.browserVersion`·`env.browserExecutable`·`setupError`·`summary.notRun`·`summary.passedWithSkips`·`summary.counts.skip`·`selectors.racedRechecks`), `e2e/out/screens/*.png`(실패 단계는 `FAIL-*`), `e2e/out/downloads/`(도록 HTML/JSON), `e2e/out/build.log`, `e2e/out/server.log`.

전체 소요: 약 71초(빌드 0.75초 + 시나리오 약 70초 — S4 36초가 가장 길다. 4차 66초·S4 31초에서 5차 회전 점검 4단계와 844×390 측정이 늘었다). 6차 팀장 통합 실행은 약 74초(빌드 0.8초, S4 39.7초 — `[D7-ROTATE-REVEAL]` 의 위치 측정 대기가 늘었다). 7차 마지막 실행(fix7)은 약 93초(S4 51.3초 — `[D7-NO-DRAG]` 의 회전 대기 1300ms × 2, S1 14.6초 — F1~F3 점검). 8차 중간(verify8): Chromium 약 90초(빌드 0.73초, S4 49.6초), Playwright WebKit 은 혼자 돌 때 약 169초(S4 78.4초 · S1 38.1초 — 같은 시나리오가 Chromium 보다 2~3배 느림), 다른 WebKit 실행과 겹친 09:16 실행은 약 209초(S4 97.8초). 8차 보강 중간(verify8b — `[D7-NO-DRAG]` 대조 회전을 늘 하고 `[JUMP-ROTATE]` 측정마다 프레임을 기다림): Chromium 약 96초(빌드 0.83초, S4 56.7초), WebKit 약 189초·187초(S4 91.4초·89.2초, S1 35.8초·37.9초). 8차 최종(verify8c — 프로필마다 새 브라우저 컨텍스트 대조가 더해지고, 판정 불가 실행은 시작 탐침이 상한 5초를 기다림): Chromium 헤드리스 셸 약 113초(빌드 0.94초, S4 66.8초), 전체 Chrome 약 112초(S4 68.1초), WebKit 약 206초·207초(S4 99.0초·102.5초, S1 38.7초·39.4초).

### WebKit 이 있는 기계에서 돌리기 (사람에게 넘기는 절차)

8차에 이 저장소의 에이전트 환경(리눅스 x64 컨테이너)에서 **실제로 성공한 순서**다. 저장소의 `package.json`·`package-lock.json` 은 바꾸지 않는다 — Playwright 패키지와 브라우저는 저장소 밖 폴더에 둔다(8차에도 두 파일은 바뀌지 않았다). 다른 기계(맥, 설치가 허용된 리눅스)에서도 같은 순서로 한다.

1. 기준 커밋을 맞춘다: `git checkout claude/claude-code-final-impl-p5clif && git pull` 로 브랜치 끝을 받고, `git diff --quiet dadaaa4 -- apps packages scripts e2e test package.json package-lock.json` 가 종료 코드 0(기준 코드와 같음)인지, `git status --short` 가 비었는지 본다. 그다음 `npm install`.
2. **하네스가 불러올 Playwright 1.63.0 패키지**를 저장소 밖에 준비한다. 이미 있으면 그대로 쓴다(8차: `/opt/node22/lib/node_modules/playwright` = 1.63.0, 재사용). 새 기계에서는 예:
   ```bash
   npm i -g playwright@1.63.0                                 # 전역 — 패키지가 놓이는 node_modules 폴더는 "$(npm root -g)"
   npm i --prefix "$HOME/pw-tools" playwright@1.63.0          # 또는 저장소 밖 폴더 — node_modules 폴더는 $HOME/pw-tools/node_modules
   ```
   `npx playwright install webkit` 처럼 **브라우저만** 받으면 하네스(`e2e/run.mjs` 는 `playwright` → `playwright-core` 를 `NODE_PATH` 로 찾는다)가 패키지를 찾지 못해 종료 코드 2 로 끝날 수 있다. 1.63.0 은 이 문서의 결과를 낸 판이다.
3. **같은 패키지의 `cli.js` 로** 브라우저를 받는다(브라우저 폴더는 엔진마다 따로 — 기존 폴더를 덮지 않게):
   ```bash
   PW_PKG="$(npm root -g)/playwright"                                          # 2단계에서 고른 패키지 위치
   PLAYWRIGHT_BROWSERS_PATH=/opt/pw-webkit node "$PW_PKG/cli.js" install webkit  # WebKit (8차: webkit-2359 = WebKit 26.6)
   sudo node "$PW_PKG/cli.js" install-deps webkit                              # 리눅스만 — apt 로 시스템 라이브러리(root). 맥은 필요 없음
   PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers node "$PW_PKG/cli.js" install chromium  # 같은 커밋 Chromium 비교용(이미 있으면 생략)
   ```
   8차 기록(docs/QA.md §12.10.1): 첫 내려받기는 네트워크 프록시가 `cdn.playwright.dev`·`playwright.download.prss.microsoft.com` 을 막아(403 `no rule or allowlist entry allows host`) 실패했고, 사용자 승인으로 이 두 호스트만 허용한 개인 환경으로 옮긴 뒤 성공했다. `install-deps` 전에는 공유 라이브러리 11개(`libgtk-4.so.1` 등)가 없어 WebKit 이 뜨지 않았다 — apt 새 설치 93 · 업그레이드 2(로그의 `Setting up` 95줄). 받은 실행 파일: `/opt/pw-webkit/webkit-2359/pw_run.sh`.
4. 같은 커밋에서 Chromium 과 WebKit 을 차례로, **실행마다 다른 결과 폴더**로 돌린다. `NODE_PATH` 는 2단계 패키지가 있는 `node_modules` 폴더, `PLAYWRIGHT_BROWSERS_PATH` 는 3단계에서 그 엔진을 받은 폴더와 **같게** 준다:
   ```bash
   NODE_PATH="$(npm root -g)" PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers npm run e2e -- --ports 8811-8819 --out /tmp/e2e-chromium
   NODE_PATH="$(npm root -g)" PLAYWRIGHT_BROWSERS_PATH=/opt/pw-webkit npm run e2e -- --engine webkit --ports 8811-8819 --out /tmp/e2e-webkit
   ```
   8차 명령은 `NODE_PATH=/opt/node22/lib/node_modules` 였다. 종료 코드를 적는다: 0 실패 없음(기본 실행은 Chromium·WebKit 모두 `[FAV-1]` 건너뜀 때문에 시나리오가 `pass-skip` — 통과로 세지 않음. `[FAV-1]` 404 를 판정하려면 Chromium 을 `E2E_CHROMIUM_PATH=<전체 Chrome 실행 파일>` 로 따로 돌린다 — 판정 가능 여부는 실행 시작 탐침이 정해 report `env.faviconCheck` 에 적는다) · 1 실패 · 2 Playwright 패키지·Chromium 을 못 찾음(2단계·`NODE_PATH`) · 3 WebKit 을 못 찾거나 못 띄움(3단계·`PLAYWRIGHT_BROWSERS_PATH`·`install-deps`) · 4 핵심 흐름 점검이 건너뜀 — `[D7-NO-DRAG]` 판정 불가(대조가 끝내 무효) 포함(통과 아님).
5. 결과를 보존한다: 실행마다 결과 폴더의 report.json 과 콘솔 출력 전체를 `e2e/runs/<시작 시각 UTC YYYYMMDDTHHMMZ>-<엔진>-<짧은 설명>/` 에 report.json·console.log 로 넣는다 — 덮어쓰지 않고, 넣기 전에 개인 정보를 grep 하고, 실행 조건이 보통과 다르면(동시 실행, 변이 빌드, 커밋 전 트리) note.txt 를 쓴다(규칙 [`../e2e/runs/README.md`](../e2e/runs/README.md)). 그다음 report.json 의 `env.browserVersion`·`env.os`·`target`(커밋·작업 트리 변경)·`summary`(시나리오 n/7·`passedWithSkips`·단계·error 점검·건너뜀)와 실패·건너뜀 점검 이름을 docs/PLAYTEST.md §8.1·§8.2 의 '자동' 칸, docs/QA.md 상태 표·§12.10 에 옮긴다. 실기기 칸에는 옮기지 않는다.
6. 실패가 나오면 점검을 느슨하게 하지 않는다. 같은 명령으로 다시 돌려 재현되는지 보고(재현 실행도 새 폴더로 보존), 같은 커밋의 Chromium 결과·탐침과 비교해 **제품 결함 / 하네스 / 환경 / 재현 안 됨(flaky-unconfirmed)** 으로 나눠 docs/QA.md 에 실행 폴더 이름과 함께 적는다(8차 예 — docs/QA.md §12.10.3: 스크롤 앵커링 때문에 면 탭이 빗나감은 제품, `[D7-NO-DRAG]` 의 '화면 밖' 대리 지표는 하네스, `[FAV-1]` 404 감지 불가는 환경, 동시 실행 중 한 번 난 `[JUMP-ROTATE]`·S5 초점 스크롤은 처음엔 재현 안 됨 → 부하 탐침으로 하네스 측정 시점). 제품 결함이면 재현 → 실패 테스트 → 수정 → 같은 명령으로 다시 확인한다. 같은 기계에서 E2E 를 동시에 돌리면 고정 대기를 쓰는 점검이 흔들릴 수 있으니 동시 실행 여부를 기록한다.
7. Playwright WebKit 은 컴퓨터에서 도는 WebKit 이다 — iPadOS Safari 와 엔진 계열만 같고 판·플랫폼(터치·가상 키보드·주소창·회전 이벤트)이 다르다. 그 결과로 iPad Safari 실기기 점검(docs/PLAYTEST.md §1.4·§8.3)을 대신하지 않는다.

### 파일

```
e2e/run.mjs                       진입점(Playwright 찾기·안내, 엔진 선택 --engine·환경 준비 실패 처리, 빌드·서버·시나리오·보고서·종료 코드, --ports·--out)
e2e/lib/summary.mjs               7차: 집계 규칙 — 시나리오 상태(fail > pass-skip > pass), 요약 줄, 핵심 흐름 태그, 종료 코드(0·1·3·4)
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
- **점검(check)** 은 세 등급: `error`(실패로 집계), `warn`(관찰만 — 종료 코드에 넣지 않음), `known`(이미 보고한 제품 버그 — 버그 ID 를 달고 기록만). 5차·6차·7차 실행에서 `known` 은 0개다.
- **건너뜀(skip, 7차)**: 점검의 전제를 만들지 못하면(예: `[D7-NO-DRAG]` 의 '회전 전 화면 밖' 전제, 판정할 수 없는 실행의 `[FAV-1]` 404 — 8차부터 WebKit 과 기본 헤드리스 셸 Chromium 모두) 사유와 함께 건너뜀으로 적는다. 건너뜀은 통과로 세지 않는다 — 건너뜀이 있는 시나리오의 상태는 `pass-skip` 이고 `summary.passed` 가 아니라 `summary.passedWithSkips` 에 들어가며, 요약 줄 첫머리에 건너뛴 태그를 먼저 적는다. 핵심 흐름 태그(`[F1-…]`~`[F6-…]`·`[D7-…]`, 또는 `skip(…, {core: true})`)가 건너뜀이면 실패가 없어도 종료 코드 4(fix7, `test/regression/wave7.e2e-harness.test.ts`).
- **미실행(not-run, 7차)**: 고른 엔진의 실행 파일이 없거나 띄우지 못하면 시나리오를 하나도 돌리지 않고 모두 `not-run` 으로 적는다(종료 코드 3). 통과로 세지 않는다.
- 해결이 확인된 지적은 **회귀 점검(`error`)** 으로 올린다. 점검 이름 앞에 ID 를 붙인다: `[E2E-n]`(2차 관찰), `[LAND-1]`·`[FAV-1]`·`[R3-CLIENT-ROTATE-MOVE-FOCUS]`·`[R3-CLIENT-SPARSE-STATUS]`·`[NEG-CONTRACTION]`·`[E2E-ch3]`·`[TENSE]`(4차), `[LAND-FIT]`(5차 결정 7 — 휴대폰 가로 첫 행동 버튼이 첫 화면 안)·`[JUMP-ROTATE]`(5차 결정 9 — 빠른 이동 회전 초점, R4-CLIENT-JUMPNAV-ROTATE-FOCUS 회귀 점검), `[D7-ROTATE-REVEAL]`(6차 팀장 통합, 결정 D7 — 회전 전·가로·세로 복귀 모두 초점 이동 버튼이 화면 안).
- 명령을 보내는 모든 조작은 화면 변화가 아니라 **그 좌석 소켓이 받은 영수증**(`{t:'receipt', receipt.status:'committed'}`)으로 확인한다.
- 부드러운 스크롤(`scrollIntoView({behavior:'smooth'})`)을 쓰는 곳(로비 오류 끌어오기, 바로 가기 링크)은 위치가 100ms 간격으로 세 번 같아질 때까지 기다린 뒤 잰다. `[D7-ROTATE-REVEAL]` 의 초점 요소 위치(`focusSight`)는 회전 뒤 `settle(400)` 에 더해 400ms 를 먼저 기다리고(클라이언트가 창 크기 변화가 가라앉은 뒤 `SIGHT_SETTLE_MS` 500 + 50ms 에 보이게 하므로), 그 뒤 위치·scrollY 가 120ms 간격으로 세 번 같아질 때까지(최대 25회 ≈ 3초) 잰다.
- **`[D7-NO-DRAG]` 대칭 판정(8차/d7anchor → d7ctl → patch8c)**: 초점 조작을 문서 아래 끝 스크롤로 화면 밖에 둔 뒤 회전 → 되돌림(각 1300ms)을 하고, 같은 출발점(scrollY·문서 높이·뷰포트)에서 초점을 뺀(body) **대조 회전 두 가지**를 늘 한다 — 같은 페이지 대조(`noDragControl`)와, 같은 프로필의 **새 브라우저 컨텍스트**에서 로비 → 1인 연습으로 같은 화면을 새로 연 **새 컨텍스트 대조**(`noDragFreshControl` — 과거 조작 `past-*` 에 초점이 간 적이 없음을 focusin 기록으로 확인, 8차 patch8c R8C-D7-STALE-MEMORY-CONTROL-HOLLOW-PASS). 같은 페이지 대조는 blur 만 하므로 끌림의 원인이 blur 뒤에도 남으면(마지막 초점 조작의 열쇠를 기억했다가 resize 때 scrollBy — review8c 변이 `dist-stale`) 대조도 똑같이 끌려 헛통과였다. 새 컨텍스트 대조는 초점 이력만 빼고 엔진 상태는 본 페이지와 맞춘다: Playwright WebKit 26.6 은 부드러운 스크롤(`scrollIntoView({behavior:'smooth'})`)을 한 번이라도 한 문서에서는 그 뒤 창 크기 변화 때 스크롤 앵커링 보정을 하지 않으므로(patch8c 탐침: iPad 새 문서 871 → 가로 794, 부드러운 스크롤 한 번 뒤 871 → 871 — 초점과 무관, Chromium 은 차이 없음), 본 페이지에 그 이력이 있으면(초점 회전 직전 `window.__e2eSmoothSiv` 누계) 새 페이지도 초점 없이 body 를 부드럽게 맨 위로 한 번 스크롤하고, 이력(있음·없음)이 다르면 그 대조는 무효다. 판정(`noDragVerdict`)은 `detail.verdict.verdict` 셋 중 하나다: `control`(통과) — 두 단계 모두 scrollIntoView 0회 · 같은 조작에 초점 · 두 대조 모두 유효하고 **모든 단계**(가로·세로 복귀)의 scrollY 가 두 대조 각각과 ±1px(`NO_DRAG_CONTROL_TOLERANCE_PX`) 안. `fail` — 필수 조건이 깨졌거나 유효한 대조 어느 하나와 한 단계라도 다름(그 조작이 화면 밖이어도). `undecidable` — 다른 데는 없지만 대조 하나라도 무효(같은 출발 scrollY 로 `NO_DRAG_CONTROL_ATTEMPTS` 3회까지 다시 맞춰도)이고 엄격 조건(두 단계 모두 화면 밖)만 맞음 → 핵심 흐름 건너뜀(`skip(…, { core: true })`, 통과로 세지 않음, 종료 코드 4). 엄격 조건이 깨졌는데 대조가 무효면 `fail`. 실측(patch8c, 음성 대조 — 제품 결과 아님): 끌림 없이 resize 마다 문서 끝 1px 를 붙이는 변이(`dist-doconly`) Chromium S4 → 두 대조 모두 3/3회 무효, 판정 불가 2/2 · 실패 0 · **종료 코드 4**(`e2e/runs/20261202T1419Z-chromium-patch8c-s4-negctl-doconly/`); blur 뒤에도 남는 끌림 변이(`dist-stale`)는 같은 페이지 대조와는 같고 새 컨텍스트 대조와 달라 두 엔진 ✕(`e2e/runs/20261202T1408Z-webkit-patch8c-s4-negctl-stale/`·`e2e/runs/20261202T1411Z-chromium-patch8c-s4-negctl-stale/`, 고치기 전 하네스로는 WebKit 종료 0 헛통과 — `e2e/runs/20261202T1350Z-webkit-patch8c-s4-negctl-stale-prefix/`). 8차 d7anchor 까지는 대조가 무효면 엄격 조건만으로 `strict` 통과였다(d7ctl 이 없앰 — R8B-D7-INVALID-CONTROL-STRICT-PASS). 기록: report.json S4 `profiles[].rotation.noDrag` 의 `verdict`(`phases`·`diffs` = 같은 페이지 대조, `freshPhases`·`freshDiffs` = 새 컨텍스트 대조)·`control.tries`·`fresh.tries`·`fresh.focusLog`·`fresh.smoothHistory`·`mainSmooth`. 7차~8차 중간에는 대조 회전을 엄격 조건이 깨질 때만 돌렸다(webkit8) — 그래서 Chromium 에서 초점 때문에 생긴 이동(두 단계 모두 화면 밖)을 놓쳤다(docs/QA.md §12.10.3 W8-D7-CHROMIUM-ANCHOR).
- **`[FAV-1]` 404 의 판정 가능 조건(8차/favcap → patch8c)**: 실행 파일 이름이 아니라 **실행 시작 탐침**으로 정한다 — `e2e/run.mjs` 가 브라우저를 띄운 뒤(빌드·시나리오 전) `e2e/lib/helpers.mjs` `probeFaviconCapability` 가 127.0.0.1 임시 포트에 작은 서버를 띄워 아이콘 링크 없는 페이지를 새 컨텍스트에서 열고, (1) 서버가 `/favicon.ico` 요청을 받았는지 (2) 시나리오와 같은 감시(콘솔·HTTP 응답)가 그 404 를 잡았는지 센다(상한 `FAVICON_PROBE_CAP_MS` 5000ms, 재시도 없음). `faviconProbeMode` 는 그 숫자만 본다 — 둘 다 1건 이상일 때만 판정 가능(전체 Chrome 158 실측), 아니면 비핵심 건너뜀(`skip(…, 사유)`) — 기본 헤드리스 셸·WebKit 26.6·이름만 chrome 인 헤드리스 셸 래퍼는 0건이라 판정 불가(R8B-FAV1-PATH-NAME-FORGEABLE 해결). 예전 경로 이름 추정(`faviconCheckMode`)은 report `env.faviconCheck.pathGuess` 에 참고로만 남고(`usedForVerdict: false`, 탐침과 다르면 `pathMismatch`), 판정 여부·사유·탐침 기록은 `env.faviconCheck`, 동작 설명은 `env.browserMode`. 판정할 수 없는 실행이라도 404 를 실제로 잡으면 실패다. **판정 가능은 실행 단위다**(8차 patch8c, R8C-FAV1-PER-SCENARIO-CACHE): 전체 Chrome 은 `/favicon.ico` 실패를 브라우저 전역·주소별로 캐시해, 같은 실행에서 방 서버 주소를 처음 연 페이지만 요청하고 그 뒤 컨텍스트는 다시 요청하지 않는다. 그래서 `monitor` 가 브라우저마다 출처를 처음 연 페이지를 적고, `consoleErrorsCheck` 가 0건 점검 이름에 증거 범위(`faviconEvidence` — `first`: 처음 연 페이지가 그 시나리오 감시 안에 있음 → 0건이 증거 / `cached`: 다른 시나리오의 페이지가 먼저 열었음 → '이 시나리오만의 증거 아님' / `unknown`)를 단다. 통과 조건(0건)은 그대로다.
- **렌더링 프레임 뒤 측정(8차/flaky8)**: 창 크기를 바꾸거나 Tab 으로 옮긴 뒤 화면 상태를 재는 점검은 고정 대기 뒤에 `nextFrames(page)`(rAF 2회 — 사용자가 보는 프레임, 상한 `NEXT_FRAMES_CAP_MS` 5000ms 를 넘으면 그 단계 실패, 재시도 없음)를 기다린 다음 잰다 — S4 `jumpRotate` 의 세 측정(settle 400ms 그대로 → `nextFrames` → 측정), S5 `tabTo`(목표에 닿으면 `nextFrames` 뒤 다시 재서 그 값으로 초점 링·화면 안·가림을 점검, 그 사이 초점이 옮겨 가면 실패, 키 직후 값과 다르면 `inViewportAtKey` 로 기록). 판정 조건·`inViewport` 식은 바꾸지 않았다. 근거: Playwright WebKit 26.6 은 `setViewportSize` 뒤 resize·미디어 쿼리 change 와 그 렌더를, Tab 초점 뒤 '보이게 스크롤'을 다음 렌더링 갱신·레이아웃 뒤로 미루고, 부하 때 하네스가 그보다 먼저 쟀다(docs/QA.md §12.10.3 W8V-*).
- 기준은 결과에 맞춰 바꾸지 않는다. LAND-1 목표(휴대폰 가로 ≤1.2화면, iPad 가로 ≤1.0화면)는 4차 팀장 지시값이다. 5차 결정 7(휴대폰 가로 863×360·844×390 에서 첫 행동 버튼 bottom ≤ 화면 높이)은 클라이언트 수정으로 달성되어, 3차부터 '첫 화면 안' 관찰(`warn`)이던 휴대폰 가로 점검을 `[LAND-FIT]` 회귀 점검(`error`)으로 올렸다(844×390 은 같은 컨텍스트에서 `setViewportSize` 로 크기만 바꿔 잰다). 다른 프로필의 '[새 배치] 첫 화면 안'은 관찰(`warn`) 그대로다.

### 셀렉터 정책

`data-testid` 를 먼저 찾고, 없거나 바뀌면 **역할·접근성 이름(글자)** 으로 대체한다(`e2e/lib/helpers.mjs` 의 `pick`). 어떤 전략으로 찾았는지는 report.json `selectors.byStrategy` 에 남는다.
8차 최종(verify8c): 조회 341번, **대체 0번**, 경쟁 재확인 Chromium 1 · WebKit 6·5 · 전체 Chrome 2. 7차 마지막 실행(fix7): 조회 337번, **대체 0번**, 경쟁 재확인(`selectors.racedRechecks` — testid 가 그려지는 순간을 놓친 첫 조회를 다시 확인해 바로잡은 횟수, 7차/e2e7 신설) 1번. 5차 실행: 조회 329번, **대체(fallback) 0번**(두 번 모두, 4차와 같음). 빠른 이동 회전 점검(`[JUMP-ROTATE]`)은 `[data-testid=past-jump|future-jump] a` 를 바로 찾는다(조회 기록에 넣지 않음 — 없으면 단계 실패). 4차에 클라이언트가 붙인 testid 를 후보 맨 앞에 넣었다 — `future-raw`, `future-title`, `future-save-review`, `future-submit`(`data-paper-id`), `future-advance`, `future-verdict`(`data-verdict`, 안의 `.fx-verdict-main` 글자를 읽음), `future-face-<면 id>`(면 이름 → id 표 `FACE_ID`: 앞면 front · 안쪽 들여다보기 inside · 윗면 top · 밑면 bottom · 출토 맥락 site · 안쪽 면 back · 동/북/서쪽 면 east/north/west), `catalog-back`. 그 밖에 testid 로 찾는 곳: `room-code`, `seat-switch-past|future`, `future-screen`, `future-part-<부위 이름>`, `catalog`, `catalog-print`, `catalog-save-html|json`, `catalog-reopen`, `lobby-*`, `past-*`(`past-action-<type>` + `data-payload`, `past-move-<칸>`), `tut-guide`·`tut-now`·`tut-switch`, `past-jump`, `future-review-optional`, `future-preserve`, `conn-banner`, `[data-parse-kind]`.
testid 가 없어 처음부터 역할·CSS 로 찾는 곳(대체 아님): `region "실시간 해석"`, `region "≡ 증거 보드"`, `region "⚖ 심사서"`(S6), 전시실 `tab`, 빚 `.past-debts`·`.fx-debts`. 7차 S1 B 의 뜻 확정 방식 라디오(`meaning-tiles-radio`)·타일(`tile`)은 역할로 찾는다.

## 2. 환경

| 항목 | 값 |
|---|---|
| OS | Linux 6.18.44 (linux/x64), 헤드리스 — 8차 report.json `env.os` 는 `Linux 6.18.44-fc-v1098`(7차 `-fc-v1045`, 5차 `-fc-v880`), 4 CPU |
| Node | v22.23.5 |
| Playwright | 1.63.0 (`/opt/node-tools/node_modules/playwright` — `NODE_PATH=/opt/node22/lib/node_modules` 의 `playwright` 가 그곳을 가리키는 심볼릭 링크. 5차~8차 실행 모두 이 패키지. 8차 WebKit 도 이 패키지의 `cli.js` 로 받음 — 저장소 `package.json` 에는 없음) |
| 브라우저 엔진 | 7차부터 `--engine` 으로 고름(기본 chromium). Chromium 158.0.8127.36 (`PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers`). 기본 = 헤드리스 셸(`chromium_headless_shell-1243`), 전체 Chrome 실행 = `E2E_CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome`(헤드리스 모드 — 환경의 sh 래퍼가 `real/chrome-linux64/chrome` 을 띄움). WebKit 은 아래 줄 |
| WebKit | **8차**: WebKit 26.6(Playwright 1.63.0 의 webkit-2359), `PLAYWRIGHT_BROWSERS_PATH=/opt/pw-webkit`, 실행 파일 `/opt/pw-webkit/webkit-2359/pw_run.sh`(헤드리스 WPE MiniBrowser) — 사용자 승인 뒤 설치, 시스템 의존성은 `install-deps webkit`(docs/QA.md §12.10.1). iPad·iPhone Safari 실기기 동작은 여전히 미검증. 7차: 설치 안 됨(설치 시도는 권한 정책으로 거부) → 환경 준비 실패(종료 코드 3, 미실행) |
| 방 서버 | `apps/server/src/main.ts`, 127.0.0.1:9241(8차 마지막 verify8c `--ports 9241-9249`, 보강 중간 verify8b 9131, 8차 중간 verify8 9001, 7차 8951, 5차 8831), `CAGE_DB=:memory:`, 정적 파일은 결과 폴더 아래 `dist`(기본 `e2e/out/dist`) |
| 로케일 | `ko-KR` |
| 클라이언트·엔진 | 8차 최종: `dadaaa4` 로 커밋할 작업 트리(HEAD `2a19d30` + 미커밋 favcap·d7ctl·patch8c 하네스·테스트 변경 — report.json `target.dirty: true`, 제품 코드는 HEAD 그대로, 전용 빌드 index-DO1LUmQM.js(md5 `5205cf4f…`) · index-D4Y0svhQ.css). 8차 보강 중간(verify8b): 코드 `7077621` + 미커밋 9파일, HEAD `2484973`, 같은 번들. 8차 중간(verify8): `0933063` + 미커밋 변경, 전용 빌드 index-DSxKxR9o.js(md5 `78cd6917…`). 7차: 7차 코드 커밋 `83972a1` 과 같은 소스(실행 당시 작업 트리 `527c1a2` + 7차 변경 — report.json `target.dirty: true`, 7차는 apps·packages 변경 0줄). 5차 기록 당시: 작업 트리(기준 커밋 c227de2 + 5차 파서·사전(parser5)·과거 화면 낮은 배치(client5) 수정, 그때 커밋 전) |

### 에뮬레이션 프로필 (Playwright `devices` — 7차까지 결과의 엔진은 모두 Chromium, 8차부터 같은 프로필을 WebKit 으로도 돌림)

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

'프로필 기본 엔진' 열은 Playwright 프로필의 기본값이다. 하네스는 프로필의 엔진을 따르지 않고 `--engine` 으로 고른 엔진 하나로 모든 프로필을 돌린다 — 기본(chromium)이면 iPad·iPhone 프로필도 Chromium 으로, `--engine webkit` 이면 Pixel·Galaxy 프로필도 WebKit 으로 돈다.
회전은 같은 컨텍스트에서 `page.setViewportSize` 로 세로 ↔ 같은 기기 가로 프로필의 뷰포트(Pixel 7: 412×839 ↔ 863×360, iPad: 810×1080 ↔ 1080×810)를 오간다. 실제 기기 회전(방향 이벤트·주소창 변화)과는 다르다.
iPad·iPhone 프로필은 화면 크기·DPR·터치·UA 만 흉내 낸 것이다. Safari(WebKit)의 레이아웃·`100dvh`·가상 키보드·입력 확대·`<dialog>` 동작은 이 결과로 보장되지 않는다. M-phone-390 의 844px 높이는 주소창·도구 막대가 없는 화면 전체 높이라 실제 Safari 보다 세로가 넉넉하다.

## 3. 시나리오 결과 (8차 마지막 실행 — 8차/verify8c 2026-12-02 UTC · 기본 실행 Chromium·Playwright WebKit 모두 실패 0, 시나리오 '통과' 0/7 — `[FAV-1]` 건너뜀으로 모두 `pass-skip` · 전체 Chrome 실행 파일 7/7)

같은 트리·같은 번들(JS index-DO1LUmQM.js md5 `5205cf4f3006121405612e318889224f` — verify8b 와 같음)로 네 번을 차례로 돌렸다(각 실행 직전·중(15초마다)·뒤 `ps`·`lsof` 로 다른 E2E·브라우저 0 확인 — verify8c). 'pass-skip' 은 실패는 없지만 건너뜀(`[FAV-1]` 404 — 시작 탐침 0건이라 이 실행으로는 0건을 판정할 수 없음)이 있는 상태로, **통과로 세지 않는다**. 셀렉터 조회 341번(verify8b 337번 + 새 컨텍스트 대조 두 번의 로비 → 1인 연습 조회 4번) · 대체 0번(경쟁 재확인 Chromium 1 · WebKit 6·5 · 전체 Chrome 2).

| ID | 내용 | Chromium 158.0.8127.36 헤드리스 셸 14:29:14~14:31:07(`e2e/runs/20261202T1429Z-chromium-final8c/`) — 상태 · 단계 · 점검(error) · 건너뜀 · 시간 | WebKit 26.6 1회째 14:32:06~14:35:31(`e2e/runs/20261202T1432Z-webkit-final8c/`) — 같은 순서 | WebKit 2회째 14:35:40~14:39:07(`e2e/runs/20261202T1435Z-webkit-final8c-2/`) — 같은 순서 | 전체 Chrome 실행 파일 14:39:12~14:41:05(`e2e/runs/20261202T1439Z-chromium-final8c-fullchrome/`) — 같은 순서 |
|---|---|---|---|---|---|
| S1 | 두 사람 실플레이 — 과거 = Pixel 7 에뮬, 미래 = iPad (gen 7) 에뮬, 분리된 컨텍스트 2개(`[F1-CTX]`), A 자유 문장·시험 되감기 대화(`[F3-*]`), B 타일 뜻 확정(`[F2-TILES]`) | pass-skip · 36/36 · 39/39 · 1 · 14.7초 | pass-skip · 36/36 · 39/39 · 1 · 38.7초 | pass-skip · 36/36 · 39/39 · 1 · 39.4초 | **통과** · 36/36 · 40/40 · 0 · 14.9초 |
| S2 | 1인 연습(연습 안내) → 1장 관문 → 도록(표시·인쇄·HTML/JSON 저장 — `[F6-*]`, 8차: 저장 뒤 화면 안내가 `다운로드를 요청했습니다. 브라우저의 다운로드 목록을 확인하세요.` 인지 2점검 추가) | pass-skip · 15/15 · 12/12 · 1 · 4.3초 | pass-skip · 15/15 · 12/12 · 1 · 13.3초 | pass-skip · 15/15 · 12/12 · 1 · 12.4초 | **통과** · 15/15 · 13/13 · 0 · 4.8초 |
| S3 | 재접속(이어하기) + 로비 오류 문구 | pass-skip · 9/9 · 13/13 · 1 · 3.9초 | pass-skip · 9/9 · 13/13 · 1 · 9.3초 | pass-skip · 9/9 · 13/13 · 1 · 8.4초 | **통과** · 9/9 · 14/14 · 0 · 4.4초 |
| S4 | 기기 매트릭스 4프로필 × 5화면 + 회전(상태·초점·빠른 이동·초점 요소 화면 안·화면 밖이던 초점으로 끌려가지 않음 — 같은 페이지·새 컨텍스트 두 대조) + LAND-1·LAND-FIT | pass-skip · 52/52 · 109/109 · 4 · 66.8초 (관찰 3) | pass-skip · 52/52 · 109/109 · 4 · 99.0초 (관찰 3) | pass-skip · 52/52 · 109/109 · 4 · 102.5초 (관찰 3) | **통과** · 52/52 · 113/113 · 0 · 68.1초 (관찰 3) |
| S5 | 키보드 전용(Tab/Shift+Tab/Enter/Space/화살표) | pass-skip · 12/12 · 26/26 · 1 · 4.6초 | pass-skip · 12/12 · 26/26 · 1 · 9.3초 | pass-skip · 12/12 · 26/26 · 1 · 9.6초 | **통과** · 12/12 · 27/27 · 0 · 5.0초 |
| S6 | 색 비의존 + 심사서·해석 상태 | pass-skip · 17/17 · 30/30 · 1 · 5.9초 | pass-skip · 17/17 · 30/30 · 1 · 15.3초 | pass-skip · 17/17 · 30/30 · 1 · 14.5초 | **통과** · 17/17 · 31/31 · 0 · 6.2초 |
| S7 | 3장(정원) 관문 긴 버튼 + 관문 통과 + 도록 마지막 면 | pass-skip · 10/10 · 55/55 · 1 · 6.2초 (관찰 2) | pass-skip · 10/10 · 55/55 · 1 · 13.7초 (관찰 2) | pass-skip · 10/10 · 55/55 · 1 · 13.1초 (관찰 2) | **통과** · 10/10 · 56/56 · 0 · 7.0초 (관찰 2) |
| 합계 | | **통과 0/7**(pass-skip 7) · **151/151** · **284/284** · 10(모두 `[FAV-1]`, 핵심 0) · 경고 0(관찰 5) · 약 113초 · 종료 코드 0 | **통과 0/7**(pass-skip 7) · 151/151 · 284/284 · 10(핵심 0) · 경고 0(관찰 5) · 약 206초 · 종료 코드 0 | **통과 0/7**(pass-skip 7) · 151/151 · 284/284 · 10(핵심 0) · 경고 0(관찰 5) · 약 207초 · 종료 코드 0 | **통과 7/7** · 151/151 · 294/294 · 0 · 경고 0(관찰 5) · 약 112초 · 종료 코드 0 |

건너뜀 10건은 시나리오마다 `[FAV-1] /favicon.ico 404 없음` 1개(S4 는 프로필 4개마다)다. 판정 가능 여부는 실행 시작 탐침이 정했다(§1 판정 규칙) — 헤드리스 셸 Chromium 은 서버 `/favicon.ico` 0건 · 감시 0건 · 5099ms 시간 초과, WebKit 은 0건 · 5198 · 5218ms 시간 초과라 판정 불가로 건너뛰었고, 전체 Chrome 은 서버 1건(첫 요청 99ms) · 감시 1건 · 154ms 로 판정 가능이라 10건을 점검해 모두 ✓ 였다. 그 10건 가운데 '0건이 증거'인 것은 이 브라우저에서 방 서버 주소를 처음 연 S1 past 1건이고, 나머지 9건은 파비콘 실패 캐시라 점검 이름에 '이 시나리오만의 증거 아님'이 붙는다(통과 조건 0건은 그대로 — patch8c). `[FAV-1]` 아이콘 링크 점검(S4 4개, error)은 네 실행 모두 통과. 예전 경로 이름 추정(`pathGuess`)은 헤드리스 셸·WebKit false · 전체 Chrome true 로 탐침과 같아 `pathMismatch` 는 없다(판정에는 쓰지 않음).
기록값: S4 `[D7-NO-DRAG]` 은 네 실행 모두 verdict control — Chromium(헤드리스 셸·전체 Chrome 같음) Pixel 7 2212 → 1370 → 2212 · iPad 872 → 795 → 851, WebKit(두 번 같음) Pixel 7 2201 → 1363 → 884 · iPad 871 → 871 → 671 이 같은 페이지 대조와도, 새 컨텍스트 대조와도 차 0(두 대조 모두 첫 시도 1/3 에 유효, 새 페이지의 `past-*` 초점 0건). WebKit Pixel 7 은 세로 복귀에서 버튼이 화면 안이라 엄격 조건은 false 지만 두 대조와 같아 통과다. WebKit S5 의 `inViewportAtKey` 0건(두 번).

이전 기록 — **8차 보강 중간 재검증**(8차/verify8b, 2026-12-02 12:01~12:10 UTC, `--ports 9131-9139` — favcap·d7ctl·patch8c 전 하네스. `[FAV-1]` 판정 가능 여부를 실행 파일 경로 이름으로 정하고, `[D7-NO-DRAG]` 은 같은 페이지 대조 하나로 판정하며 대조가 무효면 엄격 조건으로 닫던 판이다 — 숫자는 위 기본 실행과 같다):

같은 번들로 세 번을 차례로 돌렸다(각 실행 직전·중·뒤 `ps` 로 다른 E2E·브라우저 0 확인 — verify8b). 'pass-skip' 은 실패는 없지만 건너뜀(`[FAV-1]` 404 — 이 실행으로는 0건을 판정할 수 없음)이 있는 상태로, **통과로 세지 않는다**. 셀렉터 조회 337번 · 대체 0번(경쟁 재확인 Chromium 0 · WebKit 7·6).

| ID | 내용 | Chromium 158.0.8127.36 헤드리스 셸 12:01:52~12:03:28(`e2e/runs/20261202T1201Z-chromium-final8b/`) — 상태 · 단계 · 점검(error) · 건너뜀 · 시간 | WebKit 26.6 1회째 12:03:44~12:06:53(`e2e/runs/20261202T1203Z-webkit-final8b/`) — 같은 순서 | WebKit 2회째 12:07:01~12:10:08(`e2e/runs/20261202T1207Z-webkit-final8b-2/`) — 같은 순서 |
|---|---|---|---|---|
| S1 | 두 사람 실플레이 — 과거 = Pixel 7 에뮬, 미래 = iPad (gen 7) 에뮬, 분리된 컨텍스트 2개(`[F1-CTX]`), A 자유 문장·시험 되감기 대화(`[F3-*]`), B 타일 뜻 확정(`[F2-TILES]`) | pass-skip · 36/36 · 39/39 · 1 · 13.6초 | pass-skip · 36/36 · 39/39 · 1 · 35.8초 | pass-skip · 36/36 · 39/39 · 1 · 37.9초 |
| S2 | 1인 연습(연습 안내) → 1장 관문 → 도록(표시·인쇄·HTML/JSON 저장 — `[F6-*]`, 8차: 저장 뒤 화면 안내가 `다운로드를 요청했습니다. 브라우저의 다운로드 목록을 확인하세요.` 인지 2점검 추가) | pass-skip · 15/15 · 12/12 · 1 · 4.2초 | pass-skip · 15/15 · 12/12 · 1 · 14.2초 | pass-skip · 15/15 · 12/12 · 1 · 12.1초 |
| S3 | 재접속(이어하기) + 로비 오류 문구 | pass-skip · 9/9 · 13/13 · 1 · 3.8초 | pass-skip · 9/9 · 13/13 · 1 · 7.9초 | pass-skip · 9/9 · 13/13 · 1 · 8.6초 |
| S4 | 기기 매트릭스 4프로필 × 5화면 + 회전(상태·초점·빠른 이동·초점 요소 화면 안·화면 밖이던 초점으로 끌려가지 않음) + LAND-1·LAND-FIT | pass-skip · 52/52 · 109/109 · 4 · 56.7초 (관찰 3) | pass-skip · 52/52 · 109/109 · 4 · 91.4초 (관찰 3) | pass-skip · 52/52 · 109/109 · 4 · 89.2초 (관찰 3) |
| S5 | 키보드 전용(Tab/Shift+Tab/Enter/Space/화살표) | pass-skip · 12/12 · 26/26 · 1 · 4.6초 | pass-skip · 12/12 · 26/26 · 1 · 9.3초 | pass-skip · 12/12 · 26/26 · 1 · 9.2초 |
| S6 | 색 비의존 + 심사서·해석 상태 | pass-skip · 17/17 · 30/30 · 1 · 5.8초 | pass-skip · 17/17 · 30/30 · 1 · 15.1초 | pass-skip · 17/17 · 30/30 · 1 · 14.6초 |
| S7 | 3장(정원) 관문 긴 버튼 + 관문 통과 + 도록 마지막 면 | pass-skip · 10/10 · 55/55 · 1 · 6.3초 (관찰 2) | pass-skip · 10/10 · 55/55 · 1 · 13.6초 (관찰 2) | pass-skip · 10/10 · 55/55 · 1 · 13.4초 (관찰 2) |
| 합계 | | **통과 0/7**(pass-skip 7) · **151/151** · **284/284** · 10(모두 `[FAV-1]`, 핵심 0) · 경고 0(관찰 5) · 약 96초 · 종료 코드 0 | **통과 0/7**(pass-skip 7) · 151/151 · 284/284 · 10(핵심 0) · 경고 0(관찰 5) · 약 189초 · 종료 코드 0 | **통과 0/7**(pass-skip 7) · 151/151 · 284/284 · 10(핵심 0) · 경고 0(관찰 5) · 약 187초 · 종료 코드 0 |

건너뜀 10건은 시나리오마다 `[FAV-1] /favicon.ico 404 없음` 1개(S4 는 프로필 4개마다)다 — Chromium 기본 헤드리스 셸과 WebKit 모두 아이콘 링크가 없어도 `/favicon.ico` 를 요청하지 않아 판정할 수 없다(§1 판정 규칙, §6 FAV-1). 8차 중간까지 Chromium 은 이 10건을 통과로 셌다(294/294 — review8 R8-FAV1-CHROMIUM-HOLLOW-PASS) — d7anchor 가 건너뜀으로 바꿔 '통과'가 7/7 → 0/7, error 점검 294 → 284 가 되었다(점검을 지운 것이 아니라 판정 불가를 통과로 세지 않게 한 것). 같은 시나리오의 `[FAV-1]` 아이콘 링크 점검(S4 4개, error)은 세 실행 모두 통과. `[FAV-1]` 404 는 전체 Chrome 실행 파일로 S3 만 판정했다 — 같은 번들 ✓(404 0건), 아이콘 링크 한 줄을 뺀 빌드 ✕(404 1건)(d7anchor 10:37, `e2e/runs/20261202T1037Z-chromium-d7anchor-s3-fullchrome-fav/` · `e2e/runs/20261202T1037Z-chromium-d7anchor-s3-fullchrome-negctl-noicon/`).
기록값: S4 `[D7-NO-DRAG]` 은 세 실행 모두 verdict control — Chromium Pixel 7 1370/2212 · iPad 795/851, WebKit Pixel 7 1363/884 · iPad 871/671(두 번 같음)이 초점 없는 대조 회전과 차 0. WebKit S5 의 `inViewportAtKey`(키 직후와 프레임 뒤의 '화면 안' 판정이 다른 정지) 0건(두 번). 7차 대비 점검 수: S2 11 → 12(화면 안내 +2, `[FAV-1]` −1), 다른 시나리오는 `[FAV-1]` 404 가 건너뜀으로 빠져 1개씩(S4 는 4개) 줄었다.

이전 기록 — **8차 중간 재검증 Chromium**(8차/verify8, 09:14:19.771~09:15:49.570 UTC, `--ports 9001-9009` — d7anchor·flaky8 전 트리), 빌드 0.73초 포함 약 90초, 보고서 `e2e/runs/20261202T0914Z-chromium-final/`. 셀렉터 조회 337번 · 대체 0번 · 경쟁 재확인 0번.

| ID | 내용 | 결과 | 단계 | 점검(error) | 경고(warn) | 알려진 문제 | 건너뜀 | 시간 |
|---|---|---|---|---|---|---|---|---|
| S1 | 두 사람 실플레이 — 과거 = Pixel 7 에뮬, 미래 = iPad (gen 7) 에뮬, 분리된 컨텍스트 2개(`[F1-CTX]`), A 자유 문장·시험 되감기 대화(`[F3-*]`), B 타일 뜻 확정(`[F2-TILES]`) | **통과** | 36/36 | 40/40 | 0 | 0 | 0 | 14.6초 |
| S2 | 1인 연습(연습 안내) → 1장 관문 → 도록(표시·인쇄·HTML/JSON 저장 — `[F6-*]`, 8차: 저장 뒤 화면 안내가 `다운로드를 요청했습니다. 브라우저의 다운로드 목록을 확인하세요.` 인지 2점검 추가) | **통과** | 15/15 | 13/13 | 0 | 0 | 0 | 4.2초 |
| S3 | 재접속(이어하기) + 로비 오류 문구 | **통과** | 9/9 | 14/14 | 0 | 0 | 0 | 4.0초 |
| S4 | 기기 매트릭스 4프로필 × 5화면 + 회전(상태·초점·빠른 이동·초점 요소 화면 안·화면 밖이던 초점으로 끌려가지 않음) + LAND-1·LAND-FIT | **통과** | 52/52 | 113/113 | 0 (관찰 3) | 0 | 0 | 49.6초 |
| S5 | 키보드 전용(Tab/Shift+Tab/Enter/Space/화살표) | **통과** | 12/12 | 27/27 | 0 | 0 | 0 | 4.3초 |
| S6 | 색 비의존 + 심사서·해석 상태 | **통과** | 17/17 | 31/31 | 0 | 0 | 0 | 5.4초 |
| S7 | 3장(정원) 관문 긴 버튼 + 관문 통과 + 도록 마지막 면 | **통과** | 10/10 | 56/56 | 0 (관찰 2) | 0 | 0 | 6.4초 |
| 합계 | | **7/7** | **151/151** | **294/294** | **0** (관찰 5) | **0** | **0** | 약 90초 |

(위 8차 중간 표) 7차 대비: S2 점검 11 → 13(`[F6-SAVE-HTML]`·`[F6-SAVE-JSON]` 화면 안내 각 1), 합계 292 → 294. 다른 시나리오의 단계·점검 수는 같다. 294 안의 `[FAV-1] /favicon.ico 404 없음` 10개는 헤드리스 셸이 `/favicon.ico` 를 요청하지 않아 실질 판정이 아니었다(review8 R8-FAV1-CHROMIUM-HOLLOW-PASS — 뒤에 d7anchor 가 건너뜀으로 바꿈, 위 최종 표). 같은 트리의 다른 Chromium 전체 실행(webkit8 08:52:19, client8 09:06:28, review8 09:20:45)도 7/7 · 151/151 · 294/294.

### Playwright WebKit 결과 (8차 — 리눅스 헤드리스 WebKit 26.6, iPad Safari 실기기 아님)

최종 값은 위 첫 표(verify8c 의 WebKit 두 실행)다. 그다음 표가 보강 중간 verify8b 의 WebKit 두 실행이다. 아래는 8차 중간 재검증(verify8)의 두 WebKit 실행이다 — d7anchor·flaky8 수정 전 트리라 판정 방식이 다르다(`[D7-NO-DRAG]` 은 엄격 조건이 깨질 때만 대조, `[JUMP-ROTATE]`·S5 는 프레임을 기다리지 않고 잼).

verify8 의 두 실행(같은 트리·같은 번들)의 시나리오별 값이다. 'pass-skip' 은 실패는 없지만 건너뜀(`[FAV-1]` 404 — 0건을 판정할 방법이 없음)이 있는 상태로, **통과로 세지 않는다**. WebKit 의 error 점검 수가 Chromium 보다 10 적은 것은 그 10건이 건너뜀이기 때문이다.

| ID | 09:16 verify8(`e2e/runs/20261202T0916Z-webkit-final/`) — 상태 · 단계 · 점검 · 건너뜀 · 시간 | 09:22 재실행(`e2e/runs/20261202T0922Z-webkit-final-rerun1/`) — 같은 순서 | Chromium 09:14 (단계 · 점검) |
|---|---|---|---|
| S1 | pass-skip · 36/36 · 39/39 · 1 · 49.0초 | pass-skip · 36/36 · 39/39 · 1 · 38.1초 | 36/36 · 40/40 |
| S2 | pass-skip · 15/15 · 12/12 · 1 · 17.2초 | pass-skip · 15/15 · 12/12 · 1 · 11.0초 | 15/15 · 13/13 |
| S3 | pass-skip · 9/9 · 13/13 · 1 · 10.2초 | pass-skip · 9/9 · 13/13 · 1 · 8.1초 | 9/9 · 14/14 |
| S4 | **실패** · 52/52 · 108/109 · 4 · 97.8초 — M-android-portrait `[JUMP-ROTATE]` 미래 863×360 → 412×839 에서 세로 복귀 뒤 빠른 이동이 다시 그려지지 않음(초점은 기대대로 `#fx-chapter-title`) | pass-skip · 52/52 · 109/109 · 4 · 78.4초 | 52/52 · 113/113 |
| S5 | **실패** · 12/12 · 25/26 · 1 · 4.6초 — '초점이 간 요소가 화면 안으로 스크롤됨'(인용 체크박스 1 inViewport false) | pass-skip · 12/12 · 26/26 · 1 · 5.0초 | 12/12 · 27/27 |
| S6 | pass-skip · 17/17 · 30/30 · 1 · 14.4초 | pass-skip · 17/17 · 30/30 · 1 · 14.0초 | 17/17 · 31/31 |
| S7 | pass-skip · 10/10 · 55/55 · 1 · 13.2초 | pass-skip · 10/10 · 55/55 · 1 · 12.7초 | 10/10 · 56/56 |
| 합계 | 통과 0/7(pass-skip 5 · 실패 2) · 151/151 · 282/284 · 10(핵심 0) · 약 209초 · 종료 코드 1 | 통과 0/7(pass-skip 7) · 151/151 · 284/284 · 10(핵심 0) · 약 169초 · 종료 코드 0 | 7/7 · 151/151 · 294/294 |

09:16 실행의 실패 2건은 다른 작업자의 WebKit 전체 실행이 같은 기계(4 CPU)에서 겹친 동안 났고, 혼자 돈 재실행 3회(위 09:22 전체, `e2e/runs/20261202T0925Z-webkit-s4s5-rerun2/`·`e2e/runs/20261202T0926Z-webkit-s4s5-rerun3/` S4,S5)에서는 나지 않았다. 일부러 두 실행을 동시에 돌린 `e2e/runs/20261202T0929Z-webkit-s4s5-load-a/` 에서 S5 같은 점검이 다른 요소('초안 저장' 버튼)로 다시 실패했다(`…load-b` 는 통과). 분류: 처음엔 재현 안 됨(flaky-unconfirmed) — 8차/flaky8 이 부하 탐침으로 하네스 측정 시점(렌더링 갱신 전에 잼)임을 확인하고 측정을 프레임 뒤로 옮겼다. 단언은 그대로(docs/QA.md §12.10.3). 경고 실패 0(관찰 5), 셀렉터 조회 337번 · 대체 0번(경쟁 재확인 09:16 4번 · 09:22 6번).

**실행별 표**(webkit8·verify8 이 처음부터 `e2e/runs/` 에 남긴 17폴더 — 대상은 모두 커밋 전 작업 트리. 8차 마무리 실행은 아래 둘째 표. 분류·근거는 docs/QA.md §12.10.2·§12.10.3):

| 실행 폴더(`e2e/runs/`) | 엔진 · 범위 | 대상 | 단계 · error · 건너뜀 | 종료 코드 | 뜻 |
|---|---|---|---|---|---|
| `e2e/runs/20261202T0828Z-webkit-full-run1/` | WebKit · 전체 | `905156c` + 저장 안내 변경(번들 = `0933063`) | 145/146 · 269/273 · 10 | 1 | 첫 WebKit 실행 — S4 실패: 제품 2종(iPad 가로 '출토 맥락' 면 탭 빗나감 1단계, ResizeObserver 루프 오류 3점검) + 하네스 오판 1(`[D7-NO-DRAG]`) |
| `e2e/runs/20261202T0831Z-webkit-s4-repro1/` · `e2e/runs/20261202T0833Z-webkit-s4-repro2/` | WebKit · S4 | `0933063` | 46/47 · 94/98 · 4 (두 번) | 1 · 1 | 재현 — 같은 4건 |
| `e2e/runs/20261202T0834Z-chromium-s4-compare/` | Chromium · S4 | `0933063` | 52/52 · 113/113 · 0 | 0 | 같은 커밋 엔진 비교 |
| `e2e/runs/20261202T0844Z-webkit-s4-harnessfix/` | WebKit · S4 | + 하네스 수정 | 46/47 · 95/98 · 4 | 1 | `[D7-NO-DRAG]` 통과, 제품 2종 남음 |
| `e2e/runs/20261202T0846Z-webkit-s4-negctl-dragmutant/` · `e2e/runs/20261202T0847Z-chromium-s4-negctl-dragmutant/` | WebKit · Chromium · S4 | 음성 대조(초점 쪽 `window.scrollTo` 변이 빌드 — 제품 결과 아님) | 46/47 · 93/98 · 4 / 52/52 · 111/113 · 0 | 1 · 1 | 기대대로 `[D7-NO-DRAG]` ✕ 2/2(두 엔진) |
| `e2e/runs/20261202T0848Z-chromium-s4-harnessfix/` | Chromium · S4 | + 하네스 수정 | 52/52 · 113/113 · 0 | 0 | 엄격 판정 그대로 |
| `e2e/runs/20261202T0849Z-webkit-full-run2-harnessfix/` | WebKit · 전체 | + 하네스 수정 | 145/146 · 270/273 · 10 | 1 | 남은 실패 = 제품 2종 |
| `e2e/runs/20261202T0852Z-chromium-full-after-harnessfix/` | Chromium · 전체 | + 하네스 수정 | 151/151 · 294/294 · 0 | 0 | |
| `e2e/runs/20261202T0914Z-chromium-final/` | Chromium · 전체 | verify8 트리(+ 클라이언트 수정) | 151/151 · 294/294 · 0 | 0 | 8차 중간 Chromium(verify8 — 위 '이전 기록' 표). 294 안에 판정 불가 `[FAV-1]` 10 포함 |
| `e2e/runs/20261202T0916Z-webkit-final/` | WebKit · 전체 | verify8 트리 | 151/151 · 282/284 · 10 | 1 | 8차 중간 WebKit — 실패 2, 처음엔 flaky-unconfirmed → 뒤에 flaky8 이 하네스 측정 시점으로 분류 |
| `e2e/runs/20261202T0922Z-webkit-final-rerun1/` | WebKit · 전체 | verify8 트리 | 151/151 · 284/284 · 10 | 0 | 재현 확인 — 실패 0 |
| `e2e/runs/20261202T0925Z-webkit-s4s5-rerun2/` · `e2e/runs/20261202T0926Z-webkit-s4s5-rerun3/` | WebKit · S4,S5 | verify8 트리 | 64/64 · 135/135 · 5 (두 번) | 0 · 0 | 재현 확인 — 실패 0 |
| `e2e/runs/20261202T0929Z-webkit-s4s5-load-a/` · `e2e/runs/20261202T0929Z-webkit-s4s5-load-b/` | WebKit · S4,S5 두 실행 동시 | verify8 트리(일부러 만든 CPU 경합) | 64/64 · 134/135 · 5 / 64/64 · 135/135 · 5 | 1 / 0 | 부하에서 S5 1건 재현 |

클라이언트 수정 전후의 client8 실행(WebKit S4 46/47·95/98 → 52/52·109/109, WebKit 전체 151/151·284/284)과 save8·review8 의 실행 13개는 스크래치에만 있다가 나중에 `e2e/runs/` 로 옮겼다(runsdocs 2026-12-02 10:03Z — 폴더 이름·숫자는 docs/QA.md §12.10.2, 대상·사본 차이·분류는 폴더마다 note.txt).

**8차 마무리 실행**(d7anchor 14 · flaky8 33 · verify8b 3 · d7ctl 6 · favcap 5 · patch8c 11 · verify8c 4폴더 — 대상은 코드 `7077621` 위의 작업 트리이고 HEAD 는 문서 스냅숏 커밋 `2484973`(13:10 이후 실행은 'verify8b 검증 트리' 커밋 `2a19d30` + favcap·d7ctl·patch8c 변경), flaky8 의 탐침·수정 전 실행은 git 밖 사본이라 report `target` 이 오류. 숫자는 각 report.json `summary`, 사본 차이·분류는 각 note.txt 와 docs/QA.md §12.10.2·§12.10.3):

| 실행 폴더(`e2e/runs/`) | 엔진 · 범위 | 대상 | 통과 · 단계 · error · 건너뜀 | 종료 코드 | 뜻 |
|---|---|---|---|---|---|
| `e2e/runs/20261202T1023Z-chromium-d7anchor-s4-fix/` · `e2e/runs/20261202T1023Z-webkit-d7anchor-s4-fix/` | Chromium · WebKit · S4 | d7anchor 수정 트리 | 0/1(`pass-skip`) · 52/52 · 109/109 · 4 (두 엔진) | 0 · 0 | `MediaHub` 수정·대칭 판정 확인 — `[D7-NO-DRAG]` 대조와 차 0 |
| `e2e/runs/20261202T1025Z-chromium-d7anchor-s4-negctl-nofix/` · `e2e/runs/20261202T1025Z-webkit-d7anchor-s4-negctl-nofix/` | Chromium · WebKit · S4 | 음성 대조 — 수정 전 클라이언트 빌드 + 새 판정 | 0/1 · 52/52 · 108/109 · 4 / 0/1(`pass-skip`) · 52/52 · 109/109 · 4 | 1 · 0 | Chromium Pixel 7 ✕(차 -384/-922) — 결함을 잡음. WebKit 은 결함 없음 |
| `e2e/runs/20261202T1025Z-chromium-d7anchor-s4-negctl-dragmutant/` · `e2e/runs/20261202T1025Z-webkit-d7anchor-s4-negctl-dragmutant/` | Chromium · WebKit · S4 | 음성 대조 — 수정 빌드 + 초점 쪽 `window.scrollTo` 변이 | 0/1 · 52/52 · 107/109 · 4 (두 엔진) | 1 · 1 | `[D7-NO-DRAG]` ✕ 2/2(두 엔진) |
| `e2e/runs/20261202T1029Z-chromium-d7anchor-full/` | Chromium · 전체 | d7anchor 트리 | 0/7(`pass-skip` 7) · 151/151 · 284/284 · 10 | 0 | `[FAV-1]` 변경 뒤 첫 Chromium 전체 |
| `e2e/runs/20261202T1031Z-webkit-d7anchor-full-run1/` | WebKit · 전체 | d7anchor 트리 | 0/7(`pass-skip` 6, 실패 S5) · 151/151 · 283/284 · 10 | 1 | S5 '심사 받기' 화면 안 — 뒤에 flaky8 이 하네스 측정 시점으로 분류 |
| `e2e/runs/20261202T1034Z-webkit-d7anchor-s5-rerun1/` · `e2e/runs/20261202T1034Z-webkit-d7anchor-s5-rerun2/` · `e2e/runs/20261202T1034Z-webkit-d7anchor-s5-rerun3/` · `e2e/runs/20261202T1034Z-webkit-d7anchor-full-run2/` | WebKit · S5 ×3 · 전체 | d7anchor 트리 | S5 0/1(`pass-skip`) · 12/12 · 26/26 · 1 (세 번) / 전체 0/7(`pass-skip` 7) · 151/151 · 284/284 · 10 | 0 ×4 | 재현 0/4 |
| `e2e/runs/20261202T1037Z-chromium-d7anchor-s3-fullchrome-fav/` · `e2e/runs/20261202T1037Z-chromium-d7anchor-s3-fullchrome-negctl-noicon/` | Chromium 전체 Chrome 실행 파일 · S3 | 수정 빌드 / 아이콘 링크를 뺀 음성 대조 빌드 | 1/1 · 9/9 · 14/14 · 0 / 0/1 · 9/9 · 13/14 · 0 | 0 · 1 | `[FAV-1]` 판정 가능 실행 — ✓ / ✕(404 1건) |
| `e2e/runs/20261202T1048Z-webkit-flaky8-probe-load-s5repro/` · `e2e/runs/20261202T1048Z-webkit-flaky8-probe-load-s4repro/` · `e2e/runs/20261202T1058Z-webkit-flaky8-probe-load-s4legs/` · `e2e/runs/20261202T1102Z-webkit-flaky8-probe-load-s5cycles/` · `e2e/runs/20261202T1153Z-webkit-flaky8-probe-load-s4legs-base/` | WebKit · S4,S5 / S4 다리 / S5 순환 — 일부러 만든 부하 | 탐침 사본(측정 시간축 기록만 더함) | 64/64 · 133/135 · 64/64 · 134/135 · 22/22 · 32/38 · 12/12 · 25/26 · 22/22 · 33/38 | 1 ×5 | 원래 증상 재현·시간축 기록(보통 결과 아님) |
| `e2e/runs/20261202T1116Z-webkit-flaky8-cmp-before-r1p0/` · `e2e/runs/20261202T1116Z-webkit-flaky8-cmp-before-r1p1/` · `e2e/runs/20261202T1116Z-webkit-flaky8-cmp-before-r1p2/` · `e2e/runs/20261202T1121Z-webkit-flaky8-cmp-before-r2p0/` · `e2e/runs/20261202T1121Z-webkit-flaky8-cmp-before-r2p1/` · `e2e/runs/20261202T1121Z-webkit-flaky8-cmp-before-r2p2/` | WebKit · S4,S5 — 세 실행 동시 + CPU 부하 | 수정 전 하네스 사본 | r1 세 번 57/58 · 119/119, r2p0·r2p1 64/64 · 135/135, r2p2 64/64 · 134/135 | 1·1·1·0·0·1 | 같은 부하 '전' — 실패 4/6(모두 S4 `[JUMP-ROTATE]`) |
| `e2e/runs/20261202T1118Z-webkit-flaky8-cmp-after-r1p0/` · `e2e/runs/20261202T1118Z-webkit-flaky8-cmp-after-r1p1/` · `e2e/runs/20261202T1118Z-webkit-flaky8-cmp-after-r1p2/` · `e2e/runs/20261202T1123Z-webkit-flaky8-cmp-after-r2p0/` · `e2e/runs/20261202T1123Z-webkit-flaky8-cmp-after-r2p1/` · `e2e/runs/20261202T1123Z-webkit-flaky8-cmp-after-r2p2/` | 같음 | 수정 뒤 트리(`nextFrames`) | 여섯 번 모두 0/2(`pass-skip`) · 64/64 · 135/135 · 5 | 0 ×6 | 같은 부하 '후' — 실패 0/6 |
| `e2e/runs/20261202T1133Z-webkit-flaky8-cmps5-before-fail/` · `e2e/runs/20261202T1133Z-webkit-flaky8-cmps5-after-concurrent/` · `e2e/runs/20261202T1138Z-webkit-flaky8-cmps5b-before-fail/` · `e2e/runs/20261202T1138Z-webkit-flaky8-cmps5b-after-concurrent/` | WebKit · S5(부하 중 전·후 동시) | 수정 전 사본 / 수정 뒤 트리 | 전 12/12 · 25/26 · 1 / 후 12/12 · 26/26 · 1 (두 쌍) | 1·0·1·0 | S5 단독 비교에서 실패한 '전' 2회와 같은 시각의 '후'(나머지 통과 실행은 옮기지 않음 — 같은 수 42:42 에서 실패 1:0) |
| `e2e/runs/20261202T1107Z-webkit-flaky8-negctl-a-new/` · `e2e/runs/20261202T1108Z-webkit-flaky8-negctl-a-old/` · `e2e/runs/20261202T1108Z-chromium-flaky8-negctl-a-new/` · `e2e/runs/20261202T1108Z-webkit-flaky8-negctl-b-new/` · `e2e/runs/20261202T1109Z-webkit-flaky8-negctl-b-old/` · `e2e/runs/20261202T1110Z-chromium-flaky8-negctl-b-new/` · `e2e/runs/20261202T1112Z-webkit-flaky8-negctl-b2-new/` · `e2e/runs/20261202T1113Z-webkit-flaky8-negctl-b2-old/` · `e2e/runs/20261202T1114Z-chromium-flaky8-negctl-b2-new/` | WebKit(새·예전 측정) · Chromium(새) · S5(A) / S4(B·B2) | 음성 대조 변이 3종(A 버튼을 화면 밖에 고정 · B 넓은 배치 걸쇠 · B2 빠른 이동 초점이면 넓은 배치 유지) | A 12/12 · 25/26 · B 45/46 · 93/93 · B2 46/47 · 93/94 (각 세 번) | 1 ×9 | 새 측정이 진짜 결함을 가리지 않음 — ✕ 9/9 |
| `e2e/runs/20261202T1143Z-webkit-flaky8-s4s5-quiet1/` · `e2e/runs/20261202T1145Z-webkit-flaky8-s4s5-quiet2/` · `e2e/runs/20261202T1146Z-chromium-flaky8-s4s5-verify/` | WebKit ×2 · Chromium · S4,S5(조용한 조건) | 수정 뒤 트리 | 0/2(`pass-skip` 2) · 64/64 · 135/135 · 5 (세 번) | 0 ×3 | 수정 뒤 확인 |
| `e2e/runs/20261202T1201Z-chromium-final8b/` · `e2e/runs/20261202T1203Z-webkit-final8b/` · `e2e/runs/20261202T1207Z-webkit-final8b-2/` | Chromium · WebKit ×2 · 전체(차례로) | verify8b 트리 | 0/7(`pass-skip` 7) · 151/151 · 284/284 · 10 (세 번) | 0 ×3 | 8차 보강 중간(위 '이전 기록' 표) |
| `e2e/runs/20261202T1310Z-chromium-d7ctl-s4-base/` · `e2e/runs/20261202T1311Z-webkit-d7ctl-s4-base/` | Chromium · WebKit · S4 | d7ctl 판정(HEAD `2a19d30` + 작업 중 변경) | 0/1(`pass-skip`) · 52/52 · 109/109 · 4 (두 엔진) | 0 · 0 | 무효 대조 재시도·판정 불가로 바꾼 뒤에도 기준 빌드는 대조 첫 시도 유효·차 0 |
| `e2e/runs/20261202T1313Z-chromium-d7ctl-s4-negctl-dragdoc/` · `e2e/runs/20261202T1315Z-webkit-d7ctl-s4-negctl-dragdoc/` | Chromium · WebKit · S4 | 음성 대조 — 변이 `dist-dragdoc`(끌림 + resize 마다 문서 끝 1px) | 0/1 · 52/52 · 106/107 · 6(핵심 2) / 0/1 · 52/52 · 107/109 · 4 | 1 · 1 | Chromium `[D7-NO-DRAG]` 판정 불가 2/2(예전 strict ✓ 헛통과가 없어짐 — 종료 코드 1 은 변이 부작용 `[D7-ROTATE-REVEAL]`), WebKit ✕ 2/2 |
| `e2e/runs/20261202T1316Z-chromium-d7ctl-s4-negctl-drag/` · `e2e/runs/20261202T1317Z-webkit-d7ctl-s4-negctl-drag/` | Chromium · WebKit · S4 | 음성 대조 — 변이 `dist-drag` | 0/1 · 52/52 · 106/109 · 4 / 0/1 · 52/52 · 107/109 · 4 | 1 · 1 | `[D7-NO-DRAG]` ✕ 2/2(두 엔진 — 대조 유효 + 차) |
| `e2e/runs/20261202T1314Z-chromium-favcap-s3-fullchrome-base/` · `e2e/runs/20261202T1314Z-chromium-favcap-s3-fullchrome-negctl-noicon/` | Chromium 전체 Chrome 실행 파일 · S3 | 기준 빌드 / 아이콘 링크를 뺀 음성 대조 빌드 | 1/1 · 9/9 · 14/14 · 0 / 0/1 · 9/9 · 13/14 · 0 | 0 · 1 | 시작 탐침 판정 가능 — `[FAV-1]` ✓ / ✕(404 1건) |
| `e2e/runs/20261202T1314Z-chromium-favcap-s3-forgedwrapper-noicon/` · `e2e/runs/20261202T1314Z-chromium-favcap-s3-shell-noicon/` · `e2e/runs/20261202T1315Z-webkit-favcap-s3-noicon/` | 이름만 chrome 인 헤드리스 셸 래퍼 · 기본 헤드리스 셸 · WebKit · S3 | 아이콘 링크를 뺀 음성 대조 빌드 | 0/1(`pass-skip`) · 9/9 · 13/13 · 1 (셋 다) | 0 ×3 | 탐침 0건 → 판정 불가 건너뜀 — 위조 래퍼도 헛통과 아님 |
| `e2e/runs/20261202T1350Z-webkit-patch8c-s4-negctl-stale-prefix/` | WebKit · S4 | 음성 대조 — 변이 `dist-stale`(blur 뒤에도 남는 끌림), 고치기 전 하네스 | 0/1(`pass-skip`) · 52/52 · 109/109 · 4 | 0 | 헛통과 재현(같은 페이지 대조도 같이 끌림) |
| `e2e/runs/20261202T1408Z-webkit-patch8c-s4-negctl-stale/` · `e2e/runs/20261202T1411Z-chromium-patch8c-s4-negctl-stale/` | WebKit · Chromium · S4 | 같은 변이, 새 컨텍스트 대조를 더한 하네스 | 0/1 · 52/52 · 107/109 · 4 / 0/1 · 52/52 · 106/109 · 4 | 1 · 1 | `[D7-NO-DRAG]` ✕ 2/2(두 엔진 — 새 컨텍스트 대조와 차) |
| `e2e/runs/20261202T1412Z-chromium-patch8c-s4-negctl-drag/` · `e2e/runs/20261202T1413Z-webkit-patch8c-s4-negctl-drag/` · `e2e/runs/20261202T1415Z-chromium-patch8c-s4-negctl-dragdoc/` | Chromium · WebKit · Chromium · S4 | 변이 `dist-drag` ×2 · `dist-dragdoc` | 0/1 · 52/52 · 106/109 · 4 / 0/1 · 52/52 · 107/109 · 4 / 0/1 · 52/52 · 106/107 · 6(핵심 2) | 1 · 1 · 1 | drag ✕ 2/2(두 엔진), dragdoc 판정 불가 2/2 |
| `e2e/runs/20261202T1417Z-chromium-patch8c-s3s4-fullchrome-base/` · `e2e/runs/20261202T1418Z-chromium-patch8c-s3s4-fullchrome-negctl-noicon/` | Chromium 전체 Chrome 실행 파일 · S3,S4 | 기준 빌드 / 아이콘 뺀 빌드 | 2/2 · 61/61 · 127/127 · 0 / 0/2 · 61/61 · 122/127 · 0 | 0 · 1 | `[FAV-1]` 0건 증거 범위 — S3 '0건이 증거', S4 '이 시나리오만의 증거 아님' |
| `e2e/runs/20261202T1419Z-chromium-patch8c-s4-negctl-doconly/` | Chromium · S4 | 음성 대조 — 변이 `dist-doconly`(끌림 없이 문서 끝만 1px 씩) | 0/1(`pass-skip`) · 52/52 · 107/107 · 6(핵심 2) | **4** | 두 대조 모두 무효 → 판정 불가 2/2, 실패 0 — 종료 코드 4 |
| `e2e/runs/20261202T1420Z-chromium-patch8c-s3s4/` · `e2e/runs/20261202T1422Z-webkit-patch8c-s3s4/` | Chromium · WebKit · S3,S4 | 고친 하네스 + 지금 트리 | 0/2(`pass-skip` 2) · 61/61 · 122/122 · 5 (두 엔진) | 0 · 0 | 통과 유지 — 두 대조와 차 0 |
| `e2e/runs/20261202T1429Z-chromium-final8c/` · `e2e/runs/20261202T1432Z-webkit-final8c/` · `e2e/runs/20261202T1435Z-webkit-final8c-2/` | Chromium · WebKit ×2 · 전체(차례로) | **최종 트리**(verify8c) | 0/7(`pass-skip` 7) · 151/151 · 284/284 · 10 (세 번) | 0 ×3 | **8차 최종**(위 첫 표) |
| `e2e/runs/20261202T1439Z-chromium-final8c-fullchrome/` | Chromium 전체 Chrome 실행 파일 · 전체 | 최종 트리(verify8c) | **7/7** · 151/151 · 294/294 · 0 | 0 | **8차 최종 — `[FAV-1]` 판정 가능 실행**(위 첫 표) |
| `e2e/runs/20261202T1518Z-chromium-lead8c/` · `e2e/runs/20261202T1519Z-webkit-lead8c/` · `e2e/runs/20261202T1523Z-chromium-lead8c-fullchrome/` | Chromium 헤드리스 셸 · WebKit · 전체 Chrome · 전체(차례로) | 커밋된 `1e8fdad`(팀장 독립 재검증 lead8c — 코드는 `dadaaa4` 와 같음) | 0/7(`pass-skip` 7) · 151/151 · 284/284 · 10 (두 번) / **7/7** · 151/151 · 294/294 · 0 | 0 ×3 | verify8c 와 같은 숫자(docs/QA.md §3) |

이전 기록 — **7차 마지막 Chromium 실행**(7차/fix7 2026-12-01 02:47:37~02:49:10 UTC, `npm run e2e -- --ports 8951-8959` 7/7 통과, 종료 코드 0 · 그때 WebKit 은 미실행):

| ID | 내용 | 결과 | 단계 | 점검(error) | 경고(warn) | 알려진 문제 | 건너뜀 | 시간 |
|---|---|---|---|---|---|---|---|---|
| S1 | 두 사람 실플레이 — 과거 = Pixel 7 에뮬, 미래 = iPad (gen 7) 에뮬, 분리된 컨텍스트 2개(`[F1-CTX]`), A 자유 문장·시험 되감기 대화(`[F3-*]`), B 타일 뜻 확정(`[F2-TILES]`) | **통과** | 36/36 | 40/40 | 0 | 0 | 0 | 14.6초 |
| S2 | 1인 연습(연습 안내) → 1장 관문 → 도록(표시·인쇄·HTML/JSON 저장 — `[F6-*]`) | **통과** | 15/15 | 11/11 | 0 | 0 | 0 | 4.6초 |
| S3 | 재접속(이어하기) + 로비 오류 문구 | **통과** | 9/9 | 14/14 | 0 | 0 | 0 | 4.0초 |
| S4 | 기기 매트릭스 4프로필 × 5화면 + 회전(상태·초점·빠른 이동·초점 요소 화면 안·화면 밖이던 초점으로 끌려가지 않음) + LAND-1·LAND-FIT | **통과** | 52/52 | 113/113 | 0 (관찰 3) | 0 | 0 | 51.3초 |
| S5 | 키보드 전용(Tab/Shift+Tab/Enter/Space/화살표) | **통과** | 12/12 | 27/27 | 0 | 0 | 0 | 4.3초 |
| S6 | 색 비의존 + 심사서·해석 상태 | **통과** | 17/17 | 31/31 | 0 | 0 | 0 | 5.9초 |
| S7 | 3장(정원) 관문 긴 버튼 + 관문 통과 + 도록 마지막 면 | **통과** | 10/10 | 56/56 | 0 (관찰 2) | 0 | 0 | 6.7초 |
| 합계 | | **7/7** | **151/151** | **292/292** | **0** (관찰 5) | **0** | **0** | 약 93초 |

7차에 같은 명령에 `--engine webkit`(2026-12-01 02:49:21 UTC): **환경 준비 실패 — S1~S7 모두 미실행**, 단계·점검 0, 종료 코드 3(`e2e/out/webkit/report.json` `setupError.kind = engine-missing`). 그때는 WebKit 칸을 채울 값이 없었다(8차 값은 위 'Playwright WebKit 결과').
7차 앞선 Chromium 실행 — e2e7 실행 1·2(02:04:43~02:06:15 · 02:06:53~02:08:25, `--ports 8921-8929`)와 harness7(02:27:04~02:28:40, `--ports 8931-8939`) — 은 S1 `[F3-RESET-FOCUS-APP]`(2점검·2단계, fix7)이 들어가기 전이라 단계 149/149·점검 290/290(S1 34/38)이고 나머지는 같다. e2e7 실행 1 만 셀렉터 대체 1번(경쟁 상태 — 고침).
6차 대비 늘어난 것: 단계 142 → 151(S1 +7, S4 +2), 점검 275 → 292(S1 +10 — `[F1-CTX]` 1·`[F3-RESET-FOCUS]` 3·`[F3-RESET]` 2·`[F2-TILES]` 2·`[F3-RESET-FOCUS-APP]` 2, S2 +5 — `[F6-CATALOG]` 1·`[F6-PRINT]` 2·`[F6-SAVE-HTML]` 1·`[F6-SAVE-JSON]` 1, S4 +2 — `[D7-NO-DRAG]` 2). 6차 팀장 통합 실행의 시나리오별(단계/점검) 값: S1 29/30 · S2 15/6 · S3 9/14 · S4 50/111 · S5 12/27 · S6 17/31 · S7 10/56, 합계 142/275, 시간 S1 10.5 · S2 4.0 · S3 3.4 · S4 39.7 · S5 3.9 · S6 5.2 · S7 5.8초.

이전 기록 — 5차 실행(2026-11-30, `npm run e2e -- --ports 8831-8839`)·6차 팀장 통합(`--ports 8911-8919`) 표(합계 7/7 · 142/142 · 275/275 · 관찰 5 · 약 71초, 6차 통합 약 74초):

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

### 핵심 흐름 F1~F6 대응표 (7차 지시 — 8차 결과)

7차 지시의 WebKit 확인 흐름을 어느 점검이 덮는지. 'Chromium' 은 8차 최종 verify8c 의 기본 실행(14:29 — 전체 Chrome 14:39 도 같은 값), 'WebKit' 은 같은 트리의 두 전체 실행(14:32 · 14:35)의 결과다(7차에는 WebKit 미실행). 보강 중간 verify8b(12:01 · 12:03 · 12:07)도 칸마다 같은 값이다. 8차 중간 verify8 의 값은 WebKit 09:16 `[JUMP-ROTATE]` 3/4(뒤에 하네스 측정 시점으로 분류) · 09:22 4/4 였다. 실기기 대응은 docs/PLAYTEST.md §8.2·§8.3 — 모두 미검증.

| 흐름 | 시나리오 · 점검 | Chromium | WebKit |
|---|---|---|---|
| F1 서로 분리된 두 브라우저 컨텍스트로 방 생성·입장·역할별 진행 | S1 A·B 단계(로비 방 만들기 → 코드 입장 → 1장 → 2장), `[F1-CTX]`(각 컨텍스트의 좌석 표에 자기 좌석만), 정보 분리 프레임 검사·상대 접속 배지 | ✓ | ✓ (`[F1-CTX]` 1/1 · 1/1) |
| F2 자유 문장 입력·타일 선택·심사·기능 제출 | S1 A(원문 입력 → 해석 후보 자동 채택 → 인용 3 → 저장·심사 승인 → 제출 → 과거 기능 사용), S1 B `[F2-TILES]` 2(타일 4칸 `aria-pressed`·미리보기 → `meaningSource=tiles` 저장 → 승인·제출 → 과거 takeEmber·releaseBird) | ✓ | ✓ (`[F2-TILES]` 2/2 · 2/2) |
| F3 시험 되감기와 확인 대화상자의 초점 복귀 | S1 A `[F3-RESET-FOCUS]` 3(키보드로 연 대화 → `취소`·Esc·확인 뒤 초점이 `past-action-resetTrial`, 취소·Esc 명령 0), `[F3-RESET]` 2(resetTrial committed·드러난 정보 0·되감기 1회 → 같은 기능으로 같은 표식), `[F3-RESET-FOCUS-APP]` 2(브라우저 기본 복귀를 지운 채 앱 복귀만), S4 회전 중 대화 보존 | ✓ | ✓ (`[F3-RESET-FOCUS]` 3/3 · `[F3-RESET]` 2/2 · `[F3-RESET-FOCUS-APP]` 2/2 — 두 실행 모두) |
| F4 세로↔가로 전환 시 입력값·인용·초점 유지 | S4 회전: 미래 원문·제목·인용 보존, 원문 칸 같은 DOM·초점 유지, `[R3-CLIENT-ROTATE-MOVE-FOCUS]`, `[JUMP-ROTATE]` | ✓ | ✓ (`[JUMP-ROTATE]` 4/4 · 회전 보존 · `[R3-CLIENT-ROTATE-MOVE-FOCUS]` 2/2 — 두 실행 모두. 측정은 렌더링 프레임 뒤) |
| F5 회전 전 보이던 조작의 화면 내 복귀 / 원래 화면 밖이던 조작으로 끌려가지 않음 | S4 `[D7-ROTATE-REVEAL]` 2 / S4 `[D7-NO-DRAG]` 2(건너뜀 0) | ✓ (두 대조 — 같은 페이지·새 컨텍스트 — 와 차 0) | ✓ (`[D7-ROTATE-REVEAL]` 2/2 · `[D7-NO-DRAG]` 2/2 — 두 프로필 모두 두 대조와 차 0, 두 실행 모두) |
| F6 좌석 재접속과 도록 표시·저장 | S3 이어하기(`resume`·같은 좌석·최신 뷰), S1 'A 재접속'(확정 직후), S7 이어하기 / S2 `[F6-CATALOG]`·`[F6-PRINT]` 2·`[F6-SAVE-HTML]`·`[F6-SAVE-JSON]` | ✓ | ✓ (이어하기 점검 · `[F6-CATALOG]` 1/1 · `[F6-PRINT]` 2/2 · `[F6-SAVE-HTML]` 2/2 · `[F6-SAVE-JSON]` 2/2 — 두 실행 모두) |

### S1 두 사람 실플레이 — 단계

A) 어둠 경로 (방 1)

1. 과거(Pixel 7): 로비에서 역할 라벨 `과거 · 광부` → `방 만들기` → 상단 방 코드(`room-code`, 5자리) 읽기.
2. 미래(iPad): 역할 라벨 `미래 · 고고학자` → 방 코드 입력 → `들어가기`. **`[F1-CTX]`(7차)**: 두 컨텍스트의 좌석 표(localStorage `cage-scholars:tickets:v1`)에 과거 기기는 past 만, 미래 기기는 future 만(재접속 키 있음).
3. **상대 접속 표시**: 미래가 입장하자 과거 화면이 명령 없이 바로 `● 미래 접속 중`, 미래 화면은 `● 과거 접속 중`.
4. **인물(SA-R51)**: 과거 '지금 칸'(갱도 입구)에 `☺ 동료 광부 — … (사람은 기능의 대상이 아니다)`. 미래 좌석이 받은 모든 프레임에 `person:`·`☺`·인물 라벨이 없음.
5. **1장 과거 소개문(SA-R10)**: 역할 소개에 `빗장 있는 속 빈 새장` 과 `쓰임은 미래의 설명이 정한다`.
6. **좁은 배치**: Pixel 7 세로 2인 과거 화면의 칸 순서 `행동 → 역할 소개 → 지도 → 신호 → 나머지`, 첫 행동 버튼 `등잔 심지를 새장 안쪽에 문지르기` 가 문서 431~475px(화면 839px의 0.51) — 첫 화면 안. 지도는 1128px.
7. 과거: `등잔 심지를 새장 안쪽에 문지르기` → 이동 목록 `좁은 통로로` → `어두운 갈림길로` → `갈림길 옆 받침대에 물건 올려 두기`.
8. 미래: 면 `앞면`(`future-face-front`)→부위 `빗장`, `안쪽 들여다보기`(`future-face-inside`)→`안쪽 바닥`, `출토 맥락`→`출토 맥락` 조사 → 원문 칸(`future-raw`)에 `광부들은 이 새장에 어둠을 잡아두었다`(뜻 확정 칸 `어둠 담기`) → 인용 3 → `저장하고 심사 받기`(`future-save-review`) → 판정 `승인`(`future-verdict` `data-verdict=approved`) → `제출 — 과거에게 기능 부여`(`future-submit`).
9. 과거: `◐ 새장을 열어 어둠 담기 → 지금 칸` → 드러난 표식 → 같은 이름의 발판 → `관문 통과 — 발판을 밟아 관문 열기`. 두 화면 모두 `관문이 열렸다`.
   **7차 — 시험 되감기(`[F3-*]`)**: 표식이 드러난 뒤 관문 전에 `시험 되감기 — 시험 시작 상태로 처음부터` 버튼에 초점을 두고 Enter 로 확인 대화를 연다(포인터로 열면 맥·iOS Safari 는 버튼에 초점을 주지 않아 엔진마다 결과가 달라지므로 키보드로 연다). 열면 초점이 대화 안(`confirm-cancel`). `취소` / Esc 로 닫으면 초점이 `past-action-resetTrial` 로 돌아오고 명령 0(`[F3-RESET-FOCUS]` 2). 같은 두 조작을 `HTMLDialogElement.prototype.close` 를 감싸 close 직후 초점을 빼(blur) 브라우저 기본 복귀를 지운 채 다시 한다 — 앱(ConfirmDialog)이 되돌린 초점만 남는다(`[F3-RESET-FOCUS-APP]` 2, fix7. 이 실행에서 Chromium 의 기본 복귀 대상도 `past-action-resetTrial` 이었다 — report notes). 마지막으로 `↺ 되감기` 로 확인 → resetTrial committed·드러난 정보 0개·되감기 1회·초점이 body 로 빠지지 않음(`[F3-RESET]`·`[F3-RESET-FOCUS]`) → 같은 기능을 다시 써서 같은 표식(세모 → 세모 — `[F3-RESET]`).
10. **E2E-4**: 미래 화면 글자에 영문 `tick` 0곳, `시각 N` 15곳.
11. **확정 직후 재접속**: 과거 페이지를 닫고 같은 컨텍스트 새 페이지 → 로비 `이어하기` → 관문 배너, `joined` 뷰가 같은 좌석·단계 `gate`·지층 1개, 미래 전시품 수 변화 없음.
12. 과거 `다음 장으로` → 두 화면 `2장 · 종루`. 종루 마당에 `☺ … 아이 … (사람은 기능의 대상이 아니다)`, 미래 프레임에 인물 정보 없음.
13. 과거: 빚 `열림 — 관문 전에 회수` → 종루 마당(햇빛)에서 `새장의 어둠 풀어 주기` → `회수함` + `종루 마당에서 풀었다 — 한낮에 잠깐 어둑해졌다가 흩어졌다.` / 미래 `회수됨`.
14. 두 사람 화면 넘침·터치 목표: 과거 Pixel 7 조작 요소 14개, 미래 iPad 22개 — 넘침 0, 44px 미만 0.

B) 빛새 경로 (방 2): 안쪽 그을음 → `화로 방으로` → 받침대 → 미래 같은 세 부위·`광부들은 불이 죽으면 그 혼을 새에 담아 데리고 다녔다`(후보 `불의 혼 나르기` 확인) → **7차 `[F2-TILES]`**: 뜻 확정을 `타일로 직접 조립` 으로 바꿔 타일 `새장`·`나르다·데리고 다니다`·`불의 혼`·`불이 죽으면` 을 누름(click — 4칸 `aria-pressed` true, 미리보기 `광부들은 불이 죽으면 새장에 불의 혼을 담아 데리고 다녔다.`) → 저장한 뜻 `meaningSource=tiles` → 승인·제출 → 과거 `화로에서 불씨 담기` → 입구 → 통로 → 갈림길 → `빛새 놓아주기` → 표식 → 관문 → 미래 `다음 장으로`(`future-advance`) → 전시실 탭 `그을린 벽돌` → `윗면` 조사로 가리키는 면(이번 실행 `동쪽`) 읽기 → 그 면(`future-face-east`) 조사 → 빚 `회수됨`(`벽돌 동쪽 면에서 지난 지층의 빛새 자국을 확인했다.`) / 과거 `회수함`. A 와 B 의 회수 문장이 서로 다름.

정보 분리(각 방): 좌석 소켓이 받은 모든 뷰(`joined`·`receipt`·`view`)를 깊이 우선으로 훑어 미래 뷰에 `secrets / revealed / map / resources / hand / position / vessel / world`, 과거 뷰에 `papers / evidence / citedEvidenceIds / rawText / museum / exhibits / usedEvidence / knowledge / secrets` 키가 **0개**(A: 미래 16·과거 3+14, B: 20·20). 받은 뷰의 `role` 도 모두 자기 좌석.
**입장 멱등 비밀(RR-13)**: 방마다 `create`·`join` 3건이 모두 `claimNonce`(소문자 hex 64자, 서로 다름)를 보냈고, 두 좌석이 받은 모든 프레임 어디에도 그 원문이 없다.

### S2 1인 연습 → 도록

`1인 연습 시작`(소켓 2개) → **연습 안내**(`tut-guide`) 시작 단계 `data-step="trace"`(흔적 남기기, 과거 차례) → 1장 조작. 좌석 교대는 연습 안내의 `…좌석으로 바꾸기`(`tut-switch`)를 썼다: 2회(단계 `investigate`, `use`), 위쪽 교대 막대 0회.
관문 직후 도록: `도판 1`·`마지막 면`·`연습 도록`, 아이의 일기 `아빠가 갱도에서 밤 한 줌을 새장에 담아 왔다.`, 연습 안내 `data-step="complete"` + `연습 완료`.
7차에 이 흐름의 점검을 `[F6-CATALOG]`(도판 1·마지막 면·연습 도록·아이의 일기)·`[F6-PRINT]` 2·`[F6-SAVE-HTML]`·`[F6-SAVE-JSON]` error 점검으로 이름 붙였다(S2 점검 6 → 11). 7차/fix7 실행의 파일 크기는 HTML 4,639자·JSON 1,835자(실행마다 방 코드·저장 시각 때문에 몇 자 다르다 — harness7 4,635·1,831).
`⎙ 인쇄`(`catalog-print`) → `window.print` 1회. `⇩ HTML로 저장` → `cage-catalog-<방코드>.html`(5차 4,635자, `<script>` 없음). `⇩ JSON으로 저장` → `.json`(5차 1,831자, 키 `format, schema, roomCode, catalog, savedAt`, `catalog.entries` 1개). print 매체에서 도구 막대 `display:none`. `◀ 게임 화면으로`(`catalog-back`) → `도록 다시 보기`(`catalog-reopen`) 왕복.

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
| **[D7-NO-DRAG]**(7차, 8차 대칭 판정) 회전 전 화면 밖이던 초점 조작 쪽으로 끌려가지 않음 — 초점 조작을 문서 아래 끝 스크롤로 120px 넘게 화면 밖에 둔 뒤(전제, 못 만들면 건너뜀) 회전 → 1300ms → 되돌림 → 1300ms, `addInitScript` 로 `scrollIntoView` 호출 계수. 같은 출발점에서 초점 없는 대조 회전 두 가지(같은 페이지 · 같은 프로필의 새 브라우저 컨텍스트)를 늘 하고 두 단계 scrollY 를 두 대조 각각과 ±1px 로 비교, 대조가 3회 다시 맞춰도 무효면 판정 불가(§1 판정 규칙) | 8차 최종(verify8c — 보강 중간 verify8b 도 같은 값): `past-move-furnace` 전 -1252/-1191(화면 밖) → 가로 -675/-614·scrollY 1370 → 세로 복귀 -1252/-1191·scrollY 2212, 두 대조 1370/2212(차 0), scrollIntoView 0회 — Chromium. WebKit: 가로 scrollY 1363(화면 밖) → 세로 복귀 884(버튼 71/132, 화면 안 — 배치 변화로 들어옴), 두 대조 1363/884(차 0). 7차~8차 중간 Chromium 값(가로 -291/-230·scrollY 986 → 세로 -330/-269·scrollY 1290)은 초점 때문에 Chromium 스크롤 앵커링이 문서를 옮긴 결함이었다(대조 1370/2212, docs/QA.md §12.10.3 W8-D7-CHROMIUM-ANCHOR — `MediaHub` 로 고침) | 이동 버튼은 문서 높이가 모자라(maxScroll 872) 전제를 못 만들어 지도 칸 `past-node-entrance` 로 잼: Chromium 전 -278/-205 → 가로 -224/-141·scrollY 795 → 세로 복귀 -257/-184·scrollY 851, 두 대조 795/851(차 0). WebKit 전 -278/-204 → 가로 scrollY 871 → 세로 671, 두 대조 871/671(차 0). scrollIntoView 0회 |
| **[JUMP-ROTATE]**(5차) 과거 빠른 이동(`past-jump`) 첫 링크 `▸ 행동` 에 초점 — 412×839 ↔ 863×360 | 가로: 빠른 이동이 사라지고 초점 `h1#past-chapter-title`(`1장 · 갱도`) → 세로 복귀: 빠른 이동은 다시 그려지고 초점은 `#past-chapter-title` 에 남음 | 해당 없음(810px 는 넓은 배치라 빠른 이동을 그리지 않음) |
| **[JUMP-ROTATE]** 같은 점검 — 뷰포트만 390×844 ↔ 844×390 | 같음(`#past-chapter-title` → `#past-chapter-title`) | 해당 없음 |
| **[JUMP-ROTATE]** 미래 빠른 이동(`future-jump`) 첫 링크 `⌕ 유물 뷰어` 에 초점 — 412×839 ↔ 863×360 (논문 작성 회전 직후 같은 미래 화면) | 가로: `h1#fx-chapter-title` → 세로 복귀: 빠른 이동 다시 그려짐, 초점 `#fx-chapter-title` 유지 | 해당 없음 |
| **[JUMP-ROTATE]** 같은 점검 — 뷰포트만 390×844 ↔ 844×390 | 같음(`#fx-chapter-title` → `#fx-chapter-title`) | 해당 없음 |
| 미래 논문 작성: 원문 `광부들은 이 새장에 어둠을 잡아두었다`, 제목 `어둠을 가두던 새장`, 인용 1개 | 세 시점 모두 같은 값·같은 인용 | 같음 |
| 원문 칸 DOM(미리 붙인 표식)·초점 | 같은 DOM, 초점 유지 | 같음 |
| 과거 되감기 확인 대화(`<dialog>` 모달, 시험 단계) | 열린 채 남음, 초점이 대화 안, 행동 패널 같은 DOM. `취소` 뒤 닫히고 되감기 명령을 보내지 않음 | 같음 |

`[JUMP-ROTATE]` 의 기대 복귀 대상은 각 화면 제목 h1 의 id 다(`apps/client/src/screens/PastScreen.tsx`·`FutureScreen.tsx` 의 `JumpNav fallback`, 빠른 이동 `<nav>` 의 `data-focus-fallback` 값과 같음). 점검은 '세로에서 초점이 빠른 이동 안의 `<a>`' · '가로에서 빠른 이동 없음 + 초점 id = 제목' · '세로 복귀에서 빠른 이동 있음 + 초점 id = 제목' 을 모두 요구한다. 세로로 되돌릴 때 초점이 빠른 이동 링크로 돌아가지 않고 제목에 남는 것은 `ui/keepFocus.ts` 의 정의된 동작이다(초점 요소가 아직 붙어 있으면 건드리지 않음). 390×844 쌍은 Pixel 7 컨텍스트(DPR 2.625, Android UA)에서 뷰포트 크기만 바꾼 것이다. 기대 id 는 일부러 글자로 적어 두었다(`e2e/scenarios/s4-devices.mjs` `JUMP_NAV`) — 제목 id 나 대체 초점 규칙이 바뀌면 E2E 가 알린다.

점검 방법: (a) `scrollWidth ≤ innerWidth` 그리고 SVG 내부를 뺀 보이는 요소의 `right ≤ innerWidth`(가로 스크롤 컨테이너 안은 제외). (b) 보이는 `button, a[href], input, select, textarea, summary, [role=button|tab|checkbox|radio]` 사각형(숨은 radio/checkbox 는 감싼 label), 문장 속 인라인 링크만 예외(이번 0개). (e) 버튼 글자를 한 글자씩 `Range.getClientRects()` 로 재어, 띄어쓰기 없는 두 글자(한글·영문·숫자) 사이에서 줄의 top 이 바뀌면 낱말 중간 줄바꿈으로 센다(1px 이하 sr-only·SVG 제외). 회전 초점: 이동 버튼에 `focus()` 를 준 뒤 `setViewportSize` 로 가로·세로를 오가며 `document.activeElement` 의 `data-testid` 를 비교. `[D7-ROTATE-REVEAL]`(6차 통합)은 같은 단계의 세 시점(회전 전·가로·세로 복귀)에서 `focusSight` 로 초점 요소의 `getBoundingClientRect()` top·bottom 과 `innerHeight` 를 재어 셋 다 `top ≥ -1` · `bottom ≤ 창 높이 + 1` 이어야 통과한다(측정 대기는 §1 판정 규칙, 값은 report.json S4 `profiles[].rotation.moveFocus.sight`). 빠른 이동은 `[data-testid=past-jump|future-jump] a` 첫 링크에 `focus()` 를 준 뒤 같은 방식으로 `document.activeElement` 의 `id`·빠른 이동 포함 여부를 비교(각 시점 settle 400ms 뒤 — 8차/flaky8 부터는 그 뒤 `nextFrames`(rAF 2회) 다음에 잰다). 입력 글꼴 16px 미만(iOS 초점 확대 유발)은 모든 화면 0개.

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

총 Tab/Shift+Tab 89회. 초점 정지 19곳 모두 초점 링 보임, 화면 안, 상단 막대에 가리지 않음. 8차/flaky8 부터 각 정지는 목표에 닿은 뒤 `nextFrames`(rAF 2회) 다음에 다시 재서 그 값으로 점검한다(키 직후 값과 다르면 `inViewportAtKey` 로 기록 — verify8b·verify8c WebKit 두 실행 모두 0건).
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
| M-ipad-safari-engine (Playwright WebKit) | **8차**: Playwright 1.63.0 + WebKit 26.6(`/opt/pw-webkit/webkit-2359/pw_run.sh`, 리눅스 헤드리스), 같은 기기 프로필(iPad gen 7 등)을 WebKit 엔진으로 | `npm run e2e -- --engine webkit --ports 9241-9249`(verify8c 14:32 · 14:35 — 보강 중간 verify8b `--ports 9131-9139` 12:03 · 12:07 도 같은 숫자, 그 밖의 실행은 §3 실행별 표) | 두 번 모두 S1~S7 실패 0, 단계 151/151, error 284/284, 건너뜀 10(`[FAV-1]` 404 — 시작 탐침 0건). 8차 중간 verify8 09:16 은 282/284(간헐 2 — 하네스 측정 시점으로 분류·수정). 첫 실행(08:28)이 찾은 제품 결함 2종은 고침 | pass-skip(통과로 세지 않음) — 실기기 아님 | automated-test(webkit) |
| M-android-chrome-real | 실기기 없음 | — | — | **미검증** | unverified |
| M-ipad-safari-real | 실기기 없음 | — | — | **미검증** | unverified |
| E2E-F1-CTX (7차) | Chromium 158, 과거 Pixel 7 · 미래 iPad 컨텍스트 2개 | S1 A 방 만들기·코드 입장 뒤 각 컨텍스트 좌석 표 | 과거 기기 past 만, 미래 기기 future 만(재접속 키 있음) | 통과 | emulation |
| E2E-F2-TILES (7차) | 같음, S1 B | `타일로 직접 조립` 네 칸 click → 저장·심사 → 제출 | `aria-pressed` 4/4, `meaningSource=tiles`(cage·carry·fire_spirit·on_fire_dies), 승인·제출 → 과거 takeEmber·releaseBird | 통과 | emulation |
| E2E-F3-RESET (7차) | 같음, S1 A 시험 단계(Pixel 7 과거) | 키보드로 연 되감기 확인 대화 → `취소` / Esc / `↺ 되감기`, 그리고 브라우저 기본 초점 복귀를 지운 채 `취소` / Esc | 닫힌 뒤 초점 `past-action-resetTrial`(세 경우 + 앱 복귀만 두 경우, 앱 `focus()` 각 1회), 취소·Esc 명령 0, 확인 뒤 resetTrial committed·드러난 정보 0·되감기 1회, 다시 쓴 기능 표식 같음 — `[F3-RESET-FOCUS]` 3·`[F3-RESET]` 2·`[F3-RESET-FOCUS-APP]` 2 | 통과 | emulation |
| E2E-F5-NO-DRAG (7차) | Chromium 158, Pixel 7·iPad 세로 에뮬, `setViewportSize`, `scrollIntoView` 계수 | 회전 전 120px 넘게 화면 밖인 초점 조작 → 회전 → 되돌림 | 두 프로필 scrollIntoView 0회·같은 초점, 8차부터 두 단계 scrollY 가 초점 없는 대조 회전과 ±1px — 8차 patch8c 부터는 같은 페이지 대조와 새 컨텍스트 대조 둘 다와(값은 §3 S4 회전 표 — verify8c 차 0, 두 엔진) | 통과(에뮬레이션 · 8차는 WebKit 도) | emulation |
| E2E-F6-CATALOG (7차 · 8차 화면 안내 점검 추가) | Chromium 158(8차는 WebKit 26.6 도), iPad 에뮬(S2) | 도록 표시·`⎙ 인쇄`·print 매체·`⇩ HTML로 저장`·`⇩ JSON으로 저장` | 도판 1·마지막 면·연습 도록·아이의 일기, `window.print` 1회, 도구 막대 숨김, HTML 4,639자(script 없음)·JSON 1,835자·엔트리 1 — `[F6-*]` 5개(7차). 8차: 저장 뒤 보이는 안내 `.cat-msg` 와 낭독 영역 `[role=status]` 가 `다운로드를 요청했습니다. 브라우저의 다운로드 목록을 확인하세요.` 이고 '저장했' 없음 — `[F6-*]` 7개, Chromium·WebKit 모두 통과 | 통과 | automated-test |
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
| E2E-favicon | 전체 Chrome 158 실행 파일(헤드리스) S1~S7 + 헤드리스 셸 S4 4프로필 | `<head>` 아이콘 링크, 콘솔·HTTP `/favicon.ico` 404 | data: SVG 링크 1개(150×150 으로 그려짐), 404 0건 (3차 빌드 + 전체 Chrome: S1 에서 404 1건). 8차: 404 점검은 전체 Chrome 실행에서만 — d7anchor S3 ✓ / 아이콘 뺀 빌드 ✕, 기본 실행은 건너뜀 | 해결 확인 | automated-test |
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
| Playwright WebKit(자동 — 실기기 아님) | **실행함(8차)** — 최종 verify8c 2회 실패 0, 시나리오 '통과' 0/7(`[FAV-1]` 건너뜀으로 모두 `pass-skip`)(§3) | 리눅스 헤드리스 WebKit 26.6(`/opt/pw-webkit`). 첫 실행이 제품 결함 2종을 찾아 고쳤다(docs/QA.md §12.10.3). Linux·맥용 Playwright WebKit 은 iPadOS Safari 와 엔진 계열만 같고 판·플랫폼(터치·가상 키보드·주소창·회전 이벤트)이 달라, iPad Safari 실기기 줄을 채우지 않는다. 7차에는 설치 금지로 미실행(종료 코드 3) |
| Android Chrome 크기·DPR·터치·UA (412×839·863×360·360×740) | 에뮬레이션 통과(5차: 가로 휴대폰 첫 행동 버튼 경고 해소) | S4 M-android-*, S7 M-phone-360 (엔진은 데스크톱 Chromium 158 이라 실제 Chrome 153 모바일과 다를 수 있음) |
| iPad·iPhone 크기·DPR·터치·UA (810×1080·1080×810·390×844) | 에뮬레이션 통과 | S4 M-ipad-*, S7 M-phone-390 (엔진은 Chromium) |
| 3장 관문 긴 버튼·도록 마지막 면 | 에뮬레이션 통과 | S7 (준비는 WS 봇, 관문·도록은 브라우저 조작). 1·2장을 화면으로 이어서 하는 3장 전체 화면 흐름은 S1(1·2장)과 S7(3장)로 나눠 본다 |
| 회전 중 상태·초점 유지(이동 버튼·빠른 이동·작성 칸·확인 대화), 회전 뒤 초점 이동 버튼이 화면 안(6차 통합 `[D7-ROTATE-REVEAL]` — 배치가 바뀌는 Pixel 7 회전과 배치가 그대로인 iPad 회전), 회전 전 화면 밖이던 초점 조작으로 끌려가지 않음(7차 `[D7-NO-DRAG]`) | 에뮬레이션 통과 | `setViewportSize` 로 뷰포트만 바꿈. 실제 방향 전환 이벤트·주소창 높이 변화·Safari 의 회전 재배치는 미검증. 390×844↔844×390 은 Pixel 7 컨텍스트에서 크기만 바꾼 것(iPhone UA·DPR 아님) |
| `/favicon.ico` 요청 | 전체 Chrome 헤드리스로 확인(8차 d7anchor S3 — 기본 실행은 판정 불가 건너뜀) | 실기기 브라우저(탭 아이콘·홈 화면 추가)는 미검증 |
| 가상 키보드가 화면을 가릴 때 배치, 핀치 줌, 실제 손가락 크기·제스처 | 미검증 | 에뮬레이션으로 재현 불가 |
| 실제 인쇄 미리보기·종이 쪽 나눔, 기기의 실제 파일 저장 | 미검증 | `window.print` 호출과 print 매체 CSS(도구 막대 숨김), Playwright 다운로드 이벤트의 파일 내용만 확인(`[F6-*]` — 8차에 Chromium·WebKit 모두). 앱은 파일이 생겼는지 확인하지 않으므로 8차부터 화면 안내는 `다운로드를 요청했습니다. 브라우저의 다운로드 목록을 확인하세요.`(7차까지 `… 파일로 저장했습니다.`) — 실제 파일은 사람이 브라우저 다운로드 목록에서 확인한다(docs/PLAYTEST.md §8.3 17) |
| 한글 입력기 조합·자동 수정·가상 키보드 | 미검증 | E2E 는 `fill` 로 문장을 한 번에 넣어 입력기 조합을 거치지 않는다 |
| 네트워크 끊김 → 자동 재연결·입장 재시도(RR-13) | 미검증(E2E) | 서버·클라이언트 단위 테스트 범위. E2E 는 `claimNonce` 형식·비공개와 페이지 닫기 → '이어하기'만 시험 |
| 방이 사라진 뒤 안내(`✕ 방 사라짐`) | 미검증(E2E) | 서버 재시작이 필요해 이 E2E 에 넣지 않음. 클라이언트 테스트(session-errors)로 확인됨 |
| 사람 대상 재미·균형(C6) | 자동 테스트 대상 아님 | `docs/PLAYTEST.md` 로 인계 |

### 사람이 실기기에서 볼 점검 목록 (인계)

실기기 점검표는 [`PLAYTEST.md`](PLAYTEST.md) §8 하나로 관리한다(7차에 이 문서의 예전 9항목 목록 — 확인 대화·주소창·가상 키보드·입력 확대·회전·인쇄·터치·3장 긴 버튼·탭 아이콘 — 을 그쪽 1~17번(9-1~9-4 회전 나눔, 16 한글 입력, 17 도록 파일 저장)으로 합쳤다). 그 표는 Android Chrome·iPad Safari 실기기 칸과 Playwright WebKit(자동) 칸을 따로 두고, 각 항목에 비교용 자동 점검 이름을 적어 두었다. 실기기가 없으면 칸을 비워 미검증으로 남긴다.

## 6. 알려진 문제 · 관찰 (5차 실행 기준 — 6차·7차·8차 행 더함)

| ID | 심각도 | 위치 | 재현 | 상태 |
|---|---|---|---|---|
| LAND-1 가로 화면 첫 행동 위치 | minor(관찰) | `apps/client/src/screens/past/layout.ts` `PAST_SLOT_ORDER.wideShort`, `past.css` `.past[data-layout='wideShort']`, `tutorial/guideLayout.ts` | 3차: Pixel 7 가로 2.29화면, iPad 가로 1.22화면. 4차: 1.11·0.90화면, Pixel 7 가로 버튼 아래 끝 443px > 360px(`warn` 1건) | **해결 확인(5차 결정 7 목표 달성)** — Pixel 7 가로 863×360 288~332px(0.80화면), 뷰포트만 844×390 288~332px(0.74화면): 두 크기 모두 버튼 전체가 첫 화면 안. S4 `[LAND-FIT]` `error` 2개·`[LAND-1]` `error` 2개 통과, 경고 0. iPad 가로 0.90화면 그대로 |
| FAV-1 파비콘 404 | cosmetic | `apps/client/index.html` 등 `<head>` | 3차: 전체 Chrome 실행 파일로 첫 페이지가 `/favicon.ico` 를 요청해 404 + 콘솔 오류 1줄 | **해결 확인** — data: SVG 아이콘 링크(외부 파일 없음, 150×150 으로 그려짐). 전체 Chrome(`E2E_CHROMIUM_PATH`)으로 S1~S7 `[FAV-1]` 점검 모두 통과(404 0건). 같은 조건에서 3차 빌드는 S1 에서 404 1건으로 실패(§7). 헤드리스 셸은 원래 요청하지 않아 기본 실행에서는 `[FAV-1] 아이콘 링크` 점검이 실질 검사다. 8차: Playwright WebKit 도 아이콘 링크가 없어도 요청하지 않아 404 점검은 건너뜀(실행마다 10건 — 시나리오 `pass-skip`). 헤드리스 셸 Chromium 의 같은 10건은 늘 통과로 세던 것(review8 R8-FAV1-CHROMIUM-HOLLOW-PASS)을 d7anchor 가 고쳐, 판정할 수 있는 실행(전체 Chrome)에서만 점검하고 기본 실행은 건너뜀 — 그래서 기본 Chromium 도 0/7 `pass-skip`. 전체 Chrome S3: 아이콘 링크 있음 ✓ · 뺀 빌드 ✕. 판정 가능 여부는 처음에 경로 이름으로 가르다가(이름만 바꾼 래퍼로 헛통과 — R8B-FAV1-PATH-NAME-FORGEABLE) favcap 이 실행 시작 탐침으로 바꿨다(위조 래퍼·헤드리스 셸·WebKit 은 탐침 0건 → 건너뜀). 전체 Chrome 의 0건은 실행 단위 증거라 시나리오별로는 방 서버 주소를 처음 연 페이지만 증거다(patch8c 가 점검 이름에 표시 — R8C-FAV1-PER-SCENARIO-CACHE). 최종 verify8c 전체 Chrome S1~S7: 10건 ✓(증거 S1 past 1 · cached 9) |
| E2E-ch3 3장 긴 버튼 미측정 | 검증 공백 | E2E 범위 | 3차: E2E 는 1·2장까지만 진행 — 3장 관문 선택지 줄바꿈·도록 마지막 면 미측정 | **해결(측정함)** — S7 신설. 360×740·390×844·1280 에서 두 라벨 모두 낱말 중간 줄바꿈 0·넘침 0·터치 ≥44, 휴대폰 라벨 2줄. 3차 클라이언트로 같은 S7 을 돌려도 통과 — 측정 공백이었을 뿐 결함은 아니었다 |
| 3장 사건 시제 | cosmetic | `packages/game-cage/src/content/chapters.ts` `FINAL_SIGNAL_TEXT` | 3차: 도록 3장 사건 `청동판을 신호대에 매달아 울린다` / `청동판으로 노을빛을 던진다`(현재형) | **해결 확인** — `울렸다` / `던졌다`. S7 `[TENSE]` 점검 통과. 3차 서버·클라이언트로 S7 을 돌리면 이 두 점검만 실패(§7) |
| R3-CLIENT-ROTATE-MOVE-FOCUS | minor(a11y) | `apps/client/src/ui/keepFocus.ts` | 3차: 휴대폰 세로에서 이동 버튼에 초점 → 가로 → 세로 뒤 초점이 body | **해결 확인** — S4 Pixel 7·iPad 세로에서 같은 `past-move-furnace`. 3차 빌드: Pixel 7 에서 body(§7) |
| R4-CLIENT-JUMPNAV-ROTATE-FOCUS (빠른 이동 회전 초점) | minor(a11y) | `apps/client/src/ui/JumpNav.tsx`(`data-focus-fallback`)·`ui/keepFocus.ts` | 4차 후속 지적: 좁은 배치 전용 빠른 이동 링크에 초점을 둔 채 가로로 돌리면 링크가 사라져 초점이 body | **해결 확인(5차 E2E 회귀 점검 신설, 결정 9)** — S4 `[JUMP-ROTATE]` 4개(과거·미래 × 412×839↔863×360·390×844↔844×390): 가로에서 `#past-chapter-title`/`#fx-chapter-title`, 세로 복귀 뒤에도 같은 제목. 3차 빌드로 같은 S4 를 돌리면 4개 모두 가로·세로 복귀 body 로 실패(§7) |
| D7-SAME-LAYOUT-ROTATE (6차 팀장 통합 — `[D7-ROTATE-REVEAL]` 첫 실행이 찾음) | minor(a11y) | `apps/client/src/ui/keepFocus.ts`(`FocusSight.shownBeforeResize`, `watchSight` 의 `settled`) | 첫 실행(`--ports 8901-8909`): M-ipad-portrait 810×1080 → 1080×810 은 두 방향 모두 넓은 배치(`is-wide`)라 배치 값이 바뀌지 않아 `useKeepFocusAcross` 의 D7 스크롤이 돌지 않았고, 초점 이동 버튼이 세로 877/939 ≤ 1080 → 가로 888/949 > 810 으로 화면 밖에 남음 — 6/7, 점검 274/275 | **해결 확인** — 창 크기 변화가 가라앉은 뒤(`SIGHT_SETTLE_MS` 500 + 50ms) 크기가 바뀌기 전 화면 안이던 초점 요소가 지금 화면 밖이면 보이게 스크롤. 재실행(`--ports 8911-8919`) iPad 가로 749/810 ≤ 810, 7/7·275/275. 회귀 테스트 `test/regression/wave6.final.test.ts` D7-SAME-LAYOUT-ROTATE 6개 |
| WebKit 미실행 (7차) → 실행 (8차) | 검증 공백 → 해소(실기기는 아님) | 7차: 이 환경(설치 금지) / 8차: `/opt/pw-webkit` 설치 | 7차 `--engine webkit` 다섯 번 모두 종료 코드 3·engine-missing | **8차 실행함** — §3 'Playwright WebKit 결과'. 7차에 '엔진 차이로 실패할 수 있는 곳'으로 적은 맥 WebKit Tab 키보드 탐색·포인터로 연 대화의 초점은 리눅스 WebKit 에서 실패하지 않았고(실기기는 미검증), `[FAV-1]` 은 계획대로 건너뜀. 실제로 난 실패는 아래 W8-* 행 |
| R7-F3-FOCUS-NATIVE-MASK (7차 review7) | minor(점검 공백) | `e2e/scenarios/s1-two-player.mjs` | `ConfirmDialog.tsx` 의 초점 복귀 줄을 지운 빌드로도 S1 38/38 — Chromium `<dialog>` 가 닫힐 때 초점을 스스로 되돌림 | **해결(점검 보강, fix7)** — `[F3-RESET-FOCUS-APP]` 2개: 같은 변이 빌드 38/40 실패, 정상 빌드 40/40(§7). Chromium 에서 흉내 낸 것이라 WebKit·Safari 결과를 대신하지 않음 |
| R7-SKIP-HIDDEN-IN-SCENARIO-PASS (7차 review7) | minor(집계) | `e2e/lib/helpers.mjs`·`e2e/run.mjs` | 핵심 흐름 점검이 건너뛰어져도 시나리오 '통과'·종료 코드 0 | **해결(fix7)** — `e2e/lib/summary.mjs`: `pass-skip`·`passedWithSkips`·요약 첫머리 태그·종료 코드 4. 회귀 `test/regression/wave7.e2e-harness.test.ts` 9개 |
| E2E 하네스 nit (7차 review7) | nit | `e2e/scenarios/s4-devices.mjs`·`e2e/run.mjs` | S4 '되감기 확인 대화 연 채 회전' 단계가 버튼이 없으면 건너뜀으로 세지 않고 성공 처리 · `--only` 에 없는 ID 면 '0/0 통과'·종료 코드 0 · 머리 주석의 엔진 문구 | **해결(7차 팀장 통합)** — docs/QA.md §12.9.5 |
| W8-S4-IPADL-FACE-TAP (8차 WebKit 첫 실행) | minor(제품, WebKit 한정 — 진행은 막지 않음) | `apps/client/src/styles/future.css` `.fx-stage` | S4 M-ipad-landscape(WebKit): 부위 조사 직후 '출토 맥락' 면 버튼 탭 — 돋보기 렌즈가 빠질 때 WebKit 스크롤 앵커링이 문서를 옮겨(scrollY 693 → 497) 클릭이 유물 그림에 떨어짐. 한 번 더 탭하면 진행 | **해결(client8)** — `.fx-stage { overflow-anchor: none }`(문서 전체 앵커링은 그대로). 실패 테스트 `apps/client/test/webkit-defects.test.ts`. 수정 뒤 WebKit S4 52/52 · 109/109. 실제 iPad Safari 는 미확인 |
| W8-S4-RO-LOOP (8차 WebKit 첫 실행) | minor(제품 — 화면 영향 확인 못 함) | `apps/client/src/screens/past/PastMap.tsx`·`past.css` `.pm-measure` | S4 회전·뷰포트 변경 프로필 3개에서 `ResizeObserver loop completed with undelivered notifications.` pageerror(WebKit). 같은 window error 가 Chromium 에서도 나지만 Playwright pageerror 로 넘어오지 않아 Chromium 실행은 못 봄 | **해결(client8)** — 높이 0 측정 띠를 관찰. 탐침 window error 두 엔진 모두 0 |
| W8-S4-D7-NO-DRAG-WEBKIT (8차) | 하네스 | `e2e/scenarios/s4-devices.mjs` | WebKit 은 초점 있음·없음 모두 회전 뒤 같은 scrollY(1363 → 884) — 버튼이 배치 변화로 화면에 들어와 '두 단계 모두 화면 밖' 대리 지표가 실패 | **해결(webkit8)** — 엄격 조건이 깨질 때만 초점 없는 대조 회전과 scrollY(±1px) 비교. 음성 대조 2엔진 ✕ 2/2(§7). 그 비대칭(R8-D7-NODRAG-ASYMMETRIC-CHROMIUM-SHIFT)은 아래 W8-D7-CHROMIUM-ANCHOR 에서 해결 |
| W8-D7-CHROMIUM-ANCHOR (8차 review8 지적 → d7anchor) | minor(제품, Chromium 한정 — 읽던 자리가 옮겨질 뿐 진행은 막지 않음) + 하네스 판정 비대칭 | `apps/client/src/screens/past/useMedia.ts`(`MediaHub`) · `e2e/scenarios/s4-devices.mjs`(`noDragVerdict`) | Chromium Pixel 7 회전(412×839 → 863×360 → 412×839) 때 초점이 있으면 scrollY 2212 → 986 → 1290, 초점 없는 대조 2212 → 1370 → 2212 — 회전 한 번에 미디어 쿼리 change 가 둘로 나뉘어 중간 배치가 그려지고, 그때 되살린 초점의 `focus()` 가 레이아웃을 강제해 스크롤 앵커링이 문서를 옮김. 버튼이 두 단계 모두 화면 밖이라 그때 판정은 통과 | **해결(d7anchor)** — `MediaHub`: 어느 쿼리가 바뀌든 모두 다시 읽어 렌더 한 번(CSS·전역 `overflow-anchor` 안 씀). 판정: 대조 회전을 늘 하고 모든 단계를 ±1px 비교. 수정 뒤 두 엔진 대조와 차 0(verify8b), 수정 전 빌드 Chromium ✕, 끌림 변이 두 엔진 ✕(§7). 회귀 `apps/client/test/media-hub.test.ts`(7)·`test/regression/wave8.e2e-harness.test.ts`(19). 그 뒤: 대조가 무효면 엄격 조건으로 통과하던 빈틈은 d7ctl 이 판정 불가(종료 코드 4)로 닫았고(R8B-D7-INVALID-CONTROL-STRICT-PASS), blur 뒤에도 남는 끌림을 같은 페이지 대조가 놓치던 빈틈은 patch8c 가 새 컨텍스트 대조로 닫았다(R8C-D7-STALE-MEMORY-CONTROL-HOLLOW-PASS — §3 S4 판정 규칙) |
| WebKit 간헐 실패 2종 (verify8 09:16 의 2건 · d7anchor 10:31 의 S5 1건) | 하네스(측정 시점) — 처음엔 재현 안 됨(verify8·d7anchor), 8차/flaky8 이 다시 분류 | `e2e/lib/helpers.mjs` `nextFrames` · `e2e/scenarios/s4-devices.mjs` `jumpRotate` · `e2e/scenarios/s5-keyboard.mjs` `tabTo` | S4 `[JUMP-ROTATE]`·S5 초점 화면 안 스크롤이 부하 때만 실패 — WebKit 이 resize·미디어 쿼리 change 와 '초점 요소 보이게 스크롤'을 다음 렌더링 갱신·레이아웃 뒤로 미루는데 하네스가 그 전에 쟀다(탐침: 실패한 측정 모두 첫 프레임에서 기대 상태) | **해결(flaky8)** — 그 측정만 rAF 2회(상한 5000ms, 넘으면 실패) 뒤로 옮김, 조건·settle 400ms 그대로. 부하 전/후 S4,S5 실패 4/6 → 0/6, S5 단독 같은 수 42:42 에서 1:0. 음성 대조(초점이 정말 화면 밖·빠른 이동이 정말 안 그려짐) 새 측정 WebKit·Chromium ✕. 회귀 `test/regression/wave8.e2e-frames.test.ts`(docs/QA.md §12.10.3) |
| R8B-FAV1-PATH-NAME-FORGEABLE (8차 review8b) | minor(하네스) | `e2e/lib/helpers.mjs` · `e2e/run.mjs` | `[FAV-1]` 판정 가능 여부를 실행 파일 경로 이름으로만 정해, 이름에 headless_shell 이 없는 래퍼로 헤드리스 셸을 주면 아이콘 없는 빌드도 '404 없음' ✓ 헛통과 | **해결(favcap)** — 실행 시작 탐침(`probeFaviconCapability` → `faviconProbeMode`, §1 판정 규칙). 위조 래퍼 + 아이콘 뺀 빌드 S3 → 탐침 0건 · 건너뜀 · 종료 코드 0(`e2e/runs/20261202T1314Z-chromium-favcap-s3-forgedwrapper-noicon/`). 회귀 `test/regression/wave8.e2e-fav.test.ts` |
| R8B-D7-INVALID-CONTROL-STRICT-PASS (8차 review8b) | minor(하네스) | `e2e/scenarios/s4-devices.mjs` | `[D7-NO-DRAG]` 대조가 무효(출발점 문서 높이·scrollY 불일치 등)면 엄격 조건(두 단계 모두 화면 밖)으로 통과 — 변이 `dist-dragdoc` 에서 화면 밖에 머무는 끌림을 놓침 | **해결(d7ctl)** — 같은 출발점으로 3회까지 다시 맞추고 끝내 무효면 판정 불가(핵심 흐름 건너뜀, 종료 코드 4) 또는 실패. 같은 변이 Chromium 판정 불가 2/2(`e2e/runs/20261202T1313Z-chromium-d7ctl-s4-negctl-dragdoc/`), 끌림 없는 `dist-doconly` 종료 코드 4(`e2e/runs/20261202T1419Z-chromium-patch8c-s4-negctl-doconly/`). 회귀 `wave8.e2e-harness` |
| R8C-D7-STALE-MEMORY-CONTROL-HOLLOW-PASS (8차 review8c) | major(하네스 — d7anchor 대칭 판정의 전제) | `e2e/scenarios/s4-devices.mjs` | 같은 페이지 대조는 blur 만 하므로 blur 뒤에도 남는 끌림(마지막 초점 조작을 기억했다가 resize 때 scrollBy — 변이 `dist-stale`)을 대조도 같이 겪어 WebKit 종료 코드 0 헛통과 | **해결(patch8c)** — 새 브라우저 컨텍스트 대조와도 ±1px 로 같아야 통과(§1 판정 규칙). 고치기 전 헛통과 `e2e/runs/20261202T1350Z-webkit-patch8c-s4-negctl-stale-prefix/` → 고친 뒤 두 엔진 ✕(`e2e/runs/20261202T1408Z-webkit-patch8c-s4-negctl-stale/` · `e2e/runs/20261202T1411Z-chromium-patch8c-s4-negctl-stale/`). 회귀 `wave8.e2e-harness` |
| R8C-FAV1-PER-SCENARIO-CACHE (8차 review8c) | minor(하네스 표시 — 이전부터 있던 한계) | `e2e/lib/helpers.mjs` | 전체 Chrome 은 파비콘 실패를 브라우저 전역·주소별로 캐시해, 방 서버 주소를 처음 연 컨텍스트 다음부터의 '404 0건'은 그 시나리오의 증거가 아님 | **표시 추가(patch8c)** — 0건 점검 이름에 증거 범위(first·cached·unknown), 통과 조건은 그대로. 판정 가능이 실행 단위인 한계는 남음(docs/QA.md §14) |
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

### 7차 — 새 점검과 집계 규칙이 결함을 잡는가 (변이 빌드·강제 건너뜀)

저장소 파일은 고치지 않고, 스크래치 사본에서 클라이언트를 한 곳만 되돌려 빌드한 뒤 `--dist` 로 돌렸다(헤드리스 셸).

| 실험 | 명령 · 시각(UTC) | 결과 |
|---|---|---|
| `keepFocus.ts` 의 R6-D7-STALE 수정만 되돌린 클라이언트(회전 전 화면 밖이던 초점으로 끌려가는 빌드) | `node e2e/run.mjs --only S4 --dist <변이 빌드> --out <스크래치>`(7차/e2e7 02:03:30~02:04:23) | 종료 코드 1 — `[D7-NO-DRAG]` 2개 모두 실패(Pixel 7 가로 0/61 화면 안·scrollIntoView 1회, iPad 가로 77/160·1회), `[D7-ROTATE-REVEAL]` 2개는 통과. review7 도 keepFocus 를 '늘 보이게 스크롤'로 바꾼 빌드로 S4 111/113·종료 코드 1 확인 |
| `ConfirmDialog.tsx` 의 `returnFocus.current?.focus?.();` 줄을 지운 클라이언트 | `node e2e/run.mjs --only S1 --dist <변이 빌드> --out <스크래치>` — 점검 추가 전(review7 02:35:22~02:35:37, fix7 재현 02:40:52~02:41:07) / 추가 뒤(fix7 02:42:17~02:42:32), 정상 빌드(02:42:37~02:42:53) | 추가 전: S1 38/38·종료 코드 0(Chromium 이 초점을 스스로 되돌려 가려짐). 추가 뒤: 38/40·종료 코드 1 — `[F3-RESET-FOCUS-APP]` 2개 실패(초점 body, 앱 `focus()` 0회). 정상 빌드: 40/40(앱 `focus()` 1회) |
| `[D7-NO-DRAG]` 전제를 일부러 깨뜨림(스크래치 사본 `NO_DRAG_MARGIN_PX=100000`) | `node e2e/run.mjs --only S4 --dist <빌드> --out <스크래치>`(fix7 02:45:28~02:46:13) | 종료 코드 4, S4 상태 `pass-skip`(단계 52/52·점검 111/111, 건너뜀 2건 — 핵심 흐름 2), `passed` 0·`passedWithSkips` [S4], 요약 첫머리 '건너뜀 2건(통과로 세지 않음: [D7-NO-DRAG] — S4), 그중 핵심 흐름 2건 → 핵심 흐름 미검증'. 고치기 전 하네스는 같은 상황에서 '통과'·종료 코드 0 이었다 |

즉 `[D7-NO-DRAG]` 는 R6-D7-STALE 규칙이 빠진 클라이언트를, `[F3-RESET-FOCUS-APP]` 은 앱의 초점 복귀 코드가 빠진 클라이언트를 Chromium 에서 잡고, 핵심 흐름 점검이 건너뛰어지면 '통과'로 보이지 않는다.

### 8차 — 새 점검·판정이 결함을 잡는가 (변이 사본·음성 대조)

저장소 파일은 고치지 않고 스크래치 사본에서 한 곳만 바꿔 빌드한 뒤 `--dist` 로 돌렸다(보존 폴더가 있는 것은 이름을 적었다).

| 실험 | 명령 · 시각(UTC) | 결과 |
|---|---|---|
| 옛 `CatalogScreen.tsx`(성공 문구 `… 파일로 저장했습니다.`) — save8 | Chromium `node e2e/run.mjs --only S2 --ports 8971-8979 --out <스크래치>`(사본, 08:24:25~08:24:31) | 종료 코드 1, S2 11/13 — 새 `[F6-SAVE-HTML]`·`[F6-SAVE-JSON]` 화면 안내 점검 2개 ✕(보이는 안내·낭독 영역 = 'cage-catalog-GL6QP.html 파일로 저장했습니다.' 등), 기존 다운로드 이벤트·파일 내용 점검은 ✓ |
| JSON 저장 문구만 옛 문구로 바꾼 빌드 — review8 | Chromium `--only S2 --dist <변이 빌드>`(09:15:15~09:15:19) | 종료 코드 1, 12/13 — `[F6-SAVE-JSON]` 화면 안내만 ✕. JSON 쪽 점검도 헛돌지 않는다 |
| 창 크기 변화가 가라앉으면 초점 요소 쪽으로 `window.scrollTo` 하는 변이 빌드(scrollIntoView 를 쓰지 않는 끌려감) — webkit8 | `--only S4 --dist <변이 빌드>` WebKit(08:46:07~08:47:35) · Chromium(08:47:35~08:48:32) — `e2e/runs/20261202T0846Z-webkit-s4-negctl-dragmutant/` · `e2e/runs/20261202T0847Z-chromium-s4-negctl-dragmutant/` | 두 엔진 모두 `[D7-NO-DRAG]` ✕ 2/2(WebKit Pixel 7 scrollY 610 대 대조 1363/884, iPad 490 대 871/671) — 대조 회전을 더한 판정도 끌려감을 잡는다 |
| 클라이언트 수정 3파일(`PastMap.tsx`·`future.css`·`past.css`)만 `0933063` 으로 되돌린 빌드 — review8 | WebKit `--only S4`(09:19:10~09:20:33) | 종료 코드 1, 46/47 · 95/98 — ResizeObserver 루프 pageerror 3 · iPad 가로 면 탭 단계 실패 재현. 고친 빌드는 52/52 · 109/109 |
| 대조 회전을 늘 돌게 바꾼 하네스 사본 — review8 | Chromium S4(09:24:39~09:25:46), 같은 사본 + html·body `overflow-anchor: none`(09:28:32~09:29:37) — `e2e/runs/20261202T0924Z-chromium-review8-s4-forcectl/` · `e2e/runs/20261202T0928Z-chromium-review8-s4-forcectl-noanchor/` | 둘 다 113/113 통과. 기록값: Pixel 7 초점 회전 2212 → 986 → 1290, 초점 없는 대조 2212 → 1370 → 2212 — 초점만으로 922px 이동이 그때 판정에서는 strict 통과였다. `overflow-anchor: none` 사본에서는 두 값이 같아짐(2212 → 1370 → 2070) → R8-D7-NODRAG-ASYMMETRIC-CHROMIUM-SHIFT. d7anchor 가 원인을 찾아 `MediaHub` 로 고치고 판정을 대칭으로 바꿈(아래 줄) |
| 새 대칭 판정 — 수정 전 클라이언트 빌드(JS md5 `78cd6917…`)와 끌림 변이 빌드 — d7anchor | `--only S4 --dist <빌드>` Chromium·WebKit(10:25:23~10:27:21) — `e2e/runs/20261202T1025Z-chromium-d7anchor-s4-negctl-nofix/` · `e2e/runs/20261202T1025Z-webkit-d7anchor-s4-negctl-nofix/` · `e2e/runs/20261202T1025Z-chromium-d7anchor-s4-negctl-dragmutant/` · `e2e/runs/20261202T1025Z-webkit-d7anchor-s4-negctl-dragmutant/` | 수정 전 빌드: Chromium 종료 코드 1 · 108/109 — `[D7-NO-DRAG]` Pixel 7 ✕(차 -384/-922), WebKit 109/109(이 결함이 없음). 끌림 변이: 두 엔진 107/109 — `[D7-NO-DRAG]` ✕ 2/2. 수정 빌드는 두 엔진 109/109(대조와 차 0) |
| 아이콘 링크 한 줄을 뺀 빌드를 전체 Chrome 실행 파일로 — d7anchor | `E2E_CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome … --only S3 --dist <빌드>`(10:37:51~10:37:56) — `e2e/runs/20261202T1037Z-chromium-d7anchor-s3-fullchrome-negctl-noicon/` | 종료 코드 1, 13/14 — `[FAV-1]` 404 1건 ✕. 같은 명령으로 정상 빌드는 14/14(10:37:46~10:37:51). 판정할 수 있는 실행에서는 `[FAV-1]` 이 헛돌지 않는다 |
| 측정을 프레임 뒤로 옮긴 하네스(`nextFrames`)가 진짜 결함을 가리는지 — flaky8 음성 대조 9실행 | A(‘초안 저장’·‘심사 받기’ 버튼을 화면 아래 바깥에 고정, S5) · B(넓은 배치 걸쇠, S4) · B2(빠른 이동에 초점이 있으면 넓은 배치 유지, S4) 각각 새 측정 WebKit · 예전 측정 WebKit · 새 측정 Chromium(11:07:44~11:15:48) — `e2e/runs/20261202T1107Z-webkit-flaky8-negctl-a-new/` 등 9폴더(docs/QA.md §12.10.2) | 9/9 ✕ — A 25/26, B 단계 45/46(시작 링크 없음), B2 93/94(원래 증상 '→ 412×839: #fx-chapter-title(빠른 이동 없음)') |
| 스크래치 사본 변이 — review8b(보고서는 스크래치 `w8b/review8b/runs/`, `e2e/runs/` 에 옮기지 않음) | 끌림 변이(`dist-drag`) 새 하네스 Chromium(12:16:08~12:17:06)·WebKit(12:18:22~12:19:49), 같은 빌드에 `7077621` 하네스(12:17:25~12:18:17), 끌림 + resize 마다 1px div(`dist-dragdoc`, 12:29:06~12:30:04), 아이콘 뺀 빌드를 이름만 chrome 인 헤드리스 셸 래퍼로(12:20:58~12:21:03)·진짜 전체 Chrome 으로(12:21:10~12:21:15), S5 '초안 저장' 초점 때 맨 위로 스크롤 변이 Chromium(12:21:24~12:21:29)·WebKit(12:21:37~12:21:46) | 끌림: 새 하네스 ✕ 2/2(두 엔진), `7077621` 하네스 ✓ 2/2 헛통과 — 대칭 판정이 빈틈을 막음. 끌림 + 1px: 대조가 무효가 되어 `[D7-NO-DRAG]` 두 프로필 strict ✓ — 그때 남은 빈틈 R8B-D7-INVALID-CONTROL-STRICT-PASS(d7ctl 이 고침 — 아래 줄). 래퍼: `[FAV-1]` ✓ 헛통과(14/14) · 진짜 전체 Chrome ✕(13/14) — 그때 남은 빈틈 R8B-FAV1-PATH-NAME-FORGEABLE(favcap 이 고침 — 아래 줄). S5 변이: 두 엔진 ✕(25/26) — `nextFrames` 뒤 측정이 화면 밖 초점을 가리지 않음 |
| 이름 위조 래퍼·헤드리스 셸·WebKit 으로 아이콘 뺀 빌드 — favcap(고친 하네스) | `--only S3 --dist <아이콘 뺀 빌드>`, `E2E_CHROMIUM_PATH=<래퍼>`(13:14:43~13:14:53) · 기본(13:14:54~13:15:03) · `--engine webkit`(13:15:04~13:15:19), 같은 빌드를 진짜 전체 Chrome 으로(13:14:37~13:14:43) — `e2e/runs/20261202T1314Z-chromium-favcap-s3-*`·`e2e/runs/20261202T1315Z-webkit-favcap-s3-noicon/` | 래퍼·셸·WebKit: 탐침 0건 → 건너뜀 · 13/13 · 종료 코드 0(✓ 아님 — 헛통과 없어짐). 진짜 전체 Chrome: 탐침 1건 → `[FAV-1]` ✕ 13/14 · 종료 코드 1 |
| 대조가 무효가 되는 변이 — d7ctl(고친 하네스)·review8c·patch8c | `dist-dragdoc`(끌림 + 문서 끝 1px) Chromium(d7ctl 13:13:40~13:14:47 · patch8c 14:15:42~14:17:00) · WebKit(d7ctl 13:15:03~13:16:38), `dist-doconly`(끌림 없이 문서 끝 1px) Chromium(review8c 13:37:43~13:38:49 — 스크래치 · patch8c 14:19:27~14:20:45 — `e2e/runs/20261202T1419Z-chromium-patch8c-s4-negctl-doconly/`) | dragdoc: Chromium 판정 불가 2/2(예전 strict ✓ 가 없어짐), WebKit ✕ 2/2. doconly: Chromium 판정 불가 2/2 · 실패 0 · **종료 코드 4** — 대조를 맞출 수 없으면 통과가 아니라 핵심 흐름 미검증으로 남는다 |
| blur 뒤에도 남는 끌림 변이 `dist-stale` — review8c(옛 판정)·patch8c(고친 판정) | review8c Chromium(13:34:26~13:35:30)·WebKit(13:35:35~13:37:12) — 스크래치, patch8c 고치기 전 WebKit(13:50:42~13:52:21) · 고친 뒤 WebKit(14:08:29~14:10:14)·Chromium(14:11:28~14:12:41) — `e2e/runs/20261202T1350Z-webkit-patch8c-s4-negctl-stale-prefix/` · `e2e/runs/20261202T1408Z-webkit-patch8c-s4-negctl-stale/` · `e2e/runs/20261202T1411Z-chromium-patch8c-s4-negctl-stale/` | 같은 페이지 대조만 보던 판정: WebKit ✓ 2/2 · 종료 코드 0 헛통과(Chromium 도 iPad ✓). 새 컨텍스트 대조를 더한 판정: 두 엔진 ✕ 2/2(WebKit −306/0 · −109/−19, Chromium −307/−899 · −70/−127) |
| 판정 함수를 예전 것으로 되돌리거나 망가뜨린 하네스 사본 — review8c 16개 · patch8c 9개(+ 기준 사본 1) | `npx vitest run test/regression/wave8.e2e-harness.test.ts test/regression/wave8.e2e-fav.test.ts`(사본마다) | review8c: 16개 모두 1~15건 실패, 변이 없는 사본 53/53. patch8c: 기준 사본 72/72, 고치기 전 하네스 21건 실패, 나머지 8개 1~6건씩 실패 |

즉 새 화면 안내 점검은 옛 저장 문구를, 대칭 판정 `[D7-NO-DRAG]` 은 초점 쪽으로 문서를 끄는 빌드와 Chromium 회전 앵커링 결함이 있는 빌드를, `[FAV-1]` 은 판정할 수 있는 실행(시작 탐침이 1건 · 1건 — 전체 Chrome)에서 아이콘 링크 없는 빌드를 잡고 이름만 바꾼 래퍼에는 속지 않으며, WebKit S4 는 고치기 전 클라이언트의 두 결함을 잡고, 프레임 뒤 측정은 진짜 화면 밖 초점·빠른 이동 누락을 가리지 않는다. review8b 가 변이로 보인 빈틈 두 가지(대조가 무효인 경우의 엄격 통과, 경로 이름만 보는 `[FAV-1]` 판정 가능 여부)는 d7ctl·favcap 이, review8c 가 보인 빈틈(blur 뒤에도 남는 끌림을 같은 페이지 대조가 같이 겪음)은 patch8c 가 고쳤다(docs/QA.md §12.10.5).

## 8. 다른 작업자가 화면을 바꿀 때

- testid 가 바뀌어도 역할·글자 대체로 대부분 계속 돈다. 대체로도 못 찾으면 그 단계가 `찾지 못함: <무엇> (시도: testid, role…)` 로 실패하고 `e2e/out/screens/S?-FAIL-*.png` 가 남는다. report.json `selectors.fallbackCount` 가 0 이 아니면 testid 가 바뀐 곳이 있다는 뜻이다.
- 버튼 글자(접근성 이름)를 바꿀 때는 `e2e/lib/flows.mjs` 의 대체 정규식(예: `/저장하고 심사 받기/`, `/제출 — 과거에게 기능 부여/`, `/면 바로 가기/`, `'새 논문으로 시작'`, `/인용 모두 해제/`)과 면 이름 → id 표 `FACE_ID` 를 함께 고친다.
- E2E 가 기대는 표시: 과거 `.past-grid > .past-slot-*`(칸 순서)·`.past-grid.is-wide/.is-short`, `#past-actions .pa-btn`·`.pa-btn-text`·`.pa-btn-reason`, `[data-testid=past-here] .feat-sym`, `.past-intro`, `.past-head-badges`, 미래 `.fx-chips`, `#fx-composer`, `.fx-evidence input[type=checkbox]`, `.fx-ev-group-title`, `[data-parse-kind]`(화면에 하나)·`.fx-parse-count`·`.fx-parse-notes li`, `[data-testid=future-preserve]`, `[data-testid=future-review-optional]`, `.fx-review`, `.fx-verdict-main`, 도록 `.cat-entry`·`.cat-plate`·`h3.cat-h`('사용 시설'·'그날의 사건')·`.cat-last`·`.cat-route li`·`.cat-closing`, 로비 `.lobby-field-error`·`#lobby-code-err`·`[data-testid=lobby-error]`·`[data-testid=lobby-tickets]`, 공통 `.topbar`, `dialog[open]`·`[data-testid=confirm-cancel]`, `<head> link[rel~=icon]`, 빠른 이동 `[data-testid=past-jump|future-jump] a`·`data-focus-fallback` 과 화면 제목 `h1#past-chapter-title`·`h1#fx-chapter-title`(S4 `[JUMP-ROTATE]` — 제목 id 를 바꾸면 `e2e/scenarios/s4-devices.mjs` 의 `JUMP_NAV` 를 함께 고친다).
- `[D7-ROTATE-REVEAL]`(S4 `focusSight`)은 클라이언트가 창 크기 변화가 가라앉은 뒤(`apps/client/src/ui/keepFocus.ts` `SIGHT_SETTLE_MS` 500 + 50ms) 보이게 한다는 시간에 기대어 회전 뒤 800ms 부터 잰다 — `SIGHT_SETTLE_MS` 를 늘리면 `focusSight` 의 첫 대기(400ms)도 함께 늘린다.
- `[D7-NO-DRAG]`(S4)은 `addInitScript` 로 `Element.prototype.scrollIntoView` 호출을 세고, 회전마다 1300ms 기다린 뒤 잰다. 8차부터 같은 출발점에서 초점 없는 대조 회전을 늘 한 번 더 하고 모든 단계 scrollY 를 ±1px 로 비교한다 — 8차 patch8c 부터는 같은 화면을 새 브라우저 컨텍스트에서 새로 연 대조(과거 조작 초점 이력 없음)도 늘 하고 두 대조 모두와 같아야 통과다(§1 판정 규칙). 회전에 따라 문서 높이가 바뀌는 화면을 만들면 대조가 무효(출발점 불일치)가 되어 통과가 아니라 판정 불가(`undecidable` — 핵심 흐름 건너뜀, 종료 코드 4) 또는 실패가 되므로 report `rotation.noDrag.verdict.verdict` 가 `control` 인지 본다. 전제(회전 전 초점 조작이 120px 넘게 화면 밖 — `NO_DRAG_MARGIN_PX`)를 못 만들면 건너뜀(핵심 흐름 → 종료 코드 4)이다 — 문서 높이가 줄어 전제가 깨지면 후보 조작(이동 버튼 → 지도 칸)을 바꾸고, 기준을 느슨하게 하지 않는다.
- `[F3-RESET-FOCUS-APP]`(S1)은 `HTMLDialogElement.prototype.close` 를 감싸 close 직후 blur 한다 — 확인 대화를 `<dialog>` 가 아닌 것으로 바꾸면 이 점검이 '감싼 close 를 거치지 않음'으로 실패한다(판정 조건에 `neutralized` 가 들어 있음). 되감기 버튼 testid(`past-action-resetTrial`)·대화 testid(`confirm-cancel`)를 바꾸면 S1·S4 를 함께 고친다.
- `[F2-TILES]`(S1 B)는 타일 글자(`새장`·`나르다·데리고 다니다`·`불의 혼`·`불이 죽으면` — `packages/game-cage/src/content/labels.ts`)와 `타일로 직접 조립` 라디오를 역할·글자로 찾는다 — 타일 라벨을 바꾸면 `e2e/scenarios/s1-two-player.mjs` 의 `TILES_B` 를 함께 고친다.
- 미디어 쿼리는 `apps/client/src/screens/past/useMedia.ts` 의 `useMedia` 로만 구독한다(8차 `MediaHub` — 어느 쿼리의 change 가 오든 구독 중인 쿼리를 모두 다시 읽어 렌더 한 번). 화면에서 `matchMedia` 를 따로 들으면 회전 한 번에 중간 배치가 다시 그려져 Chromium 에서 초점이 있을 때 읽던 자리가 옮겨질 수 있다 — `apps/client/test/media-hub.test.ts` 가 소스로 본다, E2E 는 S4 `[D7-NO-DRAG]`.
- `[FAV-1]` 404 를 판정하려면 Chromium 을 `E2E_CHROMIUM_PATH=<전체 Chrome 실행 파일>` 로 돌린다(기본 헤드리스 셸·WebKit 은 건너뜀). 판정 가능 여부는 실행 시작 탐침(`probeFaviconCapability` → `faviconProbeMode`)이 실제 요청·404 감지로 정한다 — 실행 파일 이름은 보지 않는다(이름만 바꾼 래퍼도 탐침 0건이면 판정 불가). 판정 가능은 실행 단위라, 같은 브라우저에서 방 서버 주소를 처음 연 페이지가 든 시나리오의 `[FAV-1]` 만 '0건이 증거'이고 나머지 시나리오의 0건 점검 이름에는 '이 시나리오만의 증거 아님'이 붙는다(patch8c).
- 같은 기계에서 여러 실행을 동시에 돌리면 `--ports` 와 `--out` 을 서로 다르게 준다(`--out` 없이 같은 엔진으로 두 번 돌리면 `e2e/out` 을 서로 덮는다). 동시 실행은 CPU 경합으로 렌더링 갱신을 늦춘다 — 결과를 적을 때 겹친 실행을 note.txt 에 남긴다. 8차 flaky 2건(`[JUMP-ROTATE]`·S5 초점 스크롤)은 하네스가 렌더링 갱신 전에 잰 탓이었다: Playwright WebKit 은 `setViewportSize` 뒤 resize·미디어 쿼리 change 를 다음 렌더링 갱신에서 내고, Tab 초점 뒤 '보이게 스크롤'을 레이아웃 뒤로 미룬다. 그래서 창 크기를 바꾸거나 Tab 으로 옮긴 뒤 화면 상태를 재는 점검은 `nextFrames(page)`(rAF 2회 — 사용자가 보는 프레임, 상한 `NEXT_FRAMES_CAP_MS` 5000ms 를 넘으면 실패) 뒤에 잰다(`jumpRotate`·S5 `tabTo`). 고정 대기를 늘려 맞추지 않는다.
- 도록 저장 안내 문구(`apps/client/src/screens/catalog/download.ts` `DOWNLOAD_REQUESTED_TEXT`)를 바꾸면 S2 의 기대 문구(`e2e/scenarios/s2-practice-catalog.mjs` `SAVE_REQUESTED_MSG`)도 함께 고친다 — `apps/client/test/catalog-download.test.ts` 가 둘이 같은지 본다.
- 미래 무대(`.fx-stage`)의 `overflow-anchor: none` 과 지도 측정 띠(`.pm-measure`, 높이 0)는 WebKit 결함 수정(8차)이다 — 지우면 WebKit S4 의 iPad 가로 면 탭·'(d) 콘솔·페이지 오류 0' 이 다시 실패한다(`apps/client/test/webkit-defects.test.ts` 가 소스로 본다).
- 실행 결과를 남길 때는 `e2e/runs/` 규칙(새 폴더, 덮어쓰지 않음, report.json·console.log, 필요할 때 note.txt)을 따른다 — [`../e2e/runs/README.md`](../e2e/runs/README.md).
- 로비 좌석 표 저장 키(`cage-scholars:tickets:v1`, `{gameId, roomId, roomCode, seatId, reconnectKey}` 배열)를 바꾸면 S7 의 이어받기가 깨진다 — `e2e/scenarios/s7-garden.mjs` 의 `TICKETS_KEY` 를 함께 고친다.
- 3장 관문·마지막 신호 문구(`FINAL_SIGNAL_TEXT`)를 바꾸면 S7 의 `FINAL` 표(기호·choice·action·facility·diary)를 함께 고친다 — 일부러 상수를 가져오지 않고 글자를 적어 두어, 문구가 바뀌면 E2E 가 알린다.
