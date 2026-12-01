# 시험 실행 기록과 실패 보고

7단계에서 만든 규칙이다. 목표는 하나다: **실패한 실행의 기록이 다음 실행에 덮이지 않게 한다.**
6단계에서 전체 Vitest 8번 중 1번이 1개 실패했는데 어느 테스트인지 남기지 못했고, 그 뒤 19번은 재현되지 않았다(ACCEPTANCE 머리 표).
이 문서는 무엇이 어디에 남는지, 실패를 어떻게 보고하는지, 간헐 실패를 어떻게 찾는지를 적는다.

## 1. 무엇이 어디에 남나

| 명령 | 남는 곳(실행마다 새 디렉터리) | 내용 |
|---|---|---|
| `npm test`, `npx vitest run [필터]` | `test-results/vitest/<UTC 시각>_<짧은 커밋>[-dirty]/` | `summary.json`, `failures.json`, `durations.jsonl` |
| `npm run e2e [-- 인자]` | `test-results/e2e/<UTC 시각>_<짧은 커밋>[-dirty]/` | `meta.json`, `output.log`, `stderr.log`, `out/`(끝난 뒤 `e2e/out` 통째 사본) |
| `npm run smoke:client [-- 인자]` | `test-results/smoke/<UTC 시각>_<짧은 커밋>[-dirty]/` | `meta.json`, `output.log`, `stderr.log`, `out/`(`apps/client/.smoke-out` 사본) |
| `npm run test:repeat -- --runs=N …` | 위 Vitest 기록 N개 | 끝에 실패 이름별 횟수를 화면에 보인다 |

- 디렉터리 이름: `20261201T093012Z_e9bf976-dirty`처럼 시작 시각(UTC, 초 단위)·`git rev-parse --short=7 HEAD`·작업 트리에 커밋하지 않은 변경이 있으면 `-dirty`.
  같은 이름이 이미 있으면 `-2`, `-3` …을 붙여 **새로** 만든다(`mkdir`이 원자적이라 동시에 돈 두 실행도 서로 덮지 않는다).
- 종류마다 `index.jsonl`(`test-results/vitest/index.jsonl` 등)에 실행 한 줄씩 **덧붙인다**: 디렉터리·시작 시각·커밋·dirty·꼬리표·결과·실패 이름.
  반복 실행을 한눈에 볼 때 쓴다. 지우거나 고쳐 쓰지 않는다.
- 기록은 시작할 때 `status: "running"`으로 먼저 쓰고 끝날 때 채운다. 실행이 중간에 죽어도 그 디렉터리는 남는다.
- `test-results/`는 `.gitignore`에 있다(커밋하지 않음). E2E 한 번에 약 24MB(스크린샷)라 쌓이면 보고를 마친 뒤 사람이 오래된 디렉터리를 지운다.
  **보고에 쓴 실행 디렉터리는 지우지 않는다.**
- 기록 위치는 `WM_TEST_RESULTS_DIR`(절대 경로 또는 저장소 기준)로 바꿀 수 있다. 반복·부하 실행을 구분하려면 `WM_RUN_LABEL='부하4-03'`처럼 꼬리표를 준다.

### 1.1 Vitest `summary.json`

| 항목 | 뜻 |
|---|---|
| `command`, `npmScript`, `argv`, `cwd` | 실행한 명령(`vitest run …`), npm으로 불렀으면 스크립트 이름 |
| `git.commit`·`short`·`branch`·`dirty`·`dirtyFiles`(경로만, 앞 50개)·`dirtyFileCount` | 검증한 커밋과 작업 트리 상태 |
| `env.node`·`os`·`cpuCount`·`availableParallelism`·`cpuModel`·`totalMemMB`·`loadavgAtStart`·`ci`·`label`, `loadavgAtEnd` | 실행 환경과 시작·끝의 부하(1·5·15분 평균) |
| `vitestVersion`, `config.retry`·`testTimeout`·`hookTimeout`·`pool`·`maxWorkers`·`fileParallelism`·`isolate`·`include`·`sequence` | 결과에 영향을 주는 설정 |
| `seed` | `sequence.shuffle`을 켜지 않으면 `'섞지 않음(…)'`. 켜면 그 실행의 seed 숫자(재현: `--sequence.seed=<숫자>`) |
| `startedAt`·`endedAt`·`durationMs`, `status`·`reason`·`result` | 시각과 결과(`passed`·`failed`·`interrupted`) |
| `files`, `tests`(`total`·`passed`·`failed`·`skipped`·`pending`) | 파일·테스트 수 |
| `failedNames`, `flakyNames` | 실패한 테스트 `파일 > 전체 이름`. 재시도 끝에 통과한 테스트 |
| `slowest` | 가장 오래 걸린 테스트 10개(시간 의존 실패를 의심할 때 여유를 본다) |
| `modules` | 파일별 상태·테스트 수·소요 시간·수집 시간·`workerId`·`concurrencyId`(어떤 파일이 동시에 돌았는지) |
| `note` | 실패로 끝났는데 실패 이름이 없을 때의 설명(테스트 파일 없음 등) |

