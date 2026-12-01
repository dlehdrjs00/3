# 말의 질량 보존 메신저

두 사람이 20분 동안 한국어로 쓰는 대화 놀이입니다.

> 내게서 상대에게 ‘기다리다’가 건너가면, 상대가 그 말을 쓰기 전에는 내가 다시 쓸 수 없다.

닫힌 입장 사전의 모든 **이동 낱말**은 두 사람이 1개씩 갖고 시작합니다(낱말별 총량 2). 메시지에 이동 낱말을 쓰면
쓴 횟수만큼 내 주머니에서 상대 주머니로 건너갑니다. 조사·어미·대명사·응답 같은 **무료어**에는 잔액이 없습니다.
단어 장부는 이동만 기록하며, 감정이나 관계의 질을 판정하지 않습니다. 가입·현금·승패·사랑 점수는 없습니다.

## 요구 사항

- Node.js **22.13 이상**(내장 `node:sqlite` 사용, 네이티브 모듈 없음)
- npm 10 이상
- 의존성은 `package.json`에 정확한 버전으로 고정합니다. 운영 의존성은 `ws` 8.23.1 하나이고, 개발 의존성은 Vite 6.4.6·Vitest 5.1.2·TypeScript 5.9.3·tsx 4.23.15·concurrently 9.2.5와 타입 정의 @types/node 22.20.7·@types/ws 8.18.1입니다.
  `npm audit` 경고 0건(2026-12-01, 커밋 839267b에서 전체·`--omit=dev` 모두 확인)
