# 7단계 최종 통합 검증 실행 기록 (2026-12-01, 커밋 839267b)

이 디렉터리는 7단계 커밋 `839267b`(생성·입장 응답 유실 좌석 복구, 좌석 복구 계약 v2 구현)를 최종 통합 검증 담당이 다시 돌린 결과다.
제품 코드는 고치지 않았고 실행만 했다.

**왜 여기에 옮기나.** `npm run e2e`는 실행할 때마다 `e2e/out/`을 통째로 지우고 새로 쓰며, 실행 기록 `test-results/`는 `.gitignore`에 있어 커밋하지 않는다
([test-records.md](../../test-records.md)). 그래서 다음 e2e 실행이나 기록 정리에 이 결과가 덮이거나 사라지지 않도록, 결과 요약을 이 디렉터리로 옮겨 커밋한다.
원본 실행 기록(스크린샷·전체 로그)은 아래 '원본 실행 기록'의 경로에 있고 커밋하지 않는다.

| 파일 | 내용 |
|---|---|
| `README.md` | 이 문서: 검증 커밋, 실행 환경, 명령별 결과, 실패 기록, 원본 경로 |
| `e2e-results.json` | `e2e/out/results.json`에서 시나리오별 `{id, title, pass, checks 수, 실패 확인 라벨, 시간}`과 전체 요약만 추린 것(스크린샷 경로·확인 detail 제외) |
| `vitest-summary.json` | 마지막 `npm test`(05:42:17 UTC)의 `summary.json` 사본(그대로) |
| `vitest-failures.json` | 같은 실행의 `failures.json` 사본(`[]`, 실패 없음) |
| `smoke-summary.txt` | `npm run smoke:client` 출력 끝 요약(단계별 확인 수, 7단계 좌석 복구 확인 줄, 결과 줄) |

## 1. 검증 대상과 방법

- 커밋: `839267b8ad257f7cd16a49a01d01a24e96f62936`(브랜치 `claude/korean-word-conservation-messenger-dfmuqq`의 머리).
- 사본: `git worktree add --detach <스크래치>/p7-final/wt 839267b`로 만든 깨끗한 작업 사본에서 `npm ci` 뒤 실행했다.
  모든 실행 기록의 `git.dirty`가 `false`, `dirtyFileCount` 0이다(사본에 커밋하지 않은 변경 없음). 원래 저장소의 작업 트리는 이 디렉터리 말고는 바꾸지 않았다.
- 시각: 2026-12-01 05:29~05:43 UTC. 같은 기계에서 이 검증 말고 도는 node·브라우저 프로세스는 시작할 때 없었다(`ps`).

## 2. 실행 환경

| 항목 | 값 |
|---|---|
| OS | Ubuntu 24.04.5 LTS, 커널 `linux 6.18.44-fc-v1045 x64` |
| CPU·메모리 | Intel(R) Xeon(R) Processor @ 2.10GHz 4개(공유 컨테이너), 메모리 16,087MB |
| Node·npm | Node v22.23.5, npm 10.9.9 |
| Vitest | 5.1.2(`pool: forks`, `maxWorkers: 3`, `retry: 0`, `testTimeout`·`hookTimeout` 60초, 섞지 않음) |
| TypeScript·Vite | 5.9.3 · 6.4.6 |
| Playwright·브라우저 | 전역 Playwright 1.63.0(`/opt/node22/lib/node_modules/playwright`), Chromium 158.0.8127.36 headless |
| 장치 | 데스크톱 뷰포트와 Playwright 장치 에뮬레이션(Pixel 7, iPad Pro 11 등)뿐이다. **Chromium 에뮬레이션이며 WebKit·Safari·실기기가 아니다.** iPad 행도 Chromium이다 |

## 3. 명령별 결과

