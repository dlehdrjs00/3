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
| `note.txt` | 실행 조건이 보통과 다를 때만 짧은 설명(예: 일부러 망가뜨린 빌드를 `--dist` 로 돌린 음성 대조 — 제품 결과가 아님, 커밋 전 작업 트리를 돌린 실행의 대상 확인) |

스크린숏·다운로드·전용 빌드(dist)·build.log·server.log 는 넣지 않는다(결과 폴더에만 있다).

## 어디를 보나

- 실행 명령: `report.json` 의 `command`(그리고 `console.log` 맨 위 npm 머리말 두 줄).
- 엔진·판·실행 파일·Playwright: `env.engine`·`env.browserVersion`·`env.browserExecutable`·`env.playwright`·`env.playwrightModule`·`env.browsersPath`·`env.os`·`env.node`.
- 대상 커밋: `target.head`·`target.branch`, 작업 트리 변경이 있었으면 `target.dirty: true` 와 `target.changedFiles`.
- 결과: `summary`(통과·`passedWithSkips`·`failed`·`skipped`·`counts`)와 `exitCode`.

## 규칙

- **덮어쓰지 않는다.** 다시 돌리면 새 폴더를 만든다. 이미 있는 폴더의 숫자를 고치지 않는다.
- 넣기 전에 개인 정보(이메일, 홈 경로 속 사용자 이름 등)를 grep 으로 찾고, 있으면 그 부분만 `[가림]` 으로 바꾼다(다른 글자는 건드리지 않는다).
- 실패의 분류(제품 결함 / 하네스 / 환경 / 재현 안 됨)는 보고서에 들어 있지 않다 — 검수 기록(docs/QA.md)에 실행 폴더 이름과 함께 적는다.
- Playwright WebKit 실행은 컴퓨터에서 도는 WebKit 이다. iPad Safari 실기기 결과로 옮겨 적지 않는다(docs/E2E.md §5).