### 1.2 Vitest `failures.json`

실패마다 한 항목, 실패가 없으면 `[]`.

| 항목 | 뜻 |
|---|---|
| `kind` | `test`(테스트), `module`(파일 수집 오류: 문법·import), `suite`(beforeAll 등 훅 오류), `unhandled`(처리되지 않은 오류) |
| `finalState` | `failed`. 재시도 끝에 통과한 테스트는 `passed`로 **함께 남긴다**(재시도가 처음 실패를 가리지 않게) |
| `file`, `fullName`(`describe > it`), `name`, `location`(줄·열) | 어느 테스트인지 |
| `errors[]` | `name`·`message`·`stack`·`diff`·`cause` |
| `durationMs`, `startedAt`, `timeout` | 소요 시간과 그 테스트의 시간 제한 |
| `retryCount`, `repeatCount`, `attempts`, `flaky` | 재시도 횟수(설정 `retry: 0`이라 보통 0) |
| `logs` | 그 테스트가 찍은 콘솔 출력(마지막 40개, 하나에 4000자까지) |

### 1.3 Vitest `durations.jsonl`

모든 테스트를 `[파일, 전체 이름, 소요 ms, 상태]` 한 줄씩 담는다. 시간 제한이 있는 테스트(예: `compileDict < 500ms`)가 평소 얼마나 걸리는지
실행끼리 비교해 여유를 본다.

### 1.4 E2E·smoke `meta.json`

| 항목 | 뜻 |
|---|---|
| `command`, `args`, `npmScript` | `node e2e/run.mjs --no-build --only=E1,E4`처럼 실제로 넘긴 명령과 인자 |
| `git`, `env`(+ `playwrightPath`, `smokePort`), `loadavgAtEnd` | Vitest와 같음 |
| `startedAt`·`endedAt`·`durationMs`, `exitCode`, `childSignal`, `wrapperSignal`, `result` | 종료 코드는 자식의 것을 그대로 돌려준다(신호로 끝나면 128+번호) |
| `out` | `copied`·`files`·`bytes`·`newestAt`·`stale`. `stale: true`면 자식이 산출물을 지우기 전에 끝나 **지난 실행의 산출물**이 복사된 것이다 |
| `e2e` | `results.json`에서 뽑은 시나리오별 결과와 실패 시나리오(`id`·`title`·`error`·실패한 확인 항목) |
| `smoke` | 출력의 `✗ …` 줄(실패한 확인 항목) |
| `failedNames` | 위에서 뽑은 실패 이름. 결과 파일 없이 끝났으면 그 사정을 적는다 |

`output.log`는 화면에 나온 표준 출력·오류를 도착 순서대로 담고, 줄마다 `[+  12.345s]` 경과 시간을 붙인다(표준 오류 줄은 `!`).
`stderr.log`는 표준 오류만 담는다. 화면에는 자식의 출력이 그대로 나온다.

## 2. 규칙

1. **재시도로 실패를 가리지 않는다.** `vitest.config.ts`에 `retry: 0`을 명시했다. 다시 돌려 통과해도 처음 실패한 실행 디렉터리는 그대로 남고,
   보고에는 처음 실패와 그 뒤 재실행 결과를 **함께** 적는다("재현 안 됨"은 처음 실패를 지우는 근거가 아니다).
2. 다시 돌리기 전에 기록을 지우지 않는다. `e2e/out`은 다음 실행이 지우지만 `test-results/e2e/…/out/` 사본은 남는다.
3. 보고에는 **검증한 커밋**(`git.commit`, `-dirty`면 `dirtyFiles`)을 적는다. dirty 실행은 그 커밋 그대로가 아니다.
4. `npx vitest run --reporter=json`처럼 CLI에서 `--reporter`를 주면 설정의 리포터 목록을 **대신**한다. 기록을 남기려면 함께 준다:
   `npx vitest run --reporter=default --reporter=./scripts/vitest-archive-reporter.mjs --reporter=json`.