| # | 명령 | 결과 | 시간 | 실행 기록(사본 기준 경로) |
|---|---|---|---|---|
| 1 | `npm ci` | 66개 설치, 취약점 0 | 2.0초 | — |
| 2 | `npm run typecheck` | 오류 0 | 4.4초 | — |
| 3 | `npm test` | **22개 파일·588개 전부 통과**, 실패 0 | 20.6초 | `test-results/vitest/20261201T052946Z_839267b/` |
| 4 | `npx vitest run tests/acceptance` | 6개 파일·122개 전부 통과(m1 43 · m2 17 · m3 32 · m4 8 · m5 17 · m6 5) | 11.7초 | `test-results/vitest/20261201T053011Z_839267b/` |
| 5 | `npm run build` | 성공(44개 모듈, `index.html` 1.48kB · CSS 24.53kB · JS 204.06kB) | 1.1초 | — |
| 6 | 전체 Vitest 추가 5번(`npm run test:repeat`) | 5번 모두 588/588, 실패 0 | 아래 표 | 아래 표 |
| 7 | 서버 원시 WebSocket 확인(`npm start`, 운영값) | 2차 **24/24**(1차 22/24, 판정 오류, 5장) | 약 3초 | 스크래치 `p7-final/logs/ws-probe-run{1,2}*` |
| 8 | README '한 판 재현'(Playwright, Pixel 7 + 데스크톱) | **112/112**(이전 스크립트 그대로), 7단계 저장소 확인 2개를 더한 판 114/114 | 11.5초 · 11.2초 | 스크래치 `p7-final/play/run{1,2}/` |
| 9 | 60초 혼자 연습(데스크톱 + Pixel 7) | **12/12** | 122.5초 | 스크래치 `p7-final/play/run1/practice.*` |
| 10 | `SMOKE_PORT=8872 npm run smoke:client`(빌드 포함, 운영 제한값) | **통과 75 · 실패 0**, 제한 끊김 0 | 19.0초 | `test-results/smoke/20261201T053738Z_839267b/` |
| 11 | `npm run e2e`(빌드 포함, 전체) | **18개 중 PASS 18 · FAIL 0, 확인 704/704** | 227.7초 | `test-results/e2e/20261201T053803Z_839267b/` |
| 12 | `npm test`(마지막) | 22개 파일·588개 전부 통과 | 19.2초 | `test-results/vitest/20261201T054217Z_839267b/` |
| 13 | `npm audit` / `npm audit --omit=dev` | 둘 다 `found 0 vulnerabilities`(info·low·moderate·high·critical 0) | — | — |
| 14 | 보이지 않는 문자 점검(python3) | 사본의 git 추적 파일 108개 + `apps/client/dist` 3개, 해당 문자 0 | — | — |

- 4의 인수 테스트는 자동 테스트 범위만이다. M3(입력)·M6(골든)에는 실제 한국어 IME·실기기·사람 대상 항목이 남아 있으므로, 이 결과는 **M3·M6 전체 통과를 뜻하지 않는다**.
- 14의 대상 문자: U+200B~200F, U+2028~202E, U+2060~2064, U+FEFF, U+00AD. 이 디렉터리의 파일도 커밋 전에 같은 방법으로 점검했다(0).

### 3.1 전체 Vitest 반복(간헐 실패 확인)

`npm test` 2번(3·12번 줄)과 `npm run test:repeat` 5번, 합계 전체 7번. 부하는 `--load=3`(node 바쁜 루프 3개, nice 0). 모두 같은 깨끗한 사본이다.

| 꼬리표 | 기록 디렉터리 | 결과 | 시간 | 1분 부하 평균(시작→끝) | `compileDict < 500ms` 테스트 전체 소요 |
|---|---|---|---|---|---|
| (npm test) | `20261201T052946Z_839267b` | 588/588 | 20.6초 | 0.51→1.97 | 528ms |
| 최종무부하-01 | `20261201T053032Z_839267b` | 588/588 | 19.9초 | 1.69→2.61 | 673ms |
| 최종무부하-02 | `20261201T053052Z_839267b` | 588/588 | 19.9초 | 2.61→3.66 | 676ms |
| 최종무부하-03 | `20261201T053112Z_839267b` | 588/588 | 19.6초 | 3.66→3.57 | 767ms |
| 최종부하3-01 | `20261201T053136Z_839267b` | 588/588 | 29.8초 | 3.29→5.05 | 1366ms |
| 최종부하3-02 | `20261201T053206Z_839267b` | 588/588 | 28.0초 | 5.05→6 | 870ms |
| (npm test, 마지막) | `20261201T054217Z_839267b` | 588/588 | 19.2초 | 1.25→1.75 | 789ms |

