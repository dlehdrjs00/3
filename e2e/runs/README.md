# e2e/runs — 실행별 E2E 보고서 보존

`npm run e2e` 한 번의 결과를 실행마다 폴더 하나로 남긴다(8차부터). `e2e/out/`(git 무시, 다음 실행이 덮어씀)과 달리 이 폴더는 저장소에 들어간다.

## 폴더 이름

`<시작 시각 UTC YYYYMMDDTHHMMZ>-<엔진>-<짧은 설명>/` — 예: `20261202T0828Z-webkit-full-run1/`.
시각은 report.json 의 `startedAt` 을 분까지 자른 값이다.

## 넣는 것

| 파일 | 내용 |
|---|---|
| `report.json` | 하네스가 쓴 보고서 그대로(시나리오별 단계·점검·건너뜀·측정값, `summary`, `exitCode`) |
| `console.log` | 그 실행의 콘솔 출력(표준 출력 + 표준 오류) 그대로 |
| `fail-screens.txt` | 실패 단계 스크린숏이 있었을 때만 — **파일 이름 목록만** 적는다 |
| `note.txt` | 실행 조건이 보통과 다를 때만 짧은 설명(예: 일부러 망가뜨린 빌드를 `--dist` 로 돌린 음성 대조 — 제품 결과가 아님, 커밋 전 작업 트리를 돌린 실행의 대상 확인). 스크래치에서 나중에 옮긴 실행에는 늘 넣는다(아래 '나중에 옮긴 실행') |

스크린숏·다운로드·전용 빌드(dist)·build.log·server.log 는 넣지 않는다(결과 폴더에만 있다).

## 어디를 보나

- 실행 명령: `report.json` 의 `command`(그리고 `console.log` 맨 위 npm 머리말 두 줄 — `node e2e/run.mjs` 로 바로 돌린 실행에는 없다).
- 엔진·판·실행 파일·Playwright: `env.engine`·`env.browserVersion`·`env.browserExecutable`·`env.playwright`·`env.playwrightModule`·`env.browsersPath`·`env.os`·`env.node`.
- 대상 커밋: `target.head`·`target.branch`, 작업 트리 변경이 있었으면 `target.dirty: true` 와 `target.changedFiles`. git 밖 사본에서 돌리면 `target` 이 `{"error":"Command failed: git status --porcelain"}`(콘솔 '대상 ?')이다 — 그런 실행은 `note.txt` 에 사본이 무엇과 어떻게 다른지 적는다.
- 결과: `summary`(통과·`passedWithSkips`·`failed`·`skipped`·`counts`)와 `exitCode`.

## 규칙

- **덮어쓰지 않는다.** 다시 돌리면 새 폴더를 만든다. 이미 있는 폴더의 숫자를 고치지 않는다.
- 넣기 전에 개인 정보(이메일, 홈 경로 속 사용자 이름 등)를 grep 으로 찾고, 있으면 그 부분만 `[가림]` 으로 바꾼다(다른 글자는 건드리지 않는다).
- 실패의 분류(제품 결함 / 하네스 / 환경 / 재현 안 됨)는 보고서에 들어 있지 않다 — 검수 기록(docs/QA.md)에 실행 폴더 이름과 함께 적는다. `note.txt` 에 그 분류를 한 줄로 옮겨 적을 수 있지만 정본은 docs/QA.md 다.
- 이미 있는 폴더의 `note.txt` 는 줄을 덧붙이기만 한다(누가 덧붙였는지 적는다). `report.json`·`console.log` 는 고치지 않는다.
- Playwright WebKit 실행은 컴퓨터에서 도는 WebKit 이다. iPad Safari 실기기 결과로 옮겨 적지 않는다(docs/E2E.md §5).

## 나중에 옮긴 실행

