# 말의 질량 보존 메신저

두 사람이 20분 동안 한국어로 쓰는 대화 놀이입니다.

> 내게서 상대에게 ‘기다리다’가 건너가면, 상대가 그 말을 쓰기 전에는 내가 다시 쓸 수 없다.

닫힌 입장 사전의 모든 **이동 낱말**은 두 사람이 1개씩 갖고 시작합니다(낱말별 총량 2). 메시지에 이동 낱말을 쓰면
쓴 횟수만큼 내 주머니에서 상대 주머니로 건너갑니다. 조사·어미·대명사·응답 같은 **무료어**에는 잔액이 없습니다.
단어 장부는 이동만 기록하며, 감정이나 관계의 질을 판정하지 않습니다. 가입·현금·승패·사랑 점수는 없습니다.

## 요구 사항

- Node.js **22.13 이상**(내장 `node:sqlite` 사용, 네이티브 모듈 없음)
- npm 10 이상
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

## 테스트

```bash
npm test                               # Vitest 16개 파일·490개: 분석기·원장·방·서버·보안 회귀·콘텐츠·인수 테스트(M1~M6)
npx vitest run tests/acceptance        # 인수 테스트 M1~M6만(6개 파일·122개)
npm run typecheck                      # TypeScript 타입 검사(tsc --noEmit)
npm run build                          # 클라이언트를 apps/client/dist로 빌드
npm run smoke:client                   # 클라이언트 연기 시험: 빌드 → 운영 서버 → 두 화면 한 판
npm run smoke:client -- --no-build     # 이미 빌드했으면
npm run e2e                            # Playwright 두 기기 E2E E1~E16(빌드 포함)
npm run e2e -- --no-build              # apps/client/dist가 소스와 같을 때만
npm run e2e -- --only=E1,E4            # 일부 시나리오만
```

- `npm run smoke:client`는 빌드한 뒤 서버(`main.ts`, **운영 제한값**, `:memory:`)를 `127.0.0.1:8812`에 띄웁니다. 포트는 `SMOKE_PORT`로 바꿉니다. 스크린샷은 `apps/client/.smoke-out/`.
- `npm run e2e`는 빌드한 뒤 테스트 하니스(`e2e/harness.ts`, 빈도 제한은 넉넉한 시험값)로 E1~E16을 돌리고 PASS/FAIL 표를 보입니다. 산출물은 `e2e/out/`(`results.json`, `golden-moments.json`, 스크린샷)이며 커밋하지 않습니다.
- smoke·E2E에는 전역 Playwright(기본 `/opt/node22/lib/node_modules/playwright`, 다른 경로면 `PLAYWRIGHT_PATH`)와 그 Chromium이 필요합니다. 모두 headless Chromium에서 돌며, Android·iPad는 장치 에뮬레이션입니다(WebKit·실기기 아님).

검수 ID별 실행 환경·입력·관측 결과는 [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md)에 모았습니다.

## 배치 전제와 제한

- **한 호스트·LAN 배치를 전제합니다.** 서버 프로세스 하나가 SQLite 파일 하나를 씁니다(여러 프로세스가 한 DB를 쓰는 배치는 지원하지 않습니다).
- 빈도 제한은 모두 연결의 원격 IP 기준입니다. 역방향 프록시 뒤나 한 NAT(같은 공유기·회사망) 뒤의 여러 사용자는 한 IP로 보이며, `X-Forwarded-For`는 처리하지 않습니다.
  그런 사용자들은 아래의 IP 단위 값(동시 연결 50, IP 공용 버킷, HTTP 요청 창 초당 200, 방 생성·join 실패 창)과 홍수 벌점 5초(그동안 새 TCP 연결 거절)를 함께 씁니다.
- 제한값을 바꾸는 환경 변수는 없습니다. 코드에서 `startServer({ ..., limits: { maxConnectionsPerIp: 100 } })`처럼 옵션 `limits`로만 바꾸며, 빠진 항목은 기본값(`apps/server/src/ws.ts`의 `DEFAULT_LIMITS`)입니다. 테스트·E2E는 `RELAXED_LIMITS`를 씁니다.

### 제한 기본값(`limits`)