- 7번 모두 실패 0, `failures.json`은 모두 `[]`, `flakyNames` 없음. 이번 실행에서 간헐 실패는 **재현되지 않았다**. 재현되지 않았다는 것은 간헐 실패가 없다는 증명이 아니다.
- 마지막 열은 `durations.jsonl`의 그 테스트 전체 시간이다. 이 커밋의 테스트는 `compileDict`를 세 번 재서 최솟값을 500ms와 비교하므로(test-records 5.4 제안 1) 전체 소요는 500ms를 넘을 수 있다.
- 바쁜 루프 프로세스는 반복이 끝난 뒤 남지 않았다(`ps`).

### 3.2 서버 원시 WebSocket 확인(좌석 복구 계약 v2)

`npm start`(`PORT=8871`, `WM_DB=<사본>/data/final.sqlite`, 운영 제한값, `HOST` 기본값)를 띄우고 `ws` 클라이언트로 직접 보냈다. 요청 키는 시험 프로세스 메모리에서만 만들고(32바이트, base64url 43자) 출력·파일에 쓰지 않았다.

| 확인 | 2차 결과 |
|---|---|
| `/healthz` 200, `{"ok":true,…}` | PASS |
| 보안 헤더(`/healthz`·`/`·SPA 폴백): CSP `connect-src 'self' ws://127.0.0.1:8871 wss://127.0.0.1:8871`, `frame-ancestors 'none'` 등, `nosniff`, `no-referrer`, `DENY` | PASS(3경로) |
| create(요청 키 K1) 전송 직후 응답을 읽기 전에 `terminate` → 새 연결에서 같은 K1 create | `joined`, `recovered: true`, 좌석 A, 같은 방 |
| `JoinResult.reconnectKey` = 보낸 요청 키(R1) | PASS(비교만) |
| 세 번째 재전송 | 같은 방, `recovered: true` |
| recover(K1) | 같은 방·좌석 A, `recovered: true` |
| 다른 키 K2로 join | 같은 방·좌석 B, `recovered` 아님 |
| 같은 K2 join 재전송 | 좌석 B, `recovered: true`(ROOM_FULL 아님) |
| 세 번째 키 K3 join / K1으로 join | `ROOM_FULL` / `REQUEST_KEY_REUSED` |
| SIGINT → `npm start` 다시 → recover(K1)·recover(K2) | 같은 방의 좌석 A·B, `recovered: true` |
| 재시작 뒤 같은 K1 create 재전송 / resume(재접속 키 = K1) / 없는 키 recover | 같은 방 A / 좌석 A / `REQUEST_NOT_FOUND` |
| 서버 종료 뒤 DB 파일(`final.sqlite` 147,456바이트, `-wal`·`-shm` 없음)과 서버 로그 2개에서 K1·K2·K3의 문자열·앞 20자·원 바이트 32·hex·표준 base64 | 0건 |
| SIGINT 종료 | 서버 로그 `[server] SIGINT 받음, 종료합니다`, 프로세스 그룹 소멸, 포트 닫힘(두 번 모두) |

### 3.3 README '한 판 재현'(Playwright)

README의 '한 판 재현' 절을 글자 그대로 따라 하는 스크립트(6단계 최종 검증 때 만든 `readme_play.mjs`·`practice_play.mjs`)를 그대로 재사용했다.
서버는 `npm start`(`PORT=8873`, 파일 DB, 운영 제한값). 기기 ①은 Pixel 7 에뮬레이션(터치), 기기 ②는 데스크톱 1280×800.

- 7단계 화면 문구 변경으로 깨진 곳은 **없었다**. 스크립트를 고치지 않은 1차 실행이 112/112로 통과했다.
- 추가로 7단계 확인 2개(두 기기의 브라우저 저장소에 응답을 받은 보류 기록 `wm:req:*`, 옛 `wm:rematchAsk:*`, `wm:probe`가 남지 않음)를 더한 판을 한 번 더 돌려 114/114였다
  (끝난 뒤 저장소 키: 기기 ① `wm:seat:<id>`, 기기 ② `wm:cards`·`wm:seat:<id>`).