5. 감시 모드(`npm run test:watch`)는 기록하지 않는다(재실행마다 쌓이므로). 남기려면 `WM_ARCHIVE_WATCH=1`.
6. `node e2e/run.mjs`·`node apps/client/smoke.mjs`를 직접 부르면 감싸개를 거치지 않아 기록이 남지 않는다. `npm run e2e`·`npm run smoke:client`를 쓴다.
   감싸개(`scripts/archive-run.mjs`)는 인자를 그대로 넘기고(`npm run e2e -- --no-build --only=E1,E4`), Ctrl-C는 자식이 정리하고 끝날 때까지 기다린 뒤 기록한다.
7. 기록에는 요청 키·재접속 키 원문을 남기지 않는다. 실패 메시지·스택·콘솔 출력·로그와 산출물 사본의 텍스트 파일(`.json`·`.txt`·`.log`·`.md`·`.html`)에서
   43자 base64url 토큰(키 형식)은 `[키43 가림 #<8자>]`로, 단언 메시지가 잘라 낸 앞부분(20자 이상 + `…`)은 `[키 앞부분 가림]`으로 바꾼다.
   꼬리표는 도메인을 나눈 sha256 앞 8자라 '같은 키인지'만 비교할 수 있다. 스크린샷은 손대지 않는다. 채팅 원문은 시험이 만든 문장만 들어간다.

## 3. 실패 보고 방법

실패가 나면(다시 돌려 통과했어도) 아래를 그대로 적는다. 값은 모두 기록 파일에서 옮긴다.

```text
테스트 이름 : packages/word-mass/src/analyzer/analyzer.test.ts > 결정론·성능 > compileDict < 500ms, 기준 문장 분석 평균 < 3ms (줄 696)
오류        : AssertionError: expected 518.76 to be less than 500
명령        : npx vitest run
커밋        : e9bf976 -dirty(변경 27개)
환경        : Node v22.23.5, linux 6.18.44 x64, CPU 4, Vitest 5.1.2, maxWorkers 3, 부하 0.76→2.43
시드        : 섞지 않음(sequence.shuffle 꺼짐)
로그        : test-results/vitest/20261201T022106Z_e9bf976-dirty/{summary.json,failures.json}
재실행      : 같은 파일 단독 3번 통과, 전체 1번 통과(처음 실패는 위 디렉터리에 그대로)
동시에 돈 것: 같은 기계에서 다른 전체 Vitest 1개(02:21:19~02:21:44)
```

기록에서 뽑기(예):

```bash
tail -n 5 test-results/vitest/index.jsonl                                   # 최근 실행 결과와 실패 이름
node -e "const f=require('./test-results/vitest/<디렉터리>/failures.json');for(const x of f)console.log(x.file,'>',x.fullName,'\n ',x.errors[0]?.message)"
node -e "const s=require('./test-results/vitest/<디렉터리>/summary.json');console.log(s.command,s.git.short,s.git.dirty,s.env,s.seed)"
```

E2E·smoke는 `meta.json`의 `failedNames`·`e2e.failed`와 `output.log`, `out/` 스크린샷(`FAIL-…png`)을 적는다.

## 4. 간헐 실패 찾기

```bash
npm run test:repeat -- --runs=20                                  # 전체 Vitest 20번, 실패해도 끝까지
npm run test:repeat -- --runs=10 --load=4 --nice=10 --label=부하4  # 바쁜 루프 4개로 CPU 부하를 주며 10번
node scripts/repeat-vitest.mjs --runs=5 -- packages/word-mass/src/analyzer/analyzer.test.ts   # -- 뒤는 vitest 인자
# 다른 작업 사본(git worktree)에서, 그 사본에 리포터가 없을 때
WM_TEST_RESULTS_DIR=/tmp/기록 node scripts/repeat-vitest.mjs --cwd=<사본> --with-reporter --runs=10
```

- `--nice=N`은 vitest와 바쁜 루프를 같은 nice로 돌려, 같은 기계에서 일하는 다른 사람의 프로세스는 덜 방해하면서 이쪽 vitest는 부하를 그대로 받게 한다.
- 끝에 이번 반복의 실패 이름별 횟수가 나온다. 기록은 실행마다 따로 남는다.