| 이름 | 기본값 | 뜻 |
|---|---|---|
| `maxConnectionsPerIp` | 50 | IP당 동시 WebSocket 연결. 넘으면 오류 `RATE_LIMITED` 뒤 close 1013 |
| `bucketCapacity` / `refillPerSecond` | 20 / 초당 5 | 연결당 명령·요청 토큰 버킷(ping 제외, 메시지 하나에 1개). 넘으면 `RATE_LIMITED`(저장 안 함, 명령은 화면이 잠시 뒤 같은 commandId로 자동 재시도) |
| `ipBucketCapacity` / `ipRefillPerSecond` | 60 / 초당 20 | IP 공용 토큰 버킷. 같은 IP의 모든 연결이 나눠 쓰고, 끊긴 연결의 잔량을 같은 IP의 새 연결이 이어받음 |
| `pingBucketCapacity` / `pingRefillPerSecond` | 10 / 초당 1 | 연결당 ping 버킷. 앱 ping은 넘으면 `RATE_LIMITED`(연결 유지), WebSocket 제어 ping은 넘으면 pong 없음 |
| `maxFramesPerSecond` / `maxBytesPerSecond` | 2000 / 1MiB | 연결당 1초 창. 소켓이 받은 모든 WebSocket 프레임·바이트(제어·이어짐 프레임 포함). 넘으면 오류 응답 없이 close 1008 `flood` + IP 벌점 |
| `maxIpFramesPerSecond` / `maxIpBytesPerSecond` | 4000 / 2MiB | IP 전체 1초 창. 넘게 만든 연결을 1008로 닫고 IP 벌점 |
| `floodPenaltyMs` | 5000(5초) | 홍수(WebSocket 프레임·HTTP 요청)를 일으킨 IP의 새 TCP 연결을 받자마자 끊는 시간. 이미 열린 WebSocket은 유지 |
| `maxBufferedBytes` | 8MiB | 연결당 쓰기 버퍼. 상대가 읽지 않아 넘으면 바로 끊음 |
| `maxIpBufferedBytes` | 16MiB | IP 전체 쓰기 버퍼 합. 넘으면 버퍼가 쌓인 그 연결을 끊음 |
| `maxHttpRequestsPerSecond` | 200 | IP당 1초 창 HTTP 요청(WebSocket 업그레이드 제외). 넘으면 429(`Connection: close`, `Retry-After`) + IP 벌점 |
| `maxPayloadBytes` | 32KiB(32768) | WebSocket 메시지 최대 크기. 넘으면 close 1009 |
| `createWindowMs` / `maxCreatesPerWindow` | 10분 / 20 | IP당 방 생성(만들어진 방만 셈). 넘으면 `RATE_LIMITED` |
| `joinFailWindowMs` / `maxJoinFailsPerWindow` | 1분 / 10 | IP당 join 실패(`ROOM_NOT_FOUND`·`ROOM_FULL`·`ROOM_CLOSED`). 닿으면 창이 지날 때까지 조회 없이 `RATE_LIMITED` |
| `maxJoinFailsPerConnection` | 20 | 연결당 join 실패가 이 수에 닿으면 close 1008 |

`limits`로 바꿀 수 없는 고정값:

| 이름 | 값 | 뜻 |
|---|---|---|
| 생존 확인 | 30초마다 | 연결마다 무작위 8바이트를 실은 ping. 같은 값으로 pong 하지 않은 연결은 다음 확인에서 끊음 |
| `MAX_COMMANDS_PER_SEAT` | 2000 | 좌석당 저장 명령 수(방을 닫는 명령만 예외, 최대 2001). 넘으면 `TOO_MANY_COMMANDS` |
| `MAX_MESSAGES_PER_ROOM` | 300 | 방당 메시지 수. 넘으면 send 거절 `MESSAGE_LIMIT` |
| `MAX_TEXT_LEN` / `MAX_RAW_TEXT_LEN` | 200 / 2000 | 정규화 뒤 본문 글자 수 / 정규화 전 원문 글자 수 상한 |
| 클라이언트 `MAX_FRAME_BYTES` | 16KB | 화면은 이보다 큰 명령을 보내지 않음 |

화면은 서버가 1008·1009·1013으로 닫으면 첫 재연결을 최소 3초(±25%) 미루고, 거듭되면 두 배로 늘립니다(최대 30초). 1009면 그 명령을 다시 보내지 않고 초안을 남깁니다.

### 보안 헤더

서버(`npm start`)의 HTTP 응답(정적 파일·SPA 폴백·`/healthz`·404·429)에는 다음 헤더가 붙습니다.

- `Content-Security-Policy: default-src 'self'; connect-src 'self' ws://<Host> wss://<Host>; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`
  - `connect-src`는 **요청의 Host 헤더**로 만듭니다(옛 Safari가 `'self'`만으로는 같은 호스트의 `ws:`를 막는 문제 대비). Host가 형식(영문·숫자·점·하이픈과 선택 포트, 또는 대괄호 IPv6, 260자 이하)에 맞지 않거나 없으면 `connect-src 'self'`만 씁니다.
- `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`

## 지원 브라우저

- 빌드 대상은 `es2020`입니다. 최근 Chrome·Edge·Firefox와 Safari 15 이상(iOS·iPadOS 포함)을 목표로 합니다. `<dialog>`가 없는 브라우저(Safari 15.4 미만)에서는 대체 경로로 서랍·확인 상자를 띄웁니다.
- **실제로 돌려 본 것은 headless Chromium뿐입니다**(데스크톱, Android·iPad 장치 에뮬레이션, LAN 접속과 같은 비보안 컨텍스트 흉내).
  Safari·Firefox·실기기·실제 한국어 IME·화면 낭독기는 검증하지 않았습니다. 실기기 점검표는 [docs/acceptance/devices.md](docs/acceptance/devices.md)에 있고 모든 항목이 미검증입니다(iOS·iPadOS 15.x Safari의 CSP `connect-src` 처리는 L-05).