- 확인한 것(1차): 1~3단계 문구·배역(서진·하람)·시작 카드 3종과 처음 선택 '자유 대화'·무료어 표·종료/삭제 시점, 4단계 기준 대화 여섯 단계의 단계별 주머니(README 괄호 A:B와 같음),
  [보내기 (N개 이동)] 문구와 버튼 바로 위 이동 내역, 칩 표시, '사랑' 1개일 때 두 번 쓰기 → 화면 `✕ 부족`·버튼 비활성과 서버 직접 send `INSUFFICIENT` 거절(메시지 수·잔액 그대로),
  4.5 대안(미안 0:2 유지, 새 방), 6단계 [지금 끝내기]: 남은 시간과 같은 줄, 확인 한 번 → 양쪽 집계 영수증 8줄(독립 계산과 같음, 총 이동 서진→하람 7개 · 하람→서진 6개), 원문 삭제·24시간 안내,
  [낱말 카드 저장]·[새 판 열기], 콘솔 오류 0.
- DB·로그 원문: 종료 전 양성 대조(보낸 문장 8/8을 `.sqlite`·`-wal`에서 찾음 = 검색 방법 유효) → 종료 뒤 `.sqlite`·`-wal`·`-shm`에서 0건, 활용형 조각 6개 0건, 두 방 종료 뒤 0건.
  서버를 SIGINT로 끈 뒤 다시 본 `play.sqlite`(172,032바이트, `-wal`·`-shm` 없음)와 서버 로그에서도 문장·조각 15개 0건.
- 60초 혼자 연습: 데스크톱·Pixel 7 각각 '사람 아님' 표시, 제안 문장 4번·미리 쓴 답장 4번, 첫 보내기부터 60.6초·60.5초 뒤 '연습이 끝났어요', 집계 '메시지 8개', 콘솔 오류 0.

### 3.4 smoke·E2E

- smoke: `node apps/client/smoke.mjs`(감싸개 경유), 빌드 → 운영 서버(`main.ts`, 운영 제한값, `:memory:`, 127.0.0.1:8872) → 두 화면 한 판. 통과 75 · 실패 0.
  7단계 좌석 복구 단계의 확인 7개와 두 탭 동시 입장(R7) 단계의 확인 2개 모두 통과. 요약은 `smoke-summary.txt`.
- E2E: 18개 시나리오 모두 PASS, 확인 704개 모두 통과, 러너 227.7초(감싸개 228.0초), 종료 코드 0, 산출물 56개 파일(24,356,010바이트)을 실행 기록 `out/`에 복사(`stale: false`, 가린 토큰 0).

| ID | 결과 | 확인 | 시간 | ID | 결과 | 확인 | 시간 |
|---|---|---|---|---|---|---|---|
| E1 | PASS | 126/126 | 7.9초 | E10 | PASS | 19/19 | 6.1초 |
| E2 | PASS | 29/29 | 5.3초 | E11 | PASS | 21/21 | 4.2초 |
| E3 | PASS | 16/16 | 2.7초 | E12 | PASS | 35/35 | 4.4초 |
| E4 | PASS | 27/27 | 6.3초 | E13 | PASS | 34/34 | 6.9초 |
| E5 | PASS | 21/21 | 3.9초 | E14 | PASS | 61/61 | 100.4초 |
| E6 | PASS | 28/28 | 4.3초 | E15 | PASS | 25/25 | 6.5초 |
| E7 | PASS | 22/22 | 5.2초 | E16 | PASS | 13/13 | 3.0초 |
| E8 | PASS | 102/102 | 14.5초 | E17 | PASS | 38/38 | 22.7초 |
| E9 | PASS | 75/75 | 15.4초 | E18 | PASS | 12/12 | 5.9초 |

- smoke·E2E가 끝난 뒤 남은 하니스·브라우저·서버 프로세스는 없었다(`ps`).

## 4. 하지 않은 것

- 실기기, Safari·WebKit, Firefox, 실제 한국어 IME, 화면 낭독기, 사람 대상 검증은 **하지 않았다**. iPad·Android 행은 모두 Chromium 장치 에뮬레이션이다.
  실기기 항목은 [devices.md](../../devices.md), 사람 대상 항목은 [playtest.md](../../playtest.md)에 미검증으로 남아 있다.
