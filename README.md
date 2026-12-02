# 학계에서는 이것을 새장으로 본다

한국어 2인 웹 협동 퍼즐. **과거의 광부**는 미래에 자기 흔적이 어떻게 읽힐지 모른다. **미래의 고고학자**는 친구의 화면을 볼 수 없다.
같은 새장에서 *어둠을 잡는 도구*와 *불의 혼을 나르는 새*라는 두 학설이 나오고, 두 학설 모두 다른 조작으로 친구를 살린다.

- 과거: 유물에 흔적을 남기고(심지를 안쪽/바깥에 문지르기 등) 발굴 받침대에 둔다. 학설이 승인되면 부여된 **유한한 기능 1개**를 현장에서 실제로 써서 관문을 연다.
- 미래: 유물을 돌려 부위·재질·출토 맥락을 조사하고, 과거형 문장(또는 유물·작용·대상·발동 조건 타일)으로 학설을 쓴다. 결정론 심사가 **형태 + 동적 흔적**을 확인해야 기능이 부여된다.
- 두 역할 사이 전송 채널은 **유물의 흔적**과 **확정된 기능(아이콘·동작 힌트)** 뿐이다. 자유 문장·제목은 전시용으로만 보관된다.
- 1장 갱도 → 2장 종루 → 3장 정원. 각 장 2경로, 2×2×2 = 8개 경로. 결말은 도록(로컬 저장·인쇄).

문서: 규칙·상태 명세 [`docs/DESIGN.md`](docs/DESIGN.md) · 검수 기록 [`docs/QA.md`](docs/QA.md) · 8경로 리플레이 결과 [`docs/REPLAY.md`](docs/REPLAY.md) · 브라우저 E2E·모바일 점검 [`docs/E2E.md`](docs/E2E.md) · 사람 대상 플레이테스트(C6)·실기기 점검 인계 [`docs/PLAYTEST.md`](docs/PLAYTEST.md)

## 요구 사항

