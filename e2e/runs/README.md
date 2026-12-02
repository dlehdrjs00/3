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