## 5. 7단계 조사 기록: 이름을 남기지 못한 간헐 실패

조사 2026-12-01 02:21~02:49(UTC), 이 컨테이너(Node v22.23.5, linux 6.18.44 x64, CPU 4개 공유, 메모리 16GB), Vitest 5.1.2(`pool: forks`, `maxWorkers: 3`, `retry: 0`, 섞지 않음).
다른 팀원이 원래 저장소를 고치는 중이라 **e9bf976 사본**(`git worktree`, `npm ci`)에서 돌렸다. 리포터는 사본 밖에서 `--reporter`로 붙여
사본은 e9bf976 그대로다(기록의 `dirty: false`). 원시 기록은 조사 작업 디렉터리에 두었고 커밋하지 않는다. 이 장은 그 요약이다.

### 5.1 잡힌 실패: 하나뿐이다

```text
테스트 이름 : packages/word-mass/src/analyzer/analyzer.test.ts > 결정론·성능 > compileDict < 500ms, 기준 문장 분석 평균 < 3ms
단언        : 700줄 expect(compileMs).toBeLessThan(500)  — compileDict(DICT_V1) 한 번의 벽시계 시간
오류        : AssertionError: expected <502~1954> to be less than 500
시드        : 섞지 않음(sequence.shuffle 꺼짐)
```

| 시각(UTC, 그 테스트 시작) | 어디서 | 같은 기계에서 함께 돈 것 | compileMs |
|---|---|---|---|
| 02:21:26 | 원래 저장소(다른 팀원 실행, e9bf976-dirty, 22개 파일·578개) | 이 조사의 점검 실행(전체 Vitest 1개, 02:21:19~02:21:44) | 518.8 |
| 02:28:36 | 사본 `부하3-03` | 바쁜 루프 3개(nice 10) + **조사자 실수로 생긴 회전 프로세스 1개**(nice 0, 02:28:37~02:30:57, 아래 5.4) | 527.6 |
| 02:30:04 | 다른 팀원(서버 검증) 사본(22개 파일·578개) | 이 조사의 `부하3` 실행과 위 회전 프로세스 | 598.8 |
| 02:30:04 | 사본 `부하3-05` | 위와 같음 | 1953.8 |
| 02:32:14 | 사본 `부하4-01` | 바쁜 루프 4개(nice 10) | 523.9 |
| 02:40:08 | 사본 `동시B-03` | 다른 전체 Vitest 1개(바쁜 루프 없음) | 502.1 |

같은 테스트의 평균 분석 시간 단언(707줄 `avg < 3`)과 다른 테스트는 한 번도 실패하지 않았다.

### 5.2 실행 횟수와 조건(e9bf976 사본, 전체 Vitest 17개 파일·506개)

| 조건 | 실행 | 실패 | 한 번 시간 | 이 테스트 전체 소요(`durations.jsonl`이 있는 실행) |
|---|---|---|---|---|
| 인공 부하 없음(nice 0, 같은 기계의 다른 팀원 작업으로 1분 부하 평균 2.6~5.6) | 18 | 0 | 16.4~25.2초 | — |
| 바쁜 루프 3개(vitest도 nice 10) | 8 | 2(둘 다 회전 프로세스와 겹침) | 25.5~55.4초 | — |
| 바쁜 루프 4개(nice 10) | 8 | 1 | 29.8~31.9초 | 303~495ms(7번) |
| 바쁜 루프 3개 다시(사고 없음) | 6 | 0 | 26.7~30.1초 | 264~517ms |
| 전체 Vitest 두 개 동시(nice 10, 5쌍) | 10 | 1 | 25.8~28.8초 | 290~516ms |
| 벤치와 함께 1번 | 1 | 0 | 19.6초 | 242ms |
| **합계** | **51** | **4** | | |