- Node.js **22.13 이상** (내장 `node:sqlite` 사용 — 네이티브 빌드 불필요). 확인한 판: Node v22.23.5, npm 10.9.9 (Linux x64).
- 브라우저 E2E(`npm run e2e`)만 Playwright 가 따로 필요하다(아래 [테스트](#테스트) 참고).

## 설치

```bash
npm install
```

npm workspaces(`packages/*`, `apps/*`) 한 번으로 서버·클라이언트·규칙 패키지가 모두 설치된다.

## 실행

### 한 번에 (빌드 후 서버가 클라이언트까지 제공)

```bash
npm run build      # apps/client/dist 생성 (Vite)
npm start          # http://localhost:8787  (WebSocket: /ws, 상태 확인: /healthz → "ok")
```

환경 변수:

| 변수 | 기본값 | 뜻 |
|---|---|---|
| `CAGE_PORT` | `8787` | 포트 |
| `CAGE_HOST` | `0.0.0.0` | 듣는 주소 |
| `CAGE_DB` | `data/cage.sqlite` | SQLite 파일(폴더는 만들어 준다). `:memory:` 면 끄면 사라진다 |
| `CAGE_STATIC` | `apps/client/dist` | 클라이언트 빌드 폴더 |

예: `CAGE_PORT=8851 CAGE_DB=/tmp/cage.sqlite npm start`. 시작하면 이 컴퓨터 주소와 **같은 와이파이 주소**(`http://<이 컴퓨터 IP>:<포트>`)를 출력한다 — 휴대폰·태블릿은 그 주소로 접속한다. `Ctrl+C` 로 끈다.
모든 HTTP 응답에는 `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: SAMEORIGIN` 이 붙는다. `/ws` 를 일반 HTTP 로 요청하면 426.

### 개발 모드 (서버 + Vite 핫 리로드)

```bash
npm run dev        # 서버 :8787(tsx watch) + 클라이언트 :5173 (/ws 는 서버로 프록시)
```

포트는 `CAGE_PORT`(서버)·`CAGE_CLIENT_PORT`(Vite)로 바꾼다. `Ctrl+C` 한 번으로 둘 다 꺼진다.
개발 모드에서는 모든 접속이 프록시를 거쳐 같은 주소로 보이므로, 방 코드 추측 제한(아래)이 한 사람의 실수로 모두에게 걸릴 수 있다.

## 한 판 재현하기

버튼·문구는 화면에 보이는 글자 그대로다. 비밀 값(표식·걸쇠·문양)은 방마다 다르게 뽑힌다.

1. 기기 A: 로비 `내 역할` 에서 `과거 · 광부` → `⌂ 방 만들기 · 과거(광부)` → 위쪽 막대의 5자리 방 코드를 상대에게 알려 준다.
2. 기기 B: `미래 · 고고학자` 를 고르고 `코드로 들어가기` 에 방 코드 입력 → `들어가기 · 미래(고고학자)`.
   방 코드만으로는 이미 앉은 좌석을 가져올 수 없다. 끊기면 같은 기기 로비 맨 위의 `이어하기` 가 서버가 발급한 좌석 재접속 키로 같은 자리에 돌려보낸다.
3. **1장 · 갱도** — 어둠 경로(A)
   - 과거: 행동 `등잔 심지를 새장 안쪽에 문지르기` → 이동 `→ 좁은 통로로 이동` → `→ 어두운 갈림길로 이동` → `갈림길 옆 받침대에 물건 올려 두기`.
   - 미래: 유물(`이름 모를 쇠살 물건`)을 돌려 면 `앞면` → 부위 `빗장`, `안쪽 들여다보기` → `안쪽 바닥`, `출토 맥락` → `출토 맥락` 을 조사 → `과거형 문장` 에 `광부들은 이 새장에 어둠을 잡아두었다` 입력(해석 후보 1개 → 뜻 자동 채택) → `≡ 증거 보드` 에서 세 증거(빗장 형태·안쪽 그을음·출토 맥락) 체크 → `저장하고 심사 받기` → 판정 `✓ 승인`(세 증거면 `★ 정설`) → 논문 목록의 `제출 — 과거에게 기능 부여`.
   - 과거: 기능 카드 `◐ 어둠 담기` 가 생긴다. 갈림길에 선 채 `새장을 열어 어둠 담기` 의 `→ 지금 칸` → 지도에 바닥 표식(`▲ 세모`·`● 동그라미`·`■ 네모` 중 하나)이 드러남 → 같은 무늬 발판으로 이동 → `관문 통과 — 발판을 밟아 관문 열기`.
   - 빛새 경로(B): 미래 문장 `광부들은 불이 죽으면 그 혼을 새에 담아 데리고 다녔다`(`✦ 불의 혼 나르기`) → 과거가 화로 방에서 `화로에서 불씨 담기` → 갈림길에서 `빛새 놓아주기` → 드러난 표식의 발판 → 관문.
   - 문장이 해석되지 않으면 작성 칸의 상태 줄이 이유를 기호와 글자로 보인다 — `✕ 금지된 표현 — 해석 후보를 내지 않습니다`(사람·출구·승리·무한·순간이동·열쇠), `≠ 부정문 — …`('…담지 않았다'·'…담진 않았다'), `△ 읽은 뜻이 모자람 — …`('울렸다'처럼 한 칸만 읽힘), `? 사전에 없는 표현 — …`. 어느 경우든 원문은 전시 제목으로 보존되고, `타일로 뜻 확정하기` 로 유물·작용·대상·발동 조건을 골라 심사받는다(이때 도록의 승인 문장은 타일 문장).
   - 엉뚱한 곳에 기능을 써서 막히면(예: 좁은 통로의 어둠을 담아 새장이 가득 참) 과거 `시험 되감기 — 시험 시작 상태로 처음부터`(확인 대화) 로 시험 시작 상태로 돌아간다. 미래의 `↺ 가설 수정 요청(시험 시작으로 되감기)` 은 기능을 거두고 학설을 다시 쓰게 한다.
4. 관문이 열리면 어느 쪽이든 `다음 장으로 ▶`. 2장 진입 때 1장의 빚을 회수한다 — 어둠 경로: 과거가 원하는 칸에서 `{칸 이름}에서 새장의 어둠 풀어 주기`(햇빛 칸 `종루 마당`·`남쪽 창턱` 에서 풀면 도록에 "정오에 잠깐 밤이 왔다") / 빛새 경로: 미래가 전시실 `그을린 벽돌` 의 `윗면` 을 조사해 화살이 가리키는 면을 읽고 그 면을 조사. 빚은 관문 전까지만 회수하면 되고 다음 진행을 막지 않는다.
5. **2장 · 종루**
   - 공명(C): 과거가 `종실` 에서 `청동판을 종틀에 매달고 테두리 치기` → `종틀 옆 받침대에 물건 올려 두기`. 미래는 `고리`·`테두리`·`출토 맥락` 을 조사하고 예: `광부들은 청동판을 쳐서 울렸다`. 승인·제출 뒤 과거가 종실에서 `추를 놓아 청동판 울리기` → 드러난 걸쇠(Ⅰ·Ⅱ·Ⅲ) → `레버 벽` 에서 `n번 레버 당기기`.
   - 반사(D): 과거가 `청동판을 눕혀 안쪽 면 닦기` → `남쪽 창턱` 의 `창턱 받침대에 물건 올려 두기`. 미래는 `판면`·`안쪽 면`·`출토 맥락` 을 조사하고 예: `광부들은 해가 비치면 청동판으로 빛을 비추었다`. 과거가 창턱에서 `햇빛을 인접 칸으로 반사` 의 `→ 관측 틈` → 걸쇠 → 레버.
6. **3장 · 정원**
   - 물 옮기기(E): 과거가 `우물` 에서 `그릇 손잡이를 잡고 우물물을 떠 들고 있기` → `마른 연못` 의 `연못가 받침대에 물건 올려 두기`. 미래는 `손잡이`·`안쪽`·`출토 맥락` 을 조사하고 예: `광부들은 그릇으로 물을 날랐다`. 과거가 우물 `우물에서 물 뜨기` ↔ 마른 연못 `지금 칸에 물 붓기` 를 두 번 → 부표가 떠 문양이 드러남.
   - 물 거르기(F): 과거가 `막힌 수로` 에서 `수로의 흙탕물을 구멍 난 면으로 붓기` → `수로 옆 받침대에 물건 올려 두기`. 미래는 `구멍 난 면`·`안쪽`·`출토 맥락` 을 조사하고 예: `광부들은 그릇으로 흙탕물을 걸렀다`. 과거가 `그릇으로 물 거르기` 로 막힌 수로를 거름 → 문양.
   - 마지막 신호: `신호대` 에서 2장에서 고착한 청동판으로 — `◎ 청동판을 울려 {동쪽|서쪽|북쪽} 기둥으로 마지막 신호 내기`(공명) 또는 `◇ 청동판으로 빛을 던져 … 기둥으로 마지막 신호 내기`(반사). 드러난 문양과 같은 기둥을 고른다. 도록의 사건 문장은 과거형으로 남는다(`청동판을 신호대에 매달아 울렸다(…)` / `청동판으로 노을빛을 던졌다(…)`).
7. **도록**이 열린다 → `⎙ 인쇄` · `⇩ HTML로 저장` · `⇩ JSON으로 저장`. 저장 단추는 브라우저에 다운로드를 요청하고 `다운로드를 요청했습니다. 브라우저의 다운로드 목록을 확인하세요.` 를 보인다 — 앱은 파일이 실제로 생겼는지 확인하지 않으므로, 파일(`cage-catalog-<방 코드>.html`·`.json`)은 브라우저의 다운로드 목록에서 확인한다. 전시품마다 고정된 증거·승인 문장·사용 시설·아이의 일기 한 줄이 있고, 마지막 면에 실제로 쓴 경로(예: `어둠 담기 → 공명 → 물 옮기기`)가 실린다.

8개 경로 전체의 대본(문장·칸·실수·되감기)은 `scripts/lib/routes.ts` 에 있고 `npm run replay` 가 실제 서버로 재생한다(결과: [`docs/REPLAY.md`](docs/REPLAY.md)).

### 1인 연습 (공개 튜토리얼)

로비의 `⇄ 1인 연습 시작` 은 **갱도 한 장**만 혼자 해 보는 연습 방이다.

- 위쪽 **연습 안내**(`✎ 연습 안내`)가 지금 할 일, 지금 조작할 좌석(예: `과거 · 광부 차례`), 왜 그렇게 하는지(규칙 한 줄), 상황별 요령(바깥 흔적만 있음·먼지 ⟳ 재조사·기각·낡은 심사서·새장 가득 참 등)과 10단계 체크리스트(`✓` 끝남 / `▶` 지금 / `○` 남음)를 보여 준다. 가로·세로 모두 넉넉한 화면(900px 이상)에서만 모두 펼치고, 그보다 낮거나 좁은 화면(휴대폰 가로·태블릿 가로·휴대폰 세로)에서는 좌석 차례·바꾸기 단추·할 일·주의만 보이고 '왜 · 요령 · 단계 목록' 은 접어 둔다(펼치기 단추로 연다).
- 좌석 교대는 안내 안의 `과거 좌석으로 바꾸기`/`미래 좌석으로 바꾸기` 버튼이나 위쪽 막대의 `⌂ 과거`·`⌕ 미래` 로 한다.
- 연습에서만 한 기기가 두 좌석 화면을 함께 본다. 본편 2인 방은 정보 분리를 그대로 유지한다 — 서버가 좌석별로 투영한 뷰만 보내고, 두 좌석 키를 한꺼번에 받는 옵션(`claimAll`)은 연습 방에서만 허용된다.
- 1장 관문을 넘으면 바로 `연습 도록` 으로 끝난다.

## 테스트

```bash
npm test                          # 전체 vitest: 단위·통합·인수(C1~C5)·회귀·리플레이
npm run typecheck                 # TypeScript 타입 검사(tsc --noEmit) — packages·apps·test·scripts·e2e/**/*.ts 전체
npx vitest run test/acceptance    # 인수 테스트 C1~C5만 (실제 서버 port 0 + :memory: SQLite + WebSocket)
npx vitest run test/regression    # 3~8차 회귀(적대 검토 결함 재현·파서 사례 영향 불변식·E2E 하네스 집계·판정·측정 시점 — 실제 서버 + WebSocket 두 좌석·엔진 체인 포함)
npm run replay                    # 8개 경로 전수 무모델 리플레이 (실제 서버 + WebSocket, 같은 시드로 2회 → 도록 해시 비교)
npm run -s replay -- --json       # 같은 결과를 JSON 으로(-s: npm 머리말을 빼서 stdout 이 순수 JSON)
npm run replay -- --write-doc     # docs/REPLAY.md 다시 생성
npm run replay -- --routes ADE --seed 3   # 한 경로만(경로 i 의 시드 = --seed + i)
npm run -s replay -- --routes ACE --once  # 한 경로를 1회만 — 마지막 줄 '결과: 통과 (1/1 경로) — 전체 8개 중 ACE만 재생(--routes)'
npm run e2e                       # 브라우저 E2E·모바일 에뮬레이션 S1~S7 (Playwright Chromium — 아래)
npm run e2e:webkit                # 같은 S1~S7 을 Playwright WebKit 으로(= npm run e2e -- --engine webkit, 결과 e2e/out/webkit/ — 준비는 아래)
```

**검수 상태 — 8차 코드 커밋 `{{CODE8}}`** (정본: [`docs/QA.md`](docs/QA.md) '검수 상태 한눈 표'. 건너뛰거나 실행하지 못한 것은 통과로 세지 않는다):

| 구분 | 상태 | 결과 · 실행 출처(2026-12-02 UTC, 8차 최종 재검증 verify8c) |
|---|---|---|
| C1~C5 자동 인수 검증 | ✓ 통과 | `npx vitest run test/acceptance` 5파일 29개 — 단독 1회(14:28:12), 전체 실행(14:27:34) 안에서도 통과 |
| 전체 자동 테스트 · 타입 검사 · 빌드 · 8경로 리플레이 | ✓ 통과 | vitest 57파일 2107개, tsc 오류 0, 빌드 87모듈, 리플레이 8/8 · 시드·명령 수·해시가 `docs/REPLAY.md` 와 같음(14:27~14:28) |
| 브라우저 E2E — Chromium 에뮬레이션 | ◐ 실패 0 · 기본 실행 시나리오 '통과' 0/7(모두 `pass-skip` — 에뮬레이션) | 기본 헤드리스 셸: 단계 151/151, error 점검 284/284, 건너뜀 10(모두 비핵심 `[FAV-1]` 404 — 실행 시작 탐침이 판정 불가로 봄, 통과로 세지 않음, 핵심 흐름 0), 종료 코드 0(14:29~14:31) — `e2e/runs/20261202T1429Z-chromium-final8c/`. 전체 Chrome 실행 파일로 돌린 1회는 탐침이 판정 가능으로 보아 **7/7** · 294/294 · 건너뜀 0(14:39~14:41) — `e2e/runs/20261202T1439Z-chromium-final8c-fullchrome/` |
| 브라우저 E2E — Playwright WebKit | ◐ **실행함(실기기 아님)** — 실패 0, 시나리오 '통과' 0/7(같은 `[FAV-1]` 건너뜀 때문에 모두 `pass-skip`) | 리눅스 헤드리스 WebKit 26.6. 2회(14:32~14:35 · 14:35~14:39) 모두 단계 151/151 · error 284/284 · 건너뜀 10 · 종료 코드 0 — `e2e/runs/20261202T1432Z-webkit-final8c/` · `e2e/runs/20261202T1435Z-webkit-final8c-2/`. 8차에 찾은 제품 결함 3종(WebKit 2 · Chromium 회전 앵커링 1)은 고쳤고, 앞선 실행의 간헐 실패는 하네스 측정 시점으로 분류해 고쳤다 — [`docs/QA.md`](docs/QA.md) §12.10 |
| 실기기 — Android Chrome · iPad Safari | ○ 미검증 | 기기 없음 — 사전 점검 [`docs/PLAYTEST.md`](docs/PLAYTEST.md#14-참가자-받기-전-기기-사전-점검) §1.4, 점검표 §8(빈 칸). Playwright WebKit 결과로 iPad Safari 를 대신하지 않는다 |
| C6 사람 대상 재미·균형 | — 미실시 | 참가자 없음 — 결과를 만들지 않았다. [`docs/PLAYTEST.md`](docs/PLAYTEST.md) 절차·기록지(빈 칸) |

남은 미검증 항목(실기기·실제 인쇄 미리보기·기기의 실제 파일 생성·실기기 한글 입력기·C6·두 엔진 기본 실행에서 건너뛴 `[FAV-1]`·회전 앵커링과 iPad 면 탭의 실기기 체감·S5 '다시 심사 받기' 버튼이 화면 밖에 남는 미분류 관찰)은 [`docs/QA.md`](docs/QA.md) 상태 표 아래 '남은 미검증 항목'에 모았다. 마지막 적대 검토(review8b·review8c)가 찾은 하네스 빈틈 — `[D7-NO-DRAG]` 무효 대조의 엄격 통과, 같은 페이지 대조가 blur 뒤에도 남는 끌림을 같이 겪는 헛통과, `[FAV-1]` 판정 가능 여부를 실행 파일 이름으로 정함 — 은 모두 고쳤다(d7ctl·patch8c·favcap — [`docs/QA.md`](docs/QA.md) §12.10.5).

8차 최종 재검증(verify8c, 2026-12-02 14:27:12~14:43:35 UTC, Linux x64 · Node v22.23.5 — `{{CODE8}}` 로 커밋할 작업 트리: HEAD `2a19d30` + 미커밋 하네스·테스트 6파일, 코드·하네스·테스트·문서 23파일의 sha256 이 시작·실행 뒤·끝에 같음). 8차는 도록 저장 안내 문구, WebKit 에서 찾은 클라이언트 결함 2건, Chromium 회전 앵커링 결함 1건(`apps/client/src/screens/past/useMedia.ts` `MediaHub`), E2E 하네스 판정(`[D7-NO-DRAG]` 대칭 판정·무효 대조 재시도와 판정 불가·새 컨텍스트 대조, `[FAV-1]` 판정 가능 여부를 실행 시작 탐침으로·0건 증거 범위, 렌더링 프레임 뒤 측정), 테스트 6파일, 실행 보고서 폴더 `e2e/runs/` 만 바꿨다 — 규칙·파서·사전·방 서버·리플레이 소스와 `package.json`·`package-lock.json` 은 그대로다:

| 명령 | 결과 |
|---|---|
| `npm run typecheck`(`npx tsc --noEmit -p tsconfig.json`) | 오류 0. 검사 범위는 `tsconfig.json` `include` — `packages/*/src`·`packages/*/test`·`apps/*/src`·`apps/*/test`·`test`·`scripts/**/*.ts`·`apps/client/vite.config.ts`·`vitest.config.ts`·`e2e/**/*.ts`, node_modules 밖 174파일(14:27:20) |
| `npm test` | 57파일 2107개 통과, 실패 0 (30.01초, 14:27:34 — 7차 51파일 2004개에 `apps/client/test/catalog-download.test.ts` 9 · `apps/client/test/webkit-defects.test.ts` 7 · `apps/client/test/media-hub.test.ts` 7 · `test/regression/wave8.e2e-harness.test.ts` 43 · `test/regression/wave8.e2e-frames.test.ts` 8 · `test/regression/wave8.e2e-fav.test.ts` 29 가 늘어남) |
| `npx vitest run test/acceptance` | 5파일 29개 — C1 3 · C2 3 · C3 4 · C4 7 · C5 12 |
| `npx vitest run test/regression` | 11파일 585개(7차 8파일 505개 + `wave8.e2e-harness` 43 · `wave8.e2e-frames` 8 · `wave8.e2e-fav` 29) — 위 `npm test` 전체 실행에서 모두 통과(이 명령만 따로 돌리지는 않았다) |
| `npm run replay` | 8/8 경로 통과, 단언 2202개, 도록 해시 2회 8/8 일치 · 경로별 모두 다름(`--json` 의 시드·명령 수·해시가 `docs/REPLAY.md` 와 같음 — 불일치 0), 정보 분리 위반 0(14:28:27~14:28:36) |
| `npm run build` | 성공 (87모듈, JS 211.42 kB / gzip 81.54 kB, CSS 60.14 kB, 14:28:21) |
| `npm run e2e -- --ports 9241-9249` | 실패 0, 단계 151/151, error 점검 284/284, 건너뜀 10(`[FAV-1]`), 종료 코드 0 — 시나리오 '통과' 0/7(`pass-skip`, 아래) |
| 같은 명령 + `E2E_CHROMIUM_PATH=<전체 Chrome 실행 파일>` | 7/7 통과, 151/151, 294/294, 건너뜀 0, 종료 코드 0 — `[FAV-1]` 404 까지 판정 |
| `npm run e2e -- --ports 9241-9249 --engine webkit` | 2회 모두 실패 0, 151/151, 284/284, 건너뜀 10, 종료 코드 0 — 시나리오 '통과' 0/7(`pass-skip`) |

8차 보강 중간 재검증(verify8b, 11:59~12:11 UTC — 하네스 판정 보강 전 트리)도 vitest 56파일 2054개, 기본 E2E 세 실행 151/151 · 284/284 · 건너뜀 10 으로 숫자가 같았다(그때 하네스는 `[FAV-1]` 판정 가능 여부를 실행 파일 경로 이름으로 정하고 `[D7-NO-DRAG]` 무효 대조를 엄격 조건으로 닫았다). 8차 중간 재검증(verify8, 09:12~09:32 UTC — 위 수정 일부가 들어가기 전 트리)의 숫자는 vitest 53파일 2020개, Chromium 7/7 · 294/294(헤드리스 셸이 판정할 수 없는 `[FAV-1]` 10건을 통과로 셈), WebKit 282/284 → 재실행 284/284 였다([`docs/QA.md`](docs/QA.md) §3). 시드 9~400 스윕은 8차에도 돌리지 않았다(`packages` 변경 0 — 6차 하네스·팀장 스윕에서 시드 1~400 전부 통과). `npm start`·`npm run dev` 는 3차 문서 작업 때 확인했다(`/healthz` 200 `ok`, `/` 200 HTML, `/ws` 426, 보안 헤더 3종, Vite 프록시 `/ws` 로 방 만들기·입장) — 4차~8차에는 서버 코드가 바뀌지 않아 다시 돌리지 않았다. 7차 코드 커밋 `83972a1`(이전 기준)의 숫자는 vitest 51파일 2004개, Chromium E2E 151/151 · 292/292, WebKit 환경 준비 실패(종료 코드 3)였다. 7차까지의 숫자와 검수 ID별 기록은 [`docs/QA.md`](docs/QA.md) §3.

### 브라우저 E2E (`npm run e2e`)

`node e2e/run.mjs` 가 **스스로** 전용 빌드(`e2e/out/dist`, `apps/client/dist` 는 건드리지 않음) → 방 서버(포트 범위 중 빈 곳 — 기본 8811~8819, `:memory:`) → 시나리오 S1~S7 → 서버 종료 → 보고서(`e2e/out/report.json`, 스크린숏 `e2e/out/screens/`) 순으로 돈다. 따로 빌드할 필요가 없다. 브라우저 엔진은 `--engine chromium`(기본) 또는 `--engine webkit`(= `npm run e2e:webkit`, 결과는 `e2e/out/webkit/` — Chromium 결과를 덮지 않음)으로 고른다.

**Playwright 준비**: 이 저장소는 `playwright` 를 `package.json` 에 넣지 않는다(브라우저 내려받기·설치 크기 때문). 없으면 한국어 안내를 내고 **종료 코드 2** 로 끝난다. 다음 중 하나를 고른다.

```bash
npm i -D playwright@1.63.0 && npx playwright install chromium   # 저장소에 설치 (1.63.0 = 결과를 낸 판)
NODE_PATH="$(npm root -g)" npm run e2e                          # 전역에 이미 설치된 playwright 를 쓸 때
PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers npm run e2e           # 브라우저가 이미 다른 폴더에 있을 때(내려받지 않음)
E2E_CHROMIUM_PATH=/경로/chrome npm run e2e                      # chrome 실행 파일을 직접 지정
PLAYWRIGHT_BROWSERS_PATH=/opt/pw-webkit node "$(npm root -g)/playwright/cli.js" install webkit   # WebKit — 하네스가 쓰는 같은 패키지의 cli.js 로
NODE_PATH="$(npm root -g)" PLAYWRIGHT_BROWSERS_PATH=/opt/pw-webkit npm run e2e -- --engine webkit   # 받은 폴더와 같은 경로로 실행
```

종료 코드: 0 모두 통과 · 1 시나리오 실패(또는 빌드·서버 실패·빈 포트 없음) · 2 환경 준비 안 됨(playwright·Chromium 없음, 알 수 없는 엔진) · 3 고른 엔진(예: webkit)의 실행 파일이 없거나 띄우지 못함 — 시나리오 모두 미실행, 통과 아님 · 4 실패는 없지만 핵심 흐름 점검(`[F1-…]`~`[F6-…]`·`[D7-…]`)이 건너뜀 — 통과 아님. 그 밖의 옵션(`--engine`, `--out <폴더>`, `--skip-build`, `--only S1,S7`, `--dist <폴더>`, `--ports 8831-8839`(또는 `E2E_PORTS`, 기본 8811-8819), `--quiet`, `--help`, 환경 변수 `E2E_ENGINE`·`E2E_WEBKIT_PATH`), WebKit 이 있는 기계에서 돌리는 절차와 결과 표는 [`docs/E2E.md`](docs/E2E.md) §1·§3.

WebKit 은 브라우저만 받아서는 안 된다 — 하네스가 불러올 **Playwright 패키지**(위 전역 설치 등)와 그 패키지의 `cli.js` 로 받은 **WebKit 브라우저**가 둘 다 있어야 하고, 실행할 때 `NODE_PATH`·`PLAYWRIGHT_BROWSERS_PATH` 를 설치 때와 같게 준다. 리눅스는 `node "$(npm root -g)/playwright/cli.js" install-deps webkit`(root)도 필요하다. 8차에 실제로 성공한 순서는 [`docs/E2E.md`](docs/E2E.md#webkit-이-있는-기계에서-돌리기-사람에게-넘기는-절차) §1.

마지막 결과(8차 최종 재검증 verify8c, 2026-12-02 UTC, Playwright 1.63.0, `--ports 9241-9249`, 네 실행을 차례로): **Chromium**(158.0.8127.36 헤드리스 셸, 14:29:14~14:31:07) 실패 0, 단계 151/151, error 점검 284/284, warn 0건(관찰 5), 건너뜀 10, 셀렉터 대체 0번, 종료 코드 0. **Playwright WebKit**(26.6, 리눅스 헤드리스, 14:32:06~14:35:31 · 14:35:40~14:39:07) 두 번 모두 같은 숫자 · 종료 코드 0. 건너뜀 10건은 모두 비핵심 `[FAV-1] /favicon.ico 404 없음`(시나리오마다 1, S4 는 프로필마다)이다 — 하네스가 실행을 시작할 때 아이콘 링크 없는 작은 페이지를 열어 `/favicon.ico` 요청과 404 감지를 실제로 세는데(실행 시작 탐침), 헤드리스 셸 Chromium·WebKit 은 0건이라 판정할 수 없으므로 세 실행 모두 시나리오 '통과'를 0/7(`pass-skip`)로 센다. 같은 트리를 **전체 Chrome 실행 파일**(`E2E_CHROMIUM_PATH`, 14:39:12~14:41:05)로 돌리면 탐침이 1건 · 1건이라 `[FAV-1]` 까지 점검해 7/7 · 294/294 · 건너뜀 0 · 종료 코드 0 이다(10건 가운데 0건이 증거인 것은 방 서버 주소를 처음 연 S1 past 1건 — 나머지는 브라우저의 파비콘 실패 캐시라 점검 이름에 '이 시나리오만의 증거 아님'이 붙는다). 8차 중간까지 기본 Chromium 은 판정할 수 없는 그 10건을 통과로 세어 7/7 · 294/294 였다. 8차에는 회전 때 초점이 있으면 Chromium 이 읽던 자리를 그 조작 쪽으로 옮기던 결함을 고쳤고, `[D7-NO-DRAG]` 은 이제 초점 없는 대조 회전 두 가지(같은 페이지, 새 브라우저 컨텍스트)와 모든 단계를 비교한다 — 대조를 끝내 맞추지 못하면 통과가 아니라 판정 불가(핵심 흐름 건너뜀, 종료 코드 4)다. 최종 실행은 두 엔진 모두 두 대조와 차 0. WebKit 의 간헐 실패 2종은 하네스가 렌더링 갱신 전에 잰 것으로 확인해 측정을 프레임 뒤로 옮겼다(조건은 그대로). 실행별 보고서는 `e2e/runs/`(규칙 `e2e/runs/README.md`), 실패 분류는 [`docs/QA.md`](docs/QA.md) §12.10. Chromium 결과는 **에뮬레이션**(Pixel 7·iPad gen 7 세로/가로, Galaxy S8 360×740, iPhone 13 크기 390×844, 데스크톱)이고 Playwright WebKit 결과도 iPad Safari 실기기 결과가 아니다 — 실기기는 미검증이다. 7차까지의 결과는 [`docs/E2E.md`](docs/E2E.md)·[`docs/QA.md`](docs/QA.md) §11.

검수 ID별 실행 환경·입력·관측 결과는 [`docs/QA.md`](docs/QA.md), 사람 대상 재미·균형 검증(C6)과 실기기 점검 인계는 [`docs/PLAYTEST.md`](docs/PLAYTEST.md).

## 사람 인계

8차 코드 커밋 `{{CODE8}}` 이 **C6 투입 기준**이다(도록 저장 안내, WebKit 결함 2건과 Chromium 회전 앵커링 결함 수정이 들어 있음) — 자동 검증(C1~C5·전체 테스트·리플레이)은 통과, 브라우저 E2E 는 Chromium 에뮬레이션·Playwright WebKit 기본 실행 모두 실패 0 이지만 시나리오 '통과'는 0/7(비핵심 `[FAV-1]` 건너뜀 때문 — 전체 Chrome 실행 파일로는 7/7)이고 Playwright WebKit 은 실기기가 아니며, 실기기(Android Chrome·iPad Safari)는 미검증, C6 는 미실시다. 재미·균형 판단은 실제 플레이 기록을 받은 뒤에 한다. WebKit 자동화와 별개로 아래 순서로 바로 시작할 수 있다. 자세한 내용은 모두 [`docs/PLAYTEST.md`](docs/PLAYTEST.md) 에 있고, 여기서는 순서와 위치만 적는다.

| 순서 | 할 일 | 어디에 |
|---|---|---|
| 1 | 기준 커밋 맞추기 — 브랜치 끝을 받고(`git checkout claude/claude-code-final-impl-p5clif && git pull`) `git diff --quiet {{CODE8}} -- apps packages scripts e2e test package.json package-lock.json` 가 종료 코드 0(기준 코드와 같음)인지, `git status --short` 가 비었는지 확인한 뒤 `git log -1 --oneline` 한 줄을 기록지에 적는다. 7차 코드 커밋 `83972a1` 은 이전 기준이라 쓰지 않는다 | [`docs/PLAYTEST.md`](docs/PLAYTEST.md#인계-상태) '인계 상태' · §1.1 |
| 2 | 서버 실행과 같은 네트워크 접속 — `npm install && npm run build && npm start`, 출력되는 **같은 와이파이 주소**(`http://<이 컴퓨터 IP>:<포트>`)를 두 기기 브라우저로 연다 | 위 [실행](#실행), 방화벽·손님망 대처는 [`docs/PLAYTEST.md`](docs/PLAYTEST.md#11-기준-빌드와-같은-네트워크-접속) §1.1 |
| 3 | 기기 고르기 — 참가자마다 한 대(가능하면 Android Chrome 1 · iPad Safari 1). **Android·iPad 가 모두 없으면 Chrome 두 기기**로 첫 관찰을 해도 된다 — 실제로 쓴 기기 모델·OS 판·브라우저 판만 적고, Safari·쓰지 않은 실기기는 미검증으로 둔다 | [`docs/PLAYTEST.md`](docs/PLAYTEST.md#12-사람과-기기) §1.2 |
| 4 | **참가자 받기 전 실기기 사전 점검**(참가자 없이, 실제 쓸 두 기기로) — 방 입장 · 한글 입력·심사 · 두 좌석 진행 · 회전 · 재접속 · 도록 다운로드(P1~P6). 시간이 되면 8차 수정의 실기기 체감도 본다 — 회전 뒤 읽던 자리에서 얼마나 떨어졌나(Android Chrome, §8.3 9-5), 부위 조사 직후 면 버튼 탭이 한 번에 먹는가(iPad, §8.3 18). 진행을 막는 문제는 재현 절차를 적어 개발에 넘기고, 고쳐진 커밋이 나올 때까지 그 기기로 C6 를 시작하지 않는다 | [`docs/PLAYTEST.md`](docs/PLAYTEST.md#14-참가자-받기-전-기기-사전-점검) §1.4 · 자세한 점검 §8 |
| 5 | C6 두 회차 — 실제 두 사람이 **같은 무대화 조건**(서로의 화면을 보지 않고 퍼즐 답을 말로 전하지 않음)에서 역할을 바꿔 두 회차. 로비 소개문의 '말로 맞춰 보는 것은 자유.'는 일반 플레이 조건이고 무대화는 이번 실험 조건이다(별도 게임 모드 없음 — 무대화 결과만으로 일반 플레이 경험 전체를 평가하지 않음). 진행자는 정답이나 다른 해석을 유도하지 않는다. 35분은 운영상 관찰 시간 상한일 뿐 적정 플레이 시간·합격 기준이 아니다 | [`docs/PLAYTEST.md`](docs/PLAYTEST.md) §2~§5(진행 표·진행자 지침·관찰 기록지·사후 질문) |
| 6 | 첫 한 쌍 기록 — 종료 조건은 두 회차 관찰과 두 사람 각자의 사후 발언 확보. 이를 **'사례 1 — 재미·균형 판단 보류'**로 기록하고 역할 교대에 따른 학습 효과와 기기 차이를 함께 남긴다 | [`docs/PLAYTEST.md`](docs/PLAYTEST.md#61-사례-기록-쌍마다-한-벌) §6.1 · §6 판정 원칙 |
| 7 | 기록 위치 — C6: `docs/playtest/C6-<YYYYMMDD>-쌍<n>.md`, 실기기·사전 점검: `docs/playtest/device-<YYYYMMDD>-<기기>.md`. 녹화·사진·도록 파일은 저장소 밖. 참가자가 없으면 결과를 만들지 않고 빈 기록지 그대로 둔다 | [`docs/PLAYTEST.md`](docs/PLAYTEST.md#13-기록-위치) §1.3 |
| (선택) | Playwright WebKit 다시 돌리기(WebKit 을 받을 수 있는 기계에서) — 결과는 iPad Safari 실기기와 따로 적는다 | [`docs/E2E.md`](docs/E2E.md#webkit-이-있는-기계에서-돌리기-사람에게-넘기는-절차) §1 'WebKit 이 있는 기계에서 돌리기' |

남은 미검증 항목은 [`docs/QA.md`](docs/QA.md) 상태 표 아래 '남은 미검증 항목' — 그중 S5 '다시 심사 받기' 버튼이 화면 밖에 남는 관찰은 결함으로 단정하지 않은 미분류 관찰이라, 외장 키보드로 심사를 받아 볼 때 그 버튼이 보이는지 봐 두면 된다([`docs/PLAYTEST.md`](docs/PLAYTEST.md) §8.3 12). 운영 원칙(8차 지시): 8차 작업 뒤에는(지금부터) 실제 관찰 기록이나 재현된 결함이 들어올 때까지 표현 사전 확대와 추가 검수 차수를 시작하지 않는다.

## 구조

```
packages/room-core   게임 무관 방 계약: 프로토콜, 어댑터 인터페이스, RoomService(생성·입장·복귀·명령 중복 방지·입장 멱등), Memory/SQLite 저장소
packages/game-cage   이 게임의 규칙 어댑터(순수·결정론): 계약 타입(contract.ts), 공유 규칙표(content), 한국어 표현 사전·파서, 심사, 엔진, 역할별 뷰
apps/server          Node HTTP + WebSocket 방 서버 (node:sqlite), 클라이언트 정적 제공, /healthz
apps/client          Preact + TypeScript (Vite) 클라이언트 — 로비·과거·미래·도록 화면, 연습 안내(tutorial/), RoomClient(net/)
scripts              개발 모드(dev.mjs), 8경로 리플레이(replay.ts, lib/)
test                 인수 테스트(acceptance: C1~C5), 회귀(regression: 3~8차 적대 검토 결함·파서 사례 영향 불변식·E2E 하네스 집계·판정·측정 시점), 리플레이 테스트(replay)
e2e                  브라우저 E2E (Playwright, S1~S7 — Chromium·WebKit), runs/ 실행별 보고서(8차부터, 덮어쓰지 않음)
docs                 DESIGN(규칙·상태 명세) · QA(검수 기록) · REPLAY · E2E · PLAYTEST
```

### 방 서버 계약 요약

자세한 내용은 [`docs/DESIGN.md`](docs/DESIGN.md) §15·§16 과 `packages/room-core/src/protocol.ts`.

- 클라이언트 → 서버: `create`, `join`, `resume`, `cmd`, `ping`. 서버 → 클라이언트: `created`, `joined`, `receipt`, `view`, `presence`, `error`, `pong`.
- 입장 결과 `{gameId, roomId, roomCode, seatId, reconnectKey, version, view}`. 복귀(`resume`)는 서버가 발급한 좌석 재접속 키(32바이트 hex, 서버에는 sha256 만 저장)로 하고, 같은 좌석의 최신 역할별 뷰를 돌려준다. 방 코드는 좌석 소유권이 아니다(이미 앉은 좌석은 `seat_taken`).
- 명령 봉투 `{gameId, roomId, commandId, expectedVersion, type, payload}`. 발신 좌석은 접속 세션으로 확인한다.
- 같은 좌석의 같은 `commandId` 재전송 → 처음 영수증(`duplicate: true`, 버전 검사보다 먼저). 낡은 `expectedVersion` → `stale` + 그 좌석의 최신 뷰.
- 승인 변경은 상태·버전·영수증을 한 트랜잭션으로 한 번만 커밋하고, 좌석별로 투영한 뷰만 발행한다(숨은 정보를 내려보낸 뒤 가리지 않는다). 영수증(사건 문장 포함)은 보낸 좌석에만 간다.
- 게임별 네임스페이스(`gameId`) 분리. 다른 게임은 같은 `GameAdapter` 인터페이스로 등록한다.
- **입장·생성 멱등(`claimNonce`)**: `join`/`create` 에 선택 필드 `claimNonce`(소문자 hex 32~128자, 클라이언트는 32바이트 난수)를 싣는다. 응답이 유실되어도 같은 nonce 로 다시 보내면 처음 점유(생성) 후 10분 안에는 같은 좌석의 새 재접속 키(이전 키 무효)나 같은 방을 돌려받는다. nonce 가 없거나 다르면 예전처럼 `seat_taken`. 서버는 해시만 저장하고 어떤 응답에도 되돌려 주지 않는다. 클라이언트(`RoomClient`)는 응답 전에 끊기면 같은 nonce 로 한 번 자동 재시도한다. SQLite 스키마는 v2(이전 v1 DB 는 열 때 자동 이전, 되돌리기 불가).
- **방 코드 추측 제한**: 한 주소에서 없는 방 코드로 입장 실패가 60초 안에 30회에 이르면 그 창 동안 `join` 을 `rate_limited` 로 거절한다(`resume` 은 막지 않음).
- **보관 기한**: 방은 생성 후 14일에 만료(`room_expired`), 만료 뒤 7일 유예 후 정리된다.
- 서버 오류 코드: `bad_request`, `unknown_game`, `room_not_found`, `seat_unknown`, `seat_taken`, `bad_reconnect_key`, `not_joined`, `wrong_room`, `room_expired`, `rate_limited`, `internal`. 클라이언트(`RoomClient`) 쪽 코드: `disconnected`(응답 전에 연결이 끊김), `closed`(닫은 뒤·복구 불가), `connect_failed`, `bad_response`. 게임 규칙 거부 코드는 `packages/game-cage/src/contract.ts` 의 `RuleErrorCode`(`wrong_role`, `gate_locked`, `already_fixed` 등).
- 방이 사라진 오류(`room_not_found`·`room_expired`·`bad_reconnect_key`)로 복귀가 실패하면 클라이언트는 그 좌석의 저장된 표를 지우고 "방이 사라졌습니다 — 로비로 나가 새 방을 만드세요" 로 안내한다.
- 코드에서 서버 띄우기(테스트·리플레이가 쓰는 방식): `apps/server/src/server.ts` 의 `startServer(opts)` — `port`(0 이면 임의 포트), `host`, `dbPath`(기본 `:memory:`), `staticDir`, `adapters`(기본 `cageAdapter`), `quiet`, `store`, `heartbeatMs`(기본 30000), `guessLimit`(기본 `{max: 30, windowMs: 60000}`, `false` 면 끔), `serviceOptions`(`RoomServiceOptions`: `now`·`randomBytes`(시드·방 코드 재현)·`claimNonceTtlMs`(기본 600000)·`onInternalError`(서버 로그를 남긴 뒤 함께 호출)).