결과 폴더가 저장소 밖 스크래치(`--out`)에만 있던 실행도 같은 이름 규칙으로 옮길 수 있다. 이때 `report.json` 과 그 실행의 콘솔 로그 파일을 바이트 그대로 복사하고(sha256 로 원본과 같음을 확인), `note.txt` 에 작업자 · 무엇을 본 실행인지 · 대상 트리(`target` 근거, 변이 사본이면 무엇이 다른지) · 명령 · 시각 · 종료 코드 · 숫자 · 분류 · 옮긴 시각과 sha256 을 적는다. 원본에 `report.json` 이 없으면 옮기지 않는다.

8차에는 client8 · save8 · review8 의 실행 13개를 2026-12-02 10:03Z 에 이렇게 옮겼다(폴더 이름에 작업자 이름이 들어 있다 — `…-client8-…`·`…-save8-…`·`…-review8-…`). 콘솔 로그는 작업자가 남긴 파일 그대로라 `--quiet` 출력이거나 작업자 셸 래퍼가 붙인 `start`·`exit`·`end` 줄이 있을 수 있다(각 `note.txt` 에 적음).

8차 flaky8 은 WebKit 간헐 실패 분류 실행 33개를 같은 방식으로 옮겼다(폴더 이름에 `flaky8` — 탐침 부하 재현 `…-flaky8-probe-*` 5, 전/후 부하 비교 `…-flaky8-cmp-*`·`…-flaky8-cmps5*` 16, 음성 대조 `…-flaky8-negctl-*` 9, 수정 뒤 확인 3). 탐침·수정 전 실행은 git 밖 사본에서 돌아 `target` 이 오류다 — 사본이 무엇과 어떻게 다른지 각 `note.txt` 에 적었다. 부하 실행은 일부러 만든 조건이라 보통 실행 결과가 아니다. S5 단독 비교의 나머지 통과 실행(전 54·후 41)과 그 배경 부하 S4 10회(모두 종료 0)는 옮기지 않았다(개수는 docs/QA.md §12.10.3).

8차 d7anchor 는 실행 14개를 2026-12-02 10:39Z 에 같은 방식으로 옮겼다(폴더 `20261202T1023Z`~`20261202T1037Z` 의 `…-d7anchor-…` — 수정 뒤 S4 두 엔진 2(`…-d7anchor-s4-fix`), 음성 대조 S4 4(`…-d7anchor-s4-negctl-dragmutant`·`…-negctl-nofix` 두 엔진 각 1 — 변이·수정 뺀 빌드라 제품 결과가 아님), 전체 S1~S7 3(Chromium 1·WebKit 2), WebKit S5 단독 재실행 3(`…-d7anchor-s5-rerun1~3`), 전체 Chrome 실행 파일 S3 2(`…-d7anchor-s3-fullchrome-*`, 그중 `…-negctl-noicon` 은 아이콘 링크를 뺀 음성 대조)). 대상·번들·숫자는 각 `note.txt`.

8차 verify8b 는 최종 재검증 전체 S1~S7 3개를 2026-12-02 12:10:48Z 에 옮겼다(`20261202T1201Z-chromium-final8b`·`20261202T1203Z-webkit-final8b`·`20261202T1207Z-webkit-final8b-2` — 폴더 이름에 작업자 이름 대신 `final8b`). 동시 실행 없음을 ps 로 확인한 실행이다(각 `note.txt`).