- 비교: 6단계에 남은 JSON 보고 14번(부하 조건 기록 없음)에서 이 테스트 전체 소요는 125~305ms였다. 상한 500ms와의 여유가 2배가 안 된다.
- `durations.jsonl`은 조사 도중(02:31) 리포터에 더했으므로 `부하4-02`부터 있다. 그 앞 실행은 소요 시간이 없다(실패는 모두 이름·값이 남았다).
- 단독 벤치(새 프로세스에서 `compileDict(DICT_V1)` 3번 데운 뒤 30번, nice 10): 벽시계 중앙/최대 — 유휴 99/141ms, 바쁜 루프 4개 186/281ms,
  전체 Vitest와 동시 119/254ms. 프로세스 CPU 시간(`process.cpuUsage`) 중앙은 166·172·152ms로 부하와 거의 무관했다.
  단독으로는 500ms를 넘지 않았다. 시험 안에서 더 늘어나는 것은 같은 파일의 앞선 104개 테스트로 커진 힙의 GC와 다른 워커 3개가 겹치기 때문으로 보인다(추정, 따로 재지 않음).
- smoke(`npm run smoke:client -- --no-build`, `SMOKE_PORT=8817`, 사본)는 부하 없음 2번·바쁜 루프 4개 아래 2번 모두 통과 66 · 실패 0.

### 5.3 판단

- **원인(근거 있는 추정)**: 제품 결함이 아니라 시험의 **벽시계 상한**이다. 같은 4코어를 다른 Vitest 실행이나 바쁜 프로세스와 나눠 쓰면
  `compileDict` 벽시계 시간이 늘어 500ms를 넘는다. 잡힌 6건은 모두 같은 기계에서 CPU를 쓰는 다른 일이 함께 돌 때였다.
- 6단계의 '이름 없는 1건'과 같은 테스트인지는 **확정할 수 없다**(그때 기록이 없다). 다만 이번 51번과 다른 팀원 실행 2번에서 실패한 테스트는 이것 하나뿐이고,
  그때도 여러 사람이 같은 기계에서 시험을 돌렸으므로 가장 유력한 후보다.
- 다른 시간 의존 단언은 51번 모두 통과했다: `security.test.ts`의 이벤트 루프 최대 지연 < 100ms(1778줄), 거절 연결 2초 안 끊김(1158줄),
  chunked 홍수 1초 안 끊김(1469줄), 느린 헤더 1.5초(1571줄), end·tick < 1초(1936·1941줄), 기동 < 2초(2045줄), 창당 프레임 > 800(878줄),
  `roomCore.test.ts`의 < 1초 3개(676·681·729줄, 줄 번호는 모두 e9bf976 기준). 이번 조건에서 실패하지 않았다는 뜻이지 여유가 충분하다는 증명은 아니다.

### 5.4 고칠 제안과 주의(소유자에게 넘김)

- 대상: `packages/word-mass/src/analyzer/analyzer.test.ts` 696~708줄(분석기 시험 소유자. 이 문서 담당은 테스트 파일을 고치지 않는다).
  1. 권장: `compileDict`를 3번 재서 **최솟값**을 500ms와 비교한다(분석 평균도 3번 중 최솟값). 잠깐의 선점·GC는 최솟값을 거의 바꾸지 않고,
     정말 느려진 회귀(모든 회차가 느림)는 그대로 잡는다.
  2. 또는 `process.cpuUsage()`로 CPU 시간을 잰다. 단 GC 보조 스레드를 포함해 유휴에서도 벽시계보다 크므로(벤치 중앙 166 대 99ms) 상한을 다시 정해야 한다.
  3. 또는 성능 상한을 기본 시험에서 빼고 환경 변수(예: `WM_PERF=1`)일 때만 돌린다.
- 운영 주의: 같은 기계에서 전체 Vitest를 둘 이상 동시에 돌리지 않는다. 동시에 돌렸으면 실패 보고의 '동시에 돈 것'에 적는다(3장).
- 조사 중 사고: 리포터 오류 처리를 시험하려고 기록 위치를 `/proc` 아래로 준 자기 점검 실행이 Node의 `mkdirSync(…, { recursive: true })`에서
  끝나지 않고 CPU 한 개를 02:28:37~02:30:57 동안 썼다(nice 0). 그동안의 `부하3-03`·`부하3-05`와 다른 팀원 실행(02:30:04)의 실패는 이 부하가 겹친 것이다.
  그래서 `부하3`을 사고 없이 6번 다시 돌렸다(실패 0). 또 벤치 뒤 바쁜 루프 하나가 02:41~02:46(nice 10) 남아 있다가 정리됐다.
  이 조사의 부하 실행(02:27~02:49)은 같은 기계에서 일하던 다른 팀원 시험에도 부하를 주었다.