- (smoke·E2E만) 전역 Playwright와 그 Chromium — [테스트](#테스트) 참고

## 설치

```bash
npm install
```

## 실행

### 한 번에(빌드 + 서버)

```bash
npm run build      # 클라이언트를 apps/client/dist로 빌드
npm start          # http://localhost:8787 (WebSocket /ws, DB data/word-mass.sqlite)
```

같은 와이파이의 휴대폰·태블릿에서는 `http://<이 컴퓨터 IP>:8787`로 접속합니다(서버는 기본 0.0.0.0에서 듣습니다).
배치 전제와 빈도 제한은 [아래](#배치-전제와-제한)를 먼저 확인하세요.

### 개발 모드

```bash
npm run dev        # 서버 8787(tsx watch) + Vite 5173(/ws 프록시)
```

브라우저에서 `http://localhost:5173`을 엽니다. 개발 모드(Vite)의 응답에는 보안 헤더(CSP 등)가 붙지 않습니다.

### 환경 변수

| 변수 | 기본값 | 뜻 |
|---|---|---|
| `PORT` | `8787` | HTTP·WebSocket 포트 |
| `HOST` | `0.0.0.0` | 듣는 주소 |
| `WM_DB` | `data/word-mass.sqlite` | SQLite 파일 경로(`:memory:` 가능) |
| `WM_ALLOW_DICT_OVERRIDE` | 꺼짐 | `1`(또는 `true`·`yes`)이면 방 생성 때 사전 버전을 지정할 수 있음(테스트용) |

빈도 제한값을 바꾸는 환경 변수는 없습니다([배치 전제와 제한](#배치-전제와-제한)).

## 한 판 재현

1. 기기 ①에서 **[방 만들기]** → 초대 코드 6자가 보입니다(좌석 A, 배역 **서진**). [링크 복사]로 초대 링크를 보낼 수도 있습니다.
2. 기기 ②에서 초대 코드를 입력하고 **[초대 코드로 들어가기]**(좌석 B, 배역 **하람**).
3. 로비에서 시작 카드(막차를 기다리며 / 사과해야 하는 밤 / 자유 대화, 처음에는 '자유 대화')를 고르고, 무료어 표와 종료·삭제 시점을 확인한 뒤 두 사람 모두 **[시작]**을 누릅니다. 서버 기준 20분이 시작됩니다.
4. 기준 대화(괄호는 거래 뒤 A:B):
   1. 서진 “저녁 먹었어?” (저녁 0:2, 먹다 0:2)
   2. 하람 “응, 방금 먹었어” (먹다 1:1)
   3. 서진 “조금만 더 기다려” (조금 0:2, 기다리다 0:2 — ‘더’는 무료)
   4. 하람 “내가 얼마나 더 기다려야 해?” (기다리다 1:1 — 이제 서진은 “더 기다려”를 쓸 수 있음)
   5. 서진 “미안해” → 하람 “아직도 뭐가 미안한지 몰라?” (미안 1:1). 하람이 대신 “다 알아. 이리 와”라고 하면 미안 0:2 유지
   6. 하람 “사랑해” (사랑 2:0) → 서진 “사랑해, 진짜 사랑해” (사랑 0:2). 서진이 1개일 때 두 번 쓰면 문장 전체가 거절됩니다.
5. 작성 중에는 원문 밑에 `○ 무료` `● 1개 사용` `✕ 부족` `? 뜻 선택` `! 수정 필요`가 보이고, [보내기 (2개 이동)] 버튼 바로 위에 정확한 이동 내역("보내면 하람에게: 저녁 1개 · 먹다 1개 …")이 보입니다.
6. 대화 화면 위쪽(남은 시간 옆)의 **[지금 끝내기]**(확인 한 번) 또는 20분 만료 → 표제어별 양방향 이동 수·반대 방향으로 건너간 수·한 방향만 이동한 말이 담긴 집계 영수증. 원문은 그 즉시 삭제되고, 영수증은 24시간 뒤 삭제됩니다. 종료 화면에서 [낱말 카드 저장]과 [새 판 열기]를 쓸 수 있습니다.

혼자 규칙을 익히려면 홈에서 **[60초 혼자 연습]**을 누르세요(미리 쓴 답장이며, 사람이 아니라고 표시됩니다).

## 연결이 끊겼을 때 좌석 복구

**[방 만들기]**·초대 코드 입장·**[새 판 열기]**의 응답을 잃어도(서버는 처리했는데 화면이 답을 받지 못함) 처음 배정된 자기 좌석으로 돌아옵니다
(7단계 좌석 복구 계약 v2, [설계 10장](docs/ARCHITECTURE.md#10-7단계-결정-생성입장-응답-유실과-좌석-복구-팀장)).

- 화면은 요청을 보내기 **전에** 무작위 요청 키를 만들어 이 기기에 적어 둡니다. 그 키가 그 요청으로 얻은 좌석의 재접속 키가 되고, 서버는 키의 해시만 둡니다.
  같은 키로 다시 오면 서버는 다시 실행하지 않고 처음 배정한 방·좌석을 돌려주므로 방이나 좌석이 둘 생기지 않습니다. 초대 코드만으로는 남의 좌석을 되찾을 수 없습니다.
- 응답을 기다리는 화면에서 연결이 끊기면 상태 줄에 "연결이 끊겼어요. 다시 연결되면 같은 요청으로 이어서 보내요(방이나 좌석이 둘 생기지 않아요)."가 보이고, 다시 연결되면 같은 요청을 다시 보냅니다.
  끊긴 뒤 15초 안에 다시 보내지 못하면 "연결이 끊겨 결과를 아직 확인하지 못했어요."(새 판은 "연결이 끊겨 새 판이 열렸는지 아직 확인하지 못했어요. 다시 연결되면 확인해요.")로 멈춥니다. 다시 누르면 같은 요청으로 확인합니다.
- 응답 전에 새로 고치거나 탭을 닫거나 다른 화면으로 떠났으면, 다음에 홈·종료 화면·입장 화면을 열 때 서버에 **확인만** 합니다(다시 실행하지 않음).
  이미 앉은 방이 있으면 홈에 "응답을 받지 못했던 요청으로 이미 앉아 있던 방(코드 …)을 찾았어요. 아래 '이 기기에서 들어갔던 방'에서 돌아갈 수 있어요."와 [코드 … · 돌아가기]가 보입니다(자동으로 옮기지 않음).
  실행되지 않은 요청은 서버에 포기 표시를 남겨, 원래 요청이 나중에 늦게 도착해도 실행되지 않게 합니다.
- 종료 화면에서 이 기기가 보낸 새 판 요청의 결과를 아직 모르면 새 판 상자가 "새 판을 확인하고 있어요. 이 기기에서 보낸 새 판 요청의 결과를 서버에서 확인하면 [들어가기]가 보여요."이고 코드로 들어가는 단추가 없습니다.
  확인되면 내가 연 판은 "새 판을 열었어요: 코드 …"로 바뀌고 그 [들어가기]는 내 좌석으로 돌아갑니다. 상대가 연 판은 "상대가 새 판을 열었어요: 코드 …"로 바뀌고 그 [들어가기]는 코드 입장입니다.
  내가 연 새 판에 코드로 들어가 상대 몫 좌석을 차지하지 않게 하려는 것입니다. 초대 링크로 들어갈 때도 먼저 "코드 …로 들어가기 전에 이 기기에서 보낸 요청의 결과를 확인하는 중이에요."를 거칩니다.
- 같은 기기의 두 탭이 같은 끝난 방에서 동시에 [새 판 열기]를 누르거나 같은 초대 코드로 동시에 들어가도 좌석은 하나입니다(요청 키를 함께 쓰고, 키가 둘이 되면 진 탭이 이 기기 기록을 확인해 같은 좌석으로 갑니다).
  두 사람이 동시에 [새 판 열기]를 누르면 새 판은 하나만 열리고, 늦은 쪽은 "상대가 새 판을 열었어요"를 보고 코드로 들어갑니다.
- **브라우저 저장소를 쓸 수 없는 브라우저**(브라우저 설정으로 사이트 데이터를 막은 경우 등. 사생활 보호 창의 동작은 브라우저마다 다르며 실기기에서 확인하지 않았다: devices.md N-11)에서는 홈·입장·종료 화면에 "이 브라우저에서는 새로 고치거나 탭을 닫으면 좌석으로 돌아오지 못할 수 있어요. …"가 보입니다.
  같은 탭에서 끊겼다 돌아오는 것만 복구되고, 새로 고친 뒤에는 내가 연 새 판이라도 초대 코드로 들어가면 상대 자리에 앉게 되니 상대가 먼저 들어가게 하세요. 다른 기기·다른 브라우저에서 열 때도 이 기기의 기록이 없으므로 마찬가지입니다.
- 서버를 다시 시작해도 같은 파일 DB면 같은 요청으로 되찾습니다(`WM_DB=:memory:` 제외). 방이 지워진 뒤(시작하지 않은 방 6시간, 끝난 방 24시간)에는 되살리지 않습니다.
- **시작 전 좌석 반납(나가기)은 아직 없습니다.** 응답을 잃은 좌석은 되찾지만, 일부러 떠난 뒤 이미 실행된 요청의 좌석은 그대로 남습니다(홈 목록에 보이고, 시작하지 않은 방은 6시간 뒤 삭제).

## 테스트

```bash
npm test                               # Vitest 22개 파일·588개: 분석기·원장·방·좌석 복구(room-core·전송 계층·서버 시나리오)·서버·보안 회귀·화면 저장소·보류 기록·재전송·콘텐츠·인수 테스트(M1~M6)
npx vitest run tests/acceptance        # 인수 테스트 M1~M6만(6개 파일·122개)
npm run test:repeat -- --runs=5        # 전체 Vitest를 5번(간헐 실패 찾기, 실패해도 끝까지). --load=3이면 바쁜 루프 3개로 CPU 부하
npm run typecheck                      # TypeScript 타입 검사(tsc --noEmit)
npm run build                          # 클라이언트를 apps/client/dist로 빌드
npm run smoke:client                   # 클라이언트 연기 시험: 빌드 → 운영 서버 → 두 화면 한 판(좌석 복구 단계 포함)
npm run smoke:client -- --no-build     # 이미 빌드했으면
npm run e2e                            # Playwright 두 기기 E2E E1~E18(빌드 포함)
npm run e2e -- --no-build              # apps/client/dist가 소스와 같을 때만
npm run e2e -- --only=E1,E4            # 일부 시나리오만(e2e/out을 새로 씀, 이전 결과 삭제 — 실행 기록 사본은 test-results에 남음)
```

- `npm run smoke:client`는 빌드한 뒤 서버(`main.ts`, **운영 제한값**, `:memory:`)를 `127.0.0.1:8812`에 띄웁니다. 포트는 `SMOKE_PORT`로 바꿉니다. 스크린샷은 `apps/client/.smoke-out/`.
  마지막 확인(2026-12-01, 커밋 839267b): 통과 75 · 실패 0(좌석 복구 단계의 확인 7개·같은 브라우저 두 탭 동시 입장 단계의 확인 2개 포함).
- `npm run e2e`는 빌드한 뒤 테스트 하니스(`e2e/harness.ts`, 빈도 제한은 넉넉한 시험값)로 E1~E18을 돌리고 PASS/FAIL 표를 보입니다(E17·E18이 좌석 복구). 산출물은 `e2e/out/`(`results.json`, `golden-moments.json`, 스크린샷)이며 커밋하지 않습니다.
  마지막 확인(2026-12-01, 커밋 839267b): 18개 모두 PASS, 확인 704개 모두 통과.
- 실행할 때마다 `e2e/out/`을 통째로 지우고 새로 씁니다. `--only`로 일부만 돌려도 마찬가지입니다. 대신 `npm run e2e`·`npm run smoke:client`는 기록 감싸개(`scripts/archive-run.mjs`)를 거쳐
  실행마다 `test-results/e2e/<UTC 시각>_<짧은 커밋>[-dirty]/`(smoke는 `test-results/smoke/…`)에 `meta.json`(명령·커밋·환경·결과·실패 이름)·`output.log`·`out/`(끝난 뒤 산출물 사본)을 새로 남기므로,
  다음 실행이 `e2e/out/`을 지워도 그 실행의 결과는 남습니다. `node e2e/run.mjs`·`node apps/client/smoke.mjs`를 직접 부르면 기록이 남지 않습니다.
- `npm test`·`npx vitest run`도 실행마다 `test-results/vitest/<UTC 시각>_<짧은 커밋>[-dirty]/`에 `summary.json`(커밋·환경·설정·수)·`failures.json`(실패한 테스트 이름·오류·로그, 없으면 `[]`)·`durations.jsonl`을 남깁니다.
  재시도는 하지 않습니다(`retry: 0`). `npm run test:repeat`는 반복마다 따로 기록하고 끝에 실패 이름별 횟수를 보입니다.
- 보존 규칙: `test-results/`는 커밋하지 않습니다(`.gitignore`). 같은 이름이 있으면 새 디렉터리를 만들어 덮어쓰지 않고, 보고에 쓴 실행 디렉터리는 지우지 않습니다.
  실패하면 다시 돌려 통과해도 처음 실패 기록을 지우지 않고 함께 보고합니다. 기록에는 요청 키·재접속 키 원문을 남기지 않습니다(43자 키 형식은 가림).
  자세한 규칙과 실패 보고 양식은 [docs/acceptance/test-records.md](docs/acceptance/test-records.md)에 있습니다.
- 커밋해서 남기는 최종 검증 결과 요약은 `docs/acceptance/runs/<날짜>_<커밋>/`에 둡니다. 마지막은 [docs/acceptance/runs/2026-12-01_839267b/](docs/acceptance/runs/2026-12-01_839267b/README.md)입니다:
  커밋 839267b의 깨끗한 사본(`npm ci`)에서 typecheck 오류 0, Vitest 22개 파일·588개(전체 7번 모두 통과, 부하 2번 포함), 인수 테스트 6개 파일·122개, smoke 통과 75, E2E 18/18·확인 704개, `npm audit` 0건.
  인수 테스트 통과는 자동 범위만이며, M3(실제 IME)·M6(처음 온 두 사람의 2회차)의 실기기·사람 대상 부분은 남아 있습니다.
- smoke·E2E에는 전역 Playwright(기본 `/opt/node22/lib/node_modules/playwright`, 다른 경로면 `PLAYWRIGHT_PATH`)와 그 Chromium이 필요합니다. 모두 headless Chromium에서 돌며, Android·iPad는 장치 에뮬레이션입니다(WebKit·실기기 아님).

검수 ID별 실행 환경·입력·관측 결과는 [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md)에 모았습니다.

## 배치 전제와 제한

- **한 호스트·LAN 배치를 전제합니다.** 서버 프로세스 하나가 SQLite 파일 하나를 씁니다(여러 프로세스가 한 DB를 쓰는 배치는 지원하지 않습니다).
- 빈도 제한은 모두 연결의 원격 IP 기준입니다. 역방향 프록시 뒤나 한 NAT(같은 공유기·회사망) 뒤의 여러 사용자는 한 IP로 보이며, `X-Forwarded-For`는 처리하지 않습니다.
  그런 사용자들은 아래의 IP 단위 값(WebSocket 연결 50, 업그레이드 전 HTTP 연결 32, IP 공용 버킷, IP 1초 창, HTTP 요청 창 초당 200, 방 생성·join 실패 창, 좌석 복구 포기 표시 창)과
  홍수 벌점 5초(그동안 새 TCP 연결 거절)를 함께 씁니다. 그중 한 사람이 본문 있는 HTTP 요청을 하나만 보내도 그 IP 전체가 5초 벌점을 받습니다.
  같은 IP 뒤에서 **동시에 페이지를 여는 브라우저는 약 16대까지** 확인했습니다(운영값, 브라우저 프로필 16개 동시 로드 때 업그레이드 전 HTTP 연결 최대 31개).
  20대가 한꺼번에 열면 상한 32에 닿아 일부 CSS·WebSocket 연결이 끊길 수 있습니다(WebSocket은 다시 붙고, CSS가 빠진 화면은 새로 고치면 됩니다). 페이지를 다 연 뒤의 대화에는 이 상한이 걸리지 않습니다.
- `HOST`를 IPv6 주소로 열면 한 사람이 같은 /64 안의 여러 주소를 쓸 수 있어 IP 단위 제한이 약해집니다. 기본값 `0.0.0.0`(IPv4만)을 권합니다.
- 처리 비용 방어의 목표는 **한 IP의 실수·장난이 다른 IP 사용자의 대화를 수십 ms 넘게 멈추지 않게** 하는 데까지입니다.
  여러 IP에서 나눠 하는 공격, 커널 단계 TCP 연결 홍수, IP 수에 비례해 커지는 쓰기 버퍼 합은 범위 밖입니다([알려진 틈](docs/ACCEPTANCE.md#8-알려진-틈)).
- **공개 인터넷에 둘 때는 앞에 역방향 프록시·방화벽을 두고, 클라이언트 IP 기준의 연결 수·요청 빈도 제한과 분산 공격 방어를 그쪽에 맡기세요.**
  이 서버는 `X-Forwarded-For`를 읽지 않으므로 프록시 뒤에서는 모든 사용자가 프록시 IP 하나로 보입니다. 그때는 IP 단위 값(특히 `maxConnectionsPerIp`, 그리고 프록시가 업스트림 연결을 32개 넘게 열어 두면 `maxHttpConnectionsPerIp`)을 코드의 `limits`로 올려야 합니다.
- 제한값을 바꾸는 환경 변수는 없습니다. 코드에서 `startServer({ ..., limits: { maxConnectionsPerIp: 100 } })`처럼 옵션 `limits`로만 바꾸며, 빠진 항목은 기본값(`apps/server/src/ws.ts`의 `DEFAULT_LIMITS`)입니다. 테스트·E2E는 `RELAXED_LIMITS`를 씁니다.

### 제한 기본값(`limits`)

| 이름 | 기본값 | 뜻 |
|---|---|---|
| `maxConnectionsPerIp` | 50 | IP당 동시 WebSocket 연결. 넘으면 오류 `RATE_LIMITED` 뒤 close 1013 |
| `bucketCapacity` / `refillPerSecond` | 20 / 초당 5 | 연결당 명령·요청 토큰 버킷(ping 제외, 메시지 하나에 1개). 넘으면 `RATE_LIMITED`(저장 안 함, 명령은 화면이 잠시 뒤 같은 commandId로 자동 재시도) |
| `ipBucketCapacity` / `ipRefillPerSecond` | 60 / 초당 20 | IP 공용 토큰 버킷. 같은 IP의 모든 연결이 나눠 쓰고, 끊긴 연결의 잔량을 같은 IP의 새 연결이 이어받음 |
| `pingBucketCapacity` / `pingRefillPerSecond` | 10 / 초당 1 | 연결당 ping 버킷. 앱 ping은 넘으면 `RATE_LIMITED`(연결 유지), WebSocket 제어 ping은 넘으면 pong 없음 |
| `maxFramesPerSecond` / `maxBytesPerSecond` | 2000 / 1MiB | 연결당 1초 창. 소켓이 받은 모든 WebSocket 프레임·바이트(제어·이어짐 프레임 포함). 넘으면 오류 응답 없이 close 1008 `flood` + IP 벌점 |
| `maxIpFramesPerSecond` / `maxIpBytesPerSecond` | 4000 / 2MiB | IP 전체 1초 창. 넘게 만든 연결을 1008로 닫고 IP 벌점. 같은 IP의 연결이 모두 닫혀도 진행 중인 1초 창은 이어짐(연결을 하나씩 다시 열어도 새로 시작하지 않음) |
| `floodPenaltyMs` | 5000(5초) | 홍수(WebSocket 프레임·HTTP 요청 빈도)나 본문 있는 HTTP 요청을 일으킨 IP의 새 TCP 연결을 받자마자 끊는 시간. 열린 HTTP 연결의 업그레이드는 429. 이미 열린 WebSocket은 유지 |
| `maxBufferedBytes` | 8MiB | 연결당 쓰기 버퍼. 상대가 읽지 않아 넘으면 바로 끊음 |
| `maxIpBufferedBytes` | 16MiB | IP 전체 쓰기 버퍼 합. 넘으면 버퍼가 쌓인 그 연결을 끊음 |
| `maxHttpRequestsPerSecond` | 200 | IP당 1초 창 HTTP 요청(WebSocket 업그레이드 제외, 본문 있는 요청(413)도 셈). 넘으면 429(`Connection: close`, `Retry-After: 5`) + IP 벌점. WebSocket을 열고 닫아도 창이 비지 않음 |
| `maxHttpConnectionsPerIp` | 32 | IP당 동시에 열린 업그레이드 전 HTTP 연결(TCP 연결을 받을 때부터 닫히거나 업그레이드 요청을 받을 때까지). 상한이면 새 TCP 연결을 요청을 읽기 전에 끊음(벌점 없음). 브라우저는 호스트당 6개를 씀 |
| `maxPayloadBytes` | 32KiB(32768) | WebSocket 메시지 최대 크기. 넘으면 close 1009 |
| `createWindowMs` / `maxCreatesPerWindow` | 10분 / 20 | IP당 방 생성(만들어진 방만 셈). 넘으면 `RATE_LIMITED`. 같은 요청 키로 되찾은 방(복구)은 세지 않고, 창이 찼어도 같은 키의 이전 결과는 돌려줌 |
| `joinFailWindowMs` / `maxJoinFailsPerWindow` | 1분 / 10 | IP당 join 실패(`ROOM_NOT_FOUND`·`ROOM_FULL`·`ROOM_CLOSED`). 닿으면 창이 지날 때까지 조회 없이 `RATE_LIMITED`. `REQUEST_*` 오류는 세지 않고, 창이 찼어도 같은 키로 앉은 좌석은 돌려줌 |
| `maxJoinFailsPerConnection` | 20 | 연결당 join 실패가 이 수에 닿으면 close 1008 |
| `abandonWindowMs` / `maxAbandonsPerWindow` | 10분 / 20 | IP당 좌석 복구 포기 표시(`recover{abandon}`이 실행되지 않은 요청에 남기는 묘비). 넘으면 묘비를 남기지 않고 확인만 함: 이미 앉은 좌석은 돌려주고, 기록 없는 요청은 `RATE_LIMITED`(저장 안 함) |

`limits`로 바꿀 수 없는 고정값:

| 이름 | 값 | 뜻 |
|---|---|---|
| 생존 확인 | 30초마다 | 연결마다 무작위 8바이트를 실은 ping. 같은 값으로 pong 하지 않은 연결은 다음 확인에서 끊음 |
| 받는 HTTP 메서드 | GET·HEAD | 화면은 GET·HEAD만 씀. 본문 없는 그 밖의 메서드는 405 |
| 본문 있는 HTTP 요청 | 413 | `Transfer-Encoding` 헤더가 있거나 `Content-Length`가 0이 아닌 요청은 본문을 읽지 않음. 413(`Connection: close`, 보안 헤더)으로 답하고 바로 연결을 끊으며, 그 IP에 홍수 벌점(`floodPenaltyMs` 5초)을 줌. `Expect: 100-continue`도 100 없이 413. `Content-Length: 0`은 본문 없음 |
| HTTP 머리 시간 제한(`headersTimeout`) | 10초 | 요청의 첫 바이트부터 머리를 다 받기까지. 넘으면 Node가 408로 답하고 닫음. keep-alive로 쉬는 시간은 세지 않음 |
| HTTP 요청 시간 제한(`requestTimeout`) | 15초 | 요청 하나를 다 받기까지 |
| keep-alive 대기(`keepAliveTimeout`) | 5초 | 응답 뒤 같은 연결의 다음 요청을 기다리는 시간(Node 기본값 그대로) |
| 시간 제한 검사 주기(`connectionsCheckingInterval`) | 1초 | Node 기본 30초에서 줄임 |
| `MAX_COMMANDS_PER_SEAT` | 2000 | 좌석당 저장 명령 수(방을 닫는 명령만 예외, 최대 2001). 넘으면 `TOO_MANY_COMMANDS` |
| `MAX_MESSAGES_PER_ROOM` | 300 | 방당 메시지 수. 넘으면 send 거절 `MESSAGE_LIMIT` |
| `MAX_TEXT_LEN` / `MAX_RAW_TEXT_LEN` | 200 / 2000 | 정규화 뒤 본문 글자 수 / 정규화 전 원문 글자 수 상한 |
| 클라이언트 `MAX_FRAME_BYTES` | 16KB | 화면은 이보다 큰 명령을 보내지 않음 |
| `REQUEST_TOMBSTONE_MS` | 24시간 | 요청 기록 묘비(해시·상태·시각만) 보관. 방을 지울 때 그 방의 요청 기록이 묘비로 바뀌고, 포기 표시도 묘비다. 그동안 같은 키는 `REQUEST_EXPIRED`(다시 실행 안 함), 지난 뒤 tick이 지움 |
| `PENDING_REQUEST_TTL_MS` | 24시간 | 화면이 보류 요청 기록(`wm:req:*`)으로 같은 요청을 다시 보내는 최대 시간. 넘긴 기록(기기 시계가 크게 바뀐 경우 포함)은 다시 보내지 않고 서버에 확인만 함 |
| 클라이언트 `STALE_RECORD_DROP_MS` | 7일 | 확인만 하는 보류 기록도 이 시간이 지나면 지움 |
| 클라이언트 `TOUCH_EVERY_MS` / `ORPHAN_AFTER_MS` | 5초 / 20초 | 응답을 기다리는 탭이 보류 기록에 '아직 기다림'을 적는 간격 / 그 표시가 이만큼 없으면 다른 화면이 주인 없는 기록으로 보고 확인함(탭을 닫거나 떠나면 곧바로) |

HTTP 시간 제한은 WebSocket이 된 연결에는 걸리지 않습니다. 값은 `apps/server/src/app.ts`의 `DEFAULT_HTTP_TIMEOUTS`에 있고, 시험만 `startServer` 옵션 `httpTimeouts`로 줄입니다(환경 변수 없음).

화면은 서버가 1008·1009·1013으로 닫으면 곧바로 다시 붙지 않습니다. 첫 재연결은 3초에 지터(×0.75~1.25)를 곱한 만큼(2.25~3.75초) 미루고,
거듭될 때마다 기준값을 두 배로 늘립니다(기준값 3·6·12·24·30초, 곧 최대 30초(±25%). 지터를 곱한 실제 최대 대기는 약 37.5초).
연결이 5초 유지되면 처음으로 돌아갑니다. 화면 복귀·온라인 사건은 이 대기를 앞당기지 않고, [지금 다시 연결]을 누를 때만 앞당깁니다.
1009면 그 명령을 다시 보내지 않고 초안을 남깁니다. 벌점 중 서버가 TCP 단계에서 끊으면 브라우저에는 1006으로 보여 보통 백오프(0.5초부터 두 배, 최대 10초)를 따릅니다.

### 보안 헤더

서버(`npm start`)가 만드는 HTTP 응답(정적 파일·SPA 폴백·`/healthz`·404·405·413·429)에는 다음 헤더가 붙습니다.
Node가 직접 쓰는 408(시간 초과)·400(파싱 오류)·431(머리가 너무 큼)과 WebSocket 업그레이드 거절 응답(404·429)에는 붙지 않습니다(본문 없음).

- `Content-Security-Policy: default-src 'self'; connect-src 'self' ws://<Host> wss://<Host>; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`
  - `connect-src`는 **요청의 Host 헤더**로 만듭니다(옛 Safari가 `'self'`만으로는 같은 호스트의 `ws:`를 막는 문제 대비). Host가 형식(영문·숫자·점·하이픈과 선택 포트, 또는 대괄호 IPv6, 260자 이하)에 맞지 않거나 없으면 `connect-src 'self'`만 씁니다.
- `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`

## 지원 브라우저

- **목표: 최근 Chrome·Edge·Firefox와 Safari 15 이상(iOS·iPadOS 포함)**([설계 9.4](docs/ARCHITECTURE.md#94-6단계-마무리-결정-팀장) 결정 6).
  빌드 대상은 `es2020`이고, `Object.hasOwn`이 없는 Safari 15.4 미만을 위해 같은 뜻의 대체 경로를 씁니다. `<dialog>`가 없는 브라우저(Safari 15.4 미만)에서는 대체 경로로 서랍·확인 상자를 띄웁니다.
- **실제 자동 확인은 headless Chromium 에뮬레이션뿐입니다**(데스크톱, Android·iPad 장치 에뮬레이션, LAN 접속과 같은 비보안 컨텍스트 흉내).
  Safari·Firefox·Edge·실기기·실제 한국어 IME·화면 낭독기는 검증하지 않았고, [docs/acceptance/devices.md](docs/acceptance/devices.md)의 실기기 항목으로 남아 있습니다(모든 항목 미검증, iOS·iPadOS 15.x Safari의 CSP `connect-src` 처리는 L-05).

## 구조

```
packages/room-core/      방 생성·입장·복귀·명령 중복 방지·요청 키 좌석 복구(게임 무관, SQLite) — 계약 contracts.ts
packages/word-mass/      이 게임의 규칙 어댑터
  src/contracts.ts       사전·분석·명령·영수증·뷰 계약
  src/analyzer/          결정론적 한국어 분석기(서버 최종 권한, 브라우저 미리보기 공용)
  src/dict/              버전 있는 닫힌 사전(이동 표제어·무료 정책·시작 카드·연습)
  src/ledger/pure.ts     순수 원장 계산
  src/adapter/           SQLite 원장 트랜잭션·타이머·종료·삭제
apps/server/             HTTP 정적 제공 + WebSocket(/ws) + 1초 tick, 전송 계층 제한(ws.ts)
apps/client/             바닐라 TypeScript + Vite 화면(보류 요청 기록 pending.ts·좌석 요청 seatreq.ts), 연기 시험(smoke.mjs)
tests/                   인수 테스트 M1~M6(tests/acceptance), 좌석 복구 서버 시나리오(recovery.test.ts), 우회·콘텐츠 테스트
e2e/                     Playwright 두 기기 E2E(E1~E18) 하니스·시나리오
scripts/                 시험 실행 기록: Vitest 기록 리포터, e2e·smoke 기록 감싸개, 반복 실행기(test:repeat)
docs/                    설계(ARCHITECTURE), 사전(DICTIONARY), 예외(EXCEPTIONS), 검수 색인(ACCEPTANCE)
docs/acceptance/         자동 인수·E2E·실기기 점검표·플레이테스트 인계·시험 기록 규칙, runs/(커밋한 최종 검증 결과 요약)
```

## 데이터와 개인정보

- 계정이 없습니다. 방 코드는 빈 좌석에 앉을 권리일 뿐이며, 좌석으로 돌아오는 수단은 좌석별 재접속 키(브라우저 localStorage, 서버에는 해시만)입니다.
  7단계부터는 화면이 방 만들기·입장 요청을 보내기 전에 만든 무작위 요청 키(256비트, 43자)가 그 좌석의 재접속 키가 됩니다([좌석 복구](#연결이-끊겼을-때-좌석-복구)).
- 종료 즉시 채팅 읽기·전송을 닫고 원문·원장 행을 지웁니다. 집계 영수증과 중복 처리용 최소 메타데이터만 24시간 남았다가 방과 함께 삭제됩니다.
  방을 지울 때 그 방의 요청 기록은 해시 묘비(요청 키 해시·게임·상태·시각만)로 바뀌어 **24시간 더** 남은 뒤 지워집니다. 그래서 끝난 방의 요청 묘비는 종료 뒤 최대 약 48시간 남습니다.
  실행되지 않은 요청에 남긴 포기 표시(`recover{abandon}` 묘비)도 24시간 남습니다.
- 서버 DB의 요청 기록(`core_requests`)에는 요청 키 해시(도메인을 나눈 sha256)·게임·상태·요청 내용 지문(해시)·방 ID·좌석 ID·시각만 있습니다. 요청 키 원문·초대 코드·IP·채팅 원문은 없습니다.
  방이 있는 동안 남고, 방을 지울 때 위 묘비로 바뀝니다(방·좌석 ID와 지문도 지움). 서버 로그에는 요청 키와 그 해시를 남기지 않습니다.
- 서버 로그와 분석 기록에 원문을 남기지 않습니다. 새 판은 빈 이력에서 다시 1:1로 지급합니다.
- 각 기기의 브라우저 저장소에는 다음만 남습니다.
  - `wm:seat:<방 ID>`: 좌석 재접속 키(= 그 좌석을 얻은 요청 키)·방 ID·좌석·초대 코드
  - `wm:req:<기록 ID>`: 보내기 전에 적는 보류 요청 기록. 요청 키 원문(좌석 재접속 키와 같은 비밀)·종류·게임·내용(카드·사전 버전·새 판 대상 방 ID 또는 초대 코드)·목적·시각·주인 탭 표시뿐이고 **채팅 원문은 없습니다**.
    응답을 받아 좌석을 저장했거나 서버가 실행하지 않았다고 답하면 지웁니다. 24시간이 지난 기록은 다시 보내지 않고 확인만 하며, 7일이 지나면 지웁니다.
  - `wm:cards`(저장한 낱말 카드, 표제어·숫자만), `wm:reduceMotion`(움직임 줄이기)
  - 6단계의 새 판 요청 표시 `wm:rematchAsk:*`는 더는 쓰지 않고, 앱을 열 때 남아 있으면 지웁니다.
- SQLite 파일은 `secure_delete=ON`으로 열어 지운 행의 바이트를 덮어 씁니다. 방을 닫거나(종료·만료) 지운(24시간) 뒤에는 `wal_checkpoint(TRUNCATE)`로 `-wal` 파일도 비웁니다(기다리지 않고, 끝나지 못하면 1초 tick마다 다시 시도).
- 파일 DB를 처음 열 때 한 번 `VACUUM`으로 이전 버전 서버가 남긴 빈 공간을 정리하고, 정리와 체크포인트가 모두 끝나면 `srv_meta` 표에 `secure_delete_scrubbed = '1'` 표시를 남깁니다. 서버를 시작할 때마다 체크포인트도 합니다.
- **서버가 도는 동안과 서버를 시작할 때 다른 프로세스(sqlite3 CLI, DB 브라우저, 백업 도구 등)로 DB 파일을 열어 두지 마세요.**
  읽기를 잡고 있으면 그 읽기가 끝날 때까지 닫힌 방의 원문 조각이 파일에 남고(끝난 뒤 첫 tick에 정리), 시작할 때 쓰기 잠금이 잡혀 있으면 `VACUUM`이 5초 기다린 뒤 다음 기동으로 미뤄집니다. 파일을 복사하거나 조회하려면 서버를 끈 뒤에 하세요.
- 이전 버전으로 쓰던 `data/` DB는 지우지 않아도 됩니다(처음 열 때 위처럼 정리합니다). 다만 개발 중 사전 내용을 바꿨다면 `data/`를 지우세요(옛 방의 잔액 행에 새 표제어가 없어 `UNKNOWN_LEXEME`가 납니다).

## 다음에 사람이 할 일

**이 저장소에서는 실기기·실제 Safari·실제 한국어 IME·화면 낭독기 검증과 사람 대상 검증을 하지 않았습니다.** 위의 모든 화면 확인은 headless Chromium(장치 에뮬레이션 포함)입니다.
Playwright WebKit이나 iPad 장치 에뮬레이션은 Safari 검증이 아닙니다.

1. [docs/acceptance/devices.md](docs/acceptance/devices.md) 맨 앞 '7단계 우선 확인': 그날 쓸 Android Chrome 1대와 iPad Safari 1대에서 실제 한국어 조합 입력, 자동완성·붙여넣기,
   키보드가 열린 채 회전, 연결 끊김·새로 고침 뒤 자기 좌석 복귀, 내가 연 새 판의 응답 유실 뒤 내 좌석 복귀를 사람이 확인합니다(약 85분, 결과 칸은 모두 비어 있음).
   점검표 전체는 기기 11종 × 항목 44개이고 모두 미검증입니다.
2. [docs/acceptance/playtest.md](docs/acceptance/playtest.md) 0장: 위 확인을 마친 기기 조합으로, 이 앱을 처음 쓰는 2쌍의 소규모 파일럿을 합니다(진행상의 문제를 찾는 예비 확인, 아직 실행 안 함).
   그 뒤 본 검증(6~8쌍 × 2회차)으로 재미·균형을 봅니다. 파일럿을 해도 M3·M6의 실기기·사람 대상 부분을 통과로 보지 않습니다.

## 문서

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — 설계·계약·소유권, 단계별 결정(7단계 좌석 복구는 10장)
- [docs/DICTIONARY.md](docs/DICTIONARY.md) — 사전·무료 정책·시작 카드 · [docs/EXCEPTIONS.md](docs/EXCEPTIONS.md) — 분석 예외와 허용 정책
- [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md) — 검수 색인(자동·에뮬레이션·미검증 구분, 알려진 틈)
- [docs/acceptance/automated.md](docs/acceptance/automated.md) — M1~M6 자동 인수 테스트, 서버 회귀, 좌석 복구 서버 시험(7장)
- [docs/acceptance/e2e.md](docs/acceptance/e2e.md) — E1~E18 두 기기 E2E(Chromium 에뮬레이션)
- [docs/acceptance/test-records.md](docs/acceptance/test-records.md) — 시험 실행 기록(`test-results/`)과 실패 보고 규칙, 간헐 실패 조사
- [docs/acceptance/runs/2026-12-01_839267b/](docs/acceptance/runs/2026-12-01_839267b/README.md) — 7단계 최종 통합 검증 실행 기록(커밋 839267b)
- [docs/acceptance/devices.md](docs/acceptance/devices.md) — 실기기 점검표(전부 미검증, 맨 앞 '7단계 우선 확인')
- [docs/acceptance/playtest.md](docs/acceptance/playtest.md) — 사람 대상 재미·균형 검증 인계, 0장 2쌍 파일럿(모두 실행 안 함)