8차 favcap · d7ctl 은 확인 실행을 같은 방식으로 옮긴다 — 폴더 이름에 작업자 이름(`…-favcap-…`·`…-d7ctl-…`), 음성 대조(일부러 망가뜨린 빌드·래퍼)는 `…-negctl-…` 또는 무엇을 뺐는지(`…-noicon`·`…-forgedwrapper-…`)를 이름에 넣고 `note.txt` 에 "제품 결과가 아니다"와 변이를 어떻게 만들었는지(다시 만들지 않고 다른 작업자 스크래치의 변이를 복사해 썼으면 그 출처와 기준 빌드와의 md5·diff 확인)를 적는다. 두 작업자가 같은 시각 서로 다른 포트(favcap 9201-9209, d7ctl 9211-9219)로 돌려 실행이 겹칠 수 있다 — 겹침은 각 `note.txt` 의 '겹친 실행' 줄에 적었고, 그 실행이 읽은 하네스 파일 판(sha256)은 d7ctl `note.txt` 6개의 '하네스 판' 줄에만 있다. favcap `note.txt` 5개(`20261202T1314Z-chromium-favcap-s3-*` 4·`20261202T1315Z-webkit-favcap-s3-noicon`)에는 '하네스 판' 줄이 없다(이 문단이 note 보다 나중인 13:23:40Z 에 쓰였다 — review8c R8C-RUNS-README-HARNESS-LINE). review8c 가 본 파일 수정 시각(run.mjs 13:14:23Z · helpers.mjs 13:12:05Z · summary.mjs 13:12:21Z — favcap 보존 실행은 모두 13:14:32Z 이후 시작, s3-resume.mjs 는 HEAD 그대로)으로는 run.mjs `c953787d…` · helpers.mjs `c2afff7b…` · summary.mjs `92c72946…` 판을 읽은 것으로 보인다(추정 — 실행 때 잰 값이 아니다). d7ctl 은 [D7-NO-DRAG] 대조 시도 기록(`scenarios[].profiles[].rotation.noDrag.control.tries`)과 판정(`verdict.verdict` — `control`·`undecidable`·`fail`)을 `note.txt` '기록값' 줄에 옮겨 적는다(`undecidable` 은 핵심 흐름 건너뜀이라 통과로 세지 않는다).

8차 patch8c 는 확인 실행 11개를 2026-12-02 14:24Z 에 같은 방식으로 옮겼다(폴더 `20261202T1350Z`~`20261202T1422Z` 의 `…-patch8c-…`): review8c 변이 `dist-stale`(blur 뒤에도 남는 끌림) — 고치기 전 하네스의 WebKit 헛통과 재현 1(`…-s4-negctl-stale-prefix`, 종료 0)·고친 뒤 두 엔진 2(`…-s4-negctl-stale`, ✕), 예전 변이 `dist-drag` 두 엔진 2·`dist-dragdoc` Chromium 1·`dist-doconly` Chromium 1(종료 4 — 판정 불가), 전체 Chrome S3·S4 2(`…-s3s4-fullchrome-base`·`…-fullchrome-negctl-noicon` — `[FAV-1]` 0건 증거 범위), 지금 트리 S3·S4 두 엔진 2(`…-patch8c-s3s4`). 음성 대조(`…-negctl-…`)는 제품 결과가 아니다. 모두 차례로 돌린 실행이고(겹침 없음), 각 `note.txt` 에 '하네스 판'(sha256)·'겹친 실행' 줄과 `[D7-NO-DRAG]` 기록값(같은 페이지 대조·새 컨텍스트 대조·부드러운 스크롤 이력 — `scenarios[].profiles[].rotation.noDrag.control`·`.fresh`·`.verdict`)을 적었다.

8차 마지막 보강의 최종 재검증 verify8c 실행 4개(`20261202T1429Z-chromium-final8c`·`20261202T1432Z-webkit-final8c`·`20261202T1435Z-webkit-final8c-2`·`20261202T1439Z-chromium-final8c-fullchrome`)는 그 트리를 커밋하기 전(target.dirty true)에 돌렸고, 2026-12-02 14:43Z 에 옮겼다. 그 트리를 커밋한 `1e8fdad` 를 팀장이 다시 차례로 돌린 실행 3개(`20261202T1518Z-chromium-lead8c`·`20261202T1519Z-webkit-lead8c`·`20261202T1523Z-chromium-lead8c-fullchrome`, target.dirty false)는 15:27Z 무렵 옮겼다. 두 묶음 모두 note.txt 에 명령·시각·숫자·sha256 이 있다.