- 따라서 이 기록은 M3·M6 전체 통과를 선언하지 않는다.

## 5. 실패 기록

**시험(Vitest·smoke·E2E·README 재현) 실패: 없음.** 처음 실행부터 모두 통과했고, 다시 돌려서 통과로 바꾼 시험은 없다.

검증 도구(이 검증 담당이 쓴 스크립트)에서 생긴 실패는 다음과 같다. 처음 결과를 그대로 적는다.

1. 서버 원시 WebSocket 확인 1차(05:33 UTC): 확인 24개 중 **22 PASS · 2 FAIL**. 실패한 두 확인은 'SIGINT로 서버 종료(첫 번째)'·'(마지막)'이고,
   판정을 `npm` 프로세스의 종료 코드 0으로 잡았는데 실제 값은 `{"code":null,"sig":"SIGINT"}`였다. `npm`은 SIGINT를 받으면 자식(`tsx` → 서버)이 끝난 뒤 같은 신호로 스스로 끝나기 때문이다.
   같은 실행의 서버 로그에는 두 번 모두 `[server] SIGINT 받음, 종료합니다`가 있었고 남은 프로세스는 없었다. 판정을 '서버 로그의 SIGINT 줄 + 프로세스 그룹 소멸 + 포트 닫힘'으로 바꿔
   새 DB·새 키로 처음부터 다시 돌린 2차(05:34 UTC)가 24/24다. 1차의 나머지 22개 결과(좌석 복구·재시작 뒤 recover·DB 키 0건)는 2차와 같았다.
2. `e2e-results.json`을 만드는 추출 스크립트 첫 실행이 시나리오 결과 키를 `passed`로 잘못 읽어 '18개 실패'로 셌다(실제 키는 `result: "PASS"`). 추출 스크립트를 고쳐 다시 만들었다. E2E 실행 자체의 결과(18/18)와는 무관하다.

## 6. 원본 실행 기록

`test-results/`는 커밋하지 않는다. 이번 실행의 원본은 검증용 작업 사본(`git worktree`)에서 만들어졌고, 사본을 지우기 전에 통째로 스크래치 디렉터리로 옮겨 두었다.
스크래치 디렉터리는 세션 전용이라 나중에 지워질 수 있으므로, 오래 남길 값은 이 디렉터리의 파일에 옮겨 적었다.

| 종류 | 경로(스크래치 `…/scratchpad/p7-final/` 아래) |
|---|---|
| Vitest 8번(전체 7 + 인수 1) | `test-results/vitest/20261201T052946Z_839267b/` ~ `20261201T054217Z_839267b/`, `test-results/vitest/index.jsonl` |
| smoke | `test-results/smoke/20261201T053738Z_839267b/`(`meta.json`·`output.log`·`stderr.log`·`out/`) |
| E2E | `test-results/e2e/20261201T053803Z_839267b/`(`meta.json`·`output.log`·`stderr.log`·`out/` 56개 파일, 스크린샷 포함) |
| 서버 원시 WebSocket 확인 | `probe/ws_probe.mjs`(2차 판정), `probe/ws_probe_v1.mjs`(1차), `logs/ws-probe-run1.log`·`logs/ws-probe-run2.log`, 서버 로그 `logs/ws-probe-run{1,2}/server-{1,2}.log` |
| README 재현·연습 | `play/readme_play.mjs`(그대로)·`play/readme_play_v2.mjs`(저장소 확인 2개 추가)·`play/practice_play.mjs`, 결과 `play/run1/`·`play/run2/` |
| 명령 출력 | `logs/`(`npm-ci.log`·`typecheck.log`·`npmtest1.log`·`acceptance.log`·`build.log`·`repeat-*.log`·`smoke.log`·`e2e.log`·`npmtest-last.log`·`audit-*.txt`·`invis.json`) |

같은 결과를 다시 보려면 같은 커밋의 깨끗한 사본에서 위 3장의 명령을 차례로 돌린다. 새 실행은 새 디렉터리에 기록되며(test-records 1장), 이 디렉터리의 파일은 바뀌지 않는다.