## 구조

```
packages/room-core/      방 생성·입장·복귀·명령 중복 방지(게임 무관, SQLite) — 계약 contracts.ts
packages/word-mass/      이 게임의 규칙 어댑터
  src/contracts.ts       사전·분석·명령·영수증·뷰 계약
  src/analyzer/          결정론적 한국어 분석기(서버 최종 권한, 브라우저 미리보기 공용)
  src/dict/              버전 있는 닫힌 사전(이동 표제어·무료 정책·시작 카드·연습)
  src/ledger/pure.ts     순수 원장 계산
  src/adapter/           SQLite 원장 트랜잭션·타이머·종료·삭제
apps/server/             HTTP 정적 제공 + WebSocket(/ws) + 1초 tick, 전송 계층 제한(ws.ts)
apps/client/             바닐라 TypeScript + Vite 화면, 연기 시험(smoke.mjs)
tests/                   인수 테스트 M1~M6(tests/acceptance), 우회·콘텐츠 테스트
e2e/                     Playwright 두 기기 E2E(E1~E16) 하니스·시나리오
docs/                    설계(ARCHITECTURE), 사전(DICTIONARY), 예외(EXCEPTIONS), 검수 색인(ACCEPTANCE)
docs/acceptance/         자동 인수·E2E·실기기 점검표·플레이테스트 인계
```

## 데이터와 개인정보

- 계정이 없습니다. 방 코드는 빈 좌석에 앉을 권리일 뿐이며, 좌석으로 돌아오는 수단은 서버가 발급한 좌석별 재접속 키(브라우저 localStorage, 서버에는 해시만)입니다.
- 종료 즉시 채팅 읽기·전송을 닫고 원문·원장 행을 지웁니다. 집계 영수증과 중복 처리용 최소 메타데이터만 24시간 남았다가 방과 함께 삭제됩니다.
- 서버 로그와 분석 기록에 원문을 남기지 않습니다. 새 판은 빈 이력에서 다시 1:1로 지급합니다.
- 각 기기의 브라우저 저장소에는 `wm:seat:<방 ID>`(좌석 재접속 키), `wm:cards`(저장한 낱말 카드, 표제어·숫자만), `wm:reduceMotion`(움직임 줄이기),
  `wm:rematchAsk:<방 ID>`(새 판 요청 결과를 모를 때의 표시 `{s, at}`, 원문·코드 없음, 48시간 뒤나 그 방 좌석을 잊을 때 지움)만 남습니다.
- SQLite 파일은 `secure_delete=ON`으로 열어 지운 행의 바이트를 덮어 씁니다. 방을 닫거나(종료·만료) 지운(24시간) 뒤에는 `wal_checkpoint(TRUNCATE)`로 `-wal` 파일도 비웁니다(기다리지 않고, 끝나지 못하면 1초 tick마다 다시 시도).
- 파일 DB를 처음 열 때 한 번 `VACUUM`으로 이전 버전 서버가 남긴 빈 공간을 정리하고, 정리와 체크포인트가 모두 끝나면 `srv_meta` 표에 `secure_delete_scrubbed = '1'` 표시를 남깁니다. 서버를 시작할 때마다 체크포인트도 합니다.
- **서버가 도는 동안과 서버를 시작할 때 다른 프로세스(sqlite3 CLI, DB 브라우저, 백업 도구 등)로 DB 파일을 열어 두지 마세요.**
  읽기를 잡고 있으면 그 읽기가 끝날 때까지 닫힌 방의 원문 조각이 파일에 남고(끝난 뒤 첫 tick에 정리), 시작할 때 쓰기 잠금이 잡혀 있으면 `VACUUM`이 5초 기다린 뒤 다음 기동으로 미뤄집니다. 파일을 복사하거나 조회하려면 서버를 끈 뒤에 하세요.
- 이전 버전으로 쓰던 `data/` DB는 지우지 않아도 됩니다(처음 열 때 위처럼 정리합니다). 다만 개발 중 사전 내용을 바꿨다면 `data/`를 지우세요(옛 방의 잔액 행에 새 표제어가 없어 `UNKNOWN_LEXEME`가 납니다).

## 문서

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — 설계·계약·소유권, 단계별 결정
- [docs/DICTIONARY.md](docs/DICTIONARY.md) — 사전·무료 정책·시작 카드 · [docs/EXCEPTIONS.md](docs/EXCEPTIONS.md) — 분석 예외와 허용 정책
- [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md) — 검수 색인(자동·에뮬레이션·미검증 구분, 알려진 틈)
- [docs/acceptance/automated.md](docs/acceptance/automated.md) — M1~M6 자동 인수 테스트, 서버 회귀
- [docs/acceptance/e2e.md](docs/acceptance/e2e.md) — E1~E16 두 기기 E2E(Chromium 에뮬레이션)
- [docs/acceptance/devices.md](docs/acceptance/devices.md) — 실기기 점검표(전부 미검증)
- [docs/acceptance/playtest.md](docs/acceptance/playtest.md) — 사람 대상 재미·균형 검증 인계(실행 안 함)
