# 기기·방향별 점검 매트릭스 (Android Chrome · iPad Safari · 데스크톱)

> 브리프 납품 조건 "Android Chrome 및 iPad Safari에서 세로/가로 레이아웃과 입력을 점검하며, 실기기·에뮬레이션·미검증 항목을 구분한다"의 기록.
> 이 환경에는 **실기기가 없고 브라우저 엔진은 Chromium 하나뿐**이다. 아래 '에뮬레이션' 결과는 모두 Playwright Chromium의 기기 프리셋(뷰포트·UA·`isMobile`·`hasTouch`)으로 얻은 것이며, **실기기 열은 전부 '미검증'(사람 검증 인계)**이다.

## 실행 환경

| 항목 | 값 |
|---|---|
| OS | Ubuntu 24.04.5 LTS (커널 6.18.44-fc-v880, x86_64, 4코어) |
| Node | v22.23.5 |
| Playwright | 1.63.0 (전역 설치, `createRequire`로 로드) |
| 브라우저 | Chromium 158.0.8127.36 headless — **WebKit·Firefox 미설치(설치하지 않음)** |
| 서버 | 실서버 `PORT=19120 HOST=127.0.0.1 DB_PATH=<임시 디렉터리> npx tsx apps/server/src/main.ts` (스크립트가 자식 프로세스 그룹으로 띄우고 끝나면 종료) |
| 클라이언트 | `npm run build` 결과 `apps/client/dist` (서버가 정적 파일 + `/ws` 제공) |
| 스크린샷 | `deviceScaleFactor: 1`, 전체 페이지 |
| 실기기 | 없음 |

## 실행 명령

```bash
cd /home/user/3 && node tests/e2e/full-round.mjs              # 3명 2판 완주, 실시간이라 약 6~7분
cd /home/user/3 && node tests/e2e/layouts.mjs                 # Pixel 7 가로·iPad 세로 새 컨텍스트 1판 + 재접속, 약 3~4분
cd /home/user/3 && node tests/e2e/layouts.mjs --no-build      # full-round와 동시에 돌릴 때 (포트 19121, 빌드 생략)
```

결과물: `artifacts/e2e/report.json`(full-round), `artifacts/e2e/layouts-report.json`(layouts), 스크린샷 `artifacts/e2e/<단계>-<기기>.png`, `artifacts/e2e/layout-<단계>-<기기>.png`. 실패 검사가 있으면 종료 코드 1.

## 쓰인 기기 프리셋

| 행 | 스크립트 | 프리셋·뷰포트 | 입력 방식 | 맡은 역할 |
|---|---|---|---|---|
| Android Chrome 세로 | full-round (주 기기) | `devices['Pixel 7']` 412×839, Android Chrome UA, isMobile·hasTouch | `locator.tap()`, 글자는 `keyboard.type` | 1판 배역 B, 2판 배심원 |
| Android Chrome 가로 | layouts (새 컨텍스트) + full-round (같은 페이지 회전) | `devices['Pixel 7 landscape']` 863×360 | tap | layouts 배심원 / full-round 1판 배역·2판 배심원 화면 회전 촬영 |
| iPad Safari 세로 | layouts (새 컨텍스트) + full-round (회전) | `devices['iPad (gen 7)']` 810×1080, iPad Safari UA — **엔진은 Chromium** | tap | layouts 배역 B / full-round 1판 배심원·2판 배역 화면 회전 촬영 |
| iPad Safari 가로 | full-round (주 기기) | `devices['iPad (gen 7) landscape']` 1080×810 — **엔진은 Chromium** | tap | 1판 배심원, 2판 배역 B(첫 발언) |
| 데스크톱 | full-round (방장) + layouts (방장) | 1280×800 | full-round: **키보드만**(Tab/Shift+Tab/Enter/Space/화살표, 마우스 없음) · layouts: 마우스 | 1판 배역 A(첫 발언), 2판 배역 A, 방장 |

'회전'은 같은 페이지에서 `setViewportSize`로 뷰포트를 바꿔 다시 그린 것(회전 이벤트·`screen.orientation`은 흉내 내지 않음).

## 1. 에뮬레이션 결과 (자동 검사)

값: **에뮬레이션(Chromium, 통과)** / **에뮬레이션(Chromium, 문제)** / **미검증**(어느 환경에서도 시험하지 않음) / 해당 없음.

| 기기·방향 | 레이아웃 | 터치 입력 | 한글 IME | 키보드 조작 | 재접속 |
|---|---|---|---|---|---|
| Android Chrome 세로 | 에뮬레이션(Chromium, 문제) — 가로 넘침 0·터치 대상 ≥ 44px·줄 겹침 0은 통과. 단 공방 작성기 [제출]·발췌 [봉인] 버튼이 첫 화면 밖(F1) | 에뮬레이션(Chromium, 통과) | 에뮬레이션(Chromium, 통과) — E4-5 | 미검증 (외장 키보드) | 에뮬레이션(Chromium, 통과) — C1 새로고침, LY2 좌석 넘겨받기의 새 기기 |
| Android Chrome 가로 | 에뮬레이션(Chromium, 문제) — 넘침 0·대상 ≥ 44px 통과. 회전 후 원문 상자가 최신 줄을 따라가지 않음(F2), 자유 입력칸 안내 문구 잘림(F4) | 에뮬레이션(Chromium, 통과) — layouts 배심 투표·봉인 대기·[이 기기에서 다시 이어서 하기] tap | 미검증 | 미검증 | 에뮬레이션(Chromium, 통과) — LY2·LY3 (세션 복사로 다른 기기가 넘겨받음 → 원래 기기 되찾기) |
| iPad Safari 세로 (Chromium 흉내) | 에뮬레이션(Chromium, 통과) | 에뮬레이션(Chromium, 통과) — layouts 배역 B 답 제출·발췌 선택·봉인 | 미검증 | 미검증 | 에뮬레이션(Chromium, 통과) — LY5 공방 중 새로고침 |
| iPad Safari 가로 (Chromium 흉내) | 에뮬레이션(Chromium, 문제) — 넘침 0·대상 ≥ 44px 통과. 배심 [투표 제출] 버튼이 첫 화면 밖(F1, 경미) | 에뮬레이션(Chromium, 통과) — 튜토리얼·배심 투표·사과표 변경·2판 배역 | 에뮬레이션(Chromium, 통과) — E4-6 | 미검증 (Magic Keyboard 등) | 미검증 |
| 데스크톱 1280×800 | 에뮬레이션(Chromium, 통과) | 해당 없음 | 에뮬레이션(Chromium, 통과) — E4-1~E4-4 | 에뮬레이션(Chromium, 통과) — K1~K5, 방 만들기부터 종료까지 키보드만 | 에뮬레이션(Chromium, 통과) — LY6 방장 공개 단계 새로고침 |

### 근거 (검사 ID → `report.json` / `layouts-report.json`의 `checks`)

- **레이아웃**: 단계마다 스크린샷 + `scrollWidth ≤ innerWidth + 1`(Q2·LQ2), 모바일 터치 대상 ≥ 44px(Q3·LQ3), 원문 줄 겹침 없음(Q4·LQ4). full-round는 홈·로비·브리핑·튜토리얼·공방(3시점)·발췌·배심·공개·사과표 변경·2판 브리핑/공방/배심/공개·종료를 세 기기 + 회전 두 방향으로 촬영.
- **터치 입력**: 닉네임·방 코드 입력(소문자 → 자동 대문자, L2), 튜토리얼 [다음], [준비 완료], 선서 답 제출(D8), 질문 카드 선택·제출(D11), 발췌 시작 줄 선택·봉인 대화상자(X1·X2), 배심 투표(J2), ‘↳’ 연결 버튼(V1-5), 사과표 변경(V6) — 모두 `tap()`.
- **한글 IME**: CDP `Input.imeSetComposition`으로 조합 상태를 만든 뒤 Enter → `submitTurn`이 나가지 않고 줄 수 그대로(E4-2·E4-5·E4-6) → `Input.insertText`로 확정 → 글자 수 표시가 서버와 같은 기준(15/15 등) → 제출하면 그대로 커밋(E4-4·E4-5-commit·E4-6-commit). 16자 입력 시 16/15 빨간 표시·제출 버튼 비활성·오류 문구(E4-1). 일반 한글 입력은 `keyboard.type`(글자마다 insertText).
- **키보드 조작(데스크톱)**: Tab으로 [방 만들기]·[준비 완료]·[다음 사건]·[최종 결과 보기] 도달 + `:focus-visible` 테두리 확인(K1·K2·K4·K5), 연타 토글 Space, 질문 카드 Space/↓, 줄 2 종류 ←, 카드에서 Enter로 연타 제출(D5), 자유 줄 Enter 제출, 발췌 목록 ↓+Enter·봉인 대화상자 열리면 [봉인]에 포커스(K3)·Enter.
- **재접속**: 공방 중 Pixel 새로고침 → localStorage 세션으로 자동 resume, 같은 좌석·역할·원문, 다음 턴 정상 제출(C1·D10·D11). 세션 복사로 다른 컨텍스트가 같은 좌석 resume → 원래 기기 'replaced' 안내 → 되찾기(LY2·LY3). iPad 세로 배역 새로고침(LY5), 방장 새로고침 후 방장 버튼 유지(LY6).
- **동시성**: 두 배역이 같은 `expectedVersion`으로 동시에 봉인 → 한쪽 `stale` → 새 commandId로 자동 재시도 → 둘 다 `accepted`(X2). 재현을 위해 터치 기기 쪽 서버→페이지 메시지에 0.5초 지연을 넣었다(`routeWebSocket`).
- **정보 누출(브라우저 수준)**: 배심원 소켓이 공개 전에 받은 모든 프레임에 사실표 문장·`answersSeq`·`variantId`·`myQueue`·배역 원문 없음, 배심 카드 줄 필드는 seq·speaker·kind·text·sworn뿐(S1·S3). 배역 프레임에도 공개 전 `answersSeq`·`variantId` 없음(S2). 배심원 DOM에 사실표·질문 카드 요소 없음(B1-3·B2-3).

### 에뮬레이션에서 찾은 문제

| ID | 기기 | 내용 | 측정값 | 심각도 |
|---|---|---|---|---|
| F1 | Android 세로, iPad 가로(배심), 데스크톱(경계) | 공방 [제출] 버튼이 첫 화면 밖. 15초 턴마다 원문(위)과 작성기(아래)를 오가며 스크롤해야 한다. 발췌 [봉인]·배심 [투표 제출]도 첫 화면 밖 | Pixel 7 세로: 제출 버튼 top 1401px / 화면 839px, 봉인 버튼 top 1650px / 839px · iPad 가로 배심 제출 top 1202px / 810px · 데스크톱 제출 top 837px / 800px (`report.json` `metrics`) | 경미(UX) — 흐름은 막지 않음 |
| F2 | Android 가로(회전) | 공방 중 세로→가로로 돌리면 원문 상자 높이가 470→252px로 줄면서 스크롤 위치가 그대로 남아, 최신 줄이 상자 밖으로 밀린다. 이후 새 줄이 와도 "바닥 근처(160px 이내)일 때만 따라간다" 조건에 걸려 계속 따라가지 않고, 세로로 되돌려도 복구되지 않는다 | `observations` O1: 회전 전 보임 → 회전 직후·새 줄 뒤·세로 복귀 모두 안 보임 (scrollTop 45, scrollHeight 515→590, clientHeight 252) | 경미(UX) — 손으로 스크롤하면 보임 |
| F3 | 모든 터치 기기 | 공방 시작 3초 카운트다운 오버레이(`.lead-overlay`, `position: fixed; inset: 0; z-index: 50`, `pointer-events` 지정 없음)가 터치를 가로막아 첫 턴 초안을 카운트다운 동안 쓸 수 없다. 키보드는 오버레이와 무관하게 초안 작성 가능(D4) | `layouts-report.json` `observations` O2: iPad 세로 배역 B의 [연타] 토글 중앙 지점 최상위 요소 = `div.lead-overlay` | 참고 |
| F4 | Android 가로 | 자유 입력칸 안내 문구 '변명·도발·거짓말도 가능 (선서 아님)'이 잘림 | `06-debate-mid-pixel7-landscape.png` | 참고 |

## 2. 실기기 (사람 검증 인계)

이 환경에는 실기기가 없다. **아래 칸은 모두 '미검증'이며, 사람이 실기기로 확인해야 한다.**

| 기기·방향 | 레이아웃 | 터치 입력 | 한글 IME | 키보드 조작 | 재접속 |
|---|---|---|---|---|---|
| Android Chrome 세로 | 미검증 (인계) | 미검증 (인계) | 미검증 (인계) | 미검증 (인계) | 미검증 (인계) |
| Android Chrome 가로 | 미검증 (인계) | 미검증 (인계) | 미검증 (인계) | 미검증 (인계) | 미검증 (인계) |
| iPad Safari 세로 | 미검증 (인계) | 미검증 (인계) | 미검증 (인계) | 미검증 (인계) | 미검증 (인계) |
| iPad Safari 가로 | 미검증 (인계) | 미검증 (인계) | 미검증 (인계) | 미검증 (인계) | 미검증 (인계) |
| 데스크톱 (Chrome·Safari·Firefox 실브라우저) | 미검증 (인계) | 해당 없음 | 미검증 (인계) | 미검증 (인계) | 미검증 (인계) |

### 실기기에서 꼭 볼 것 (에뮬레이션이 원리상 못 보는 부분)

1. **iPad Safari 한글 IME (WebKit)**: Safari는 조합을 확정하는 Enter에서 `compositionend`가 `keydown`보다 **먼저** 오고 `isComposing`이 false일 수 있다. 클라이언트는 `keyCode === 229`도 함께 막으므로 통과할 것으로 보이나, 확정 Enter에 줄이 전송되지 않는지·확정 직후 두 번째 Enter에만 전송되는지 직접 확인. 받침이 있는 글자('렸', '았')를 끝 글자로 둔 15자 입력에서 글자 수 표시가 15/15로 맞는지.
2. **Android Gboard·삼성 키보드**: 조합 중 거의 모든 키가 `keyCode 229`로 오고, 소프트 키보드의 [이동/전송] 키 동작이 키보드 앱마다 다르다. 조합 중 [전송] 키가 줄을 보내지 않는지, 자동 완성 제안 탭으로 글자가 들어갈 때 글자 수 표시가 맞는지.
3. **소프트 키보드가 화면을 가릴 때**: 자유 입력칸에 포커스하면 키보드가 아래 절반을 덮는다. F1과 겹쳐 [제출] 버튼·남은 시간이 가려지는지(iOS의 `visualViewport`, Android의 resize 방식 차이).
4. **실제 회전**: `orientationchange`와 주소창 접힘으로 뷰포트 높이가 바뀔 때 F2(원문 따라가기) 재현 여부, 레이아웃 깨짐.
5. **백그라운드·잠금 화면 복귀**: 휴대폰 화면을 끄거나 다른 앱으로 갔다 오면 소켓이 끊긴다. `visibilitychange` 복귀 즉시 재연결되는지, 공방 시계가 계속 흘렀는지, 60초 넘게 비운 배역의 판이 '미완료'로 닫히는지.
6. **Wi-Fi ↔ LTE 전환** 중 제출 → 같은 commandId 재전송으로 중복 없이 한 번만 커밋되는지.
7. **터치 대상 체감**: 44px 기준은 자동으로 확인했지만, 손가락으로 모드 알약·질문 카드·발췌 줄을 15초 안에 잘못 누르지 않는지.
8. **iPad + 외장 키보드(Magic Keyboard)**, **Android + 블루투스 키보드**로 Tab/Enter 조작.
9. **데스크톱 실브라우저**: Safari(WebKit)·Firefox에서 `<dialog>` 포커스 가두기, `:focus-visible` 테두리, `:has()` 선택자 스타일(모드 알약·라디오 알약 포커스 표시가 `:has(input:focus-visible)`에 의존).

## 3. 이번 실행 결과 요약 (2026-11-30, HEAD `008af5f` + 작업 트리 변경 기준)

| 스크립트 | 검사 | 스크린샷 | 소요 | 콘솔·페이지 오류 | 가로 넘침 |
|---|---|---|---|---|---|
| `node tests/e2e/full-round.mjs` | 87개 전부 통과 | 70장 (세 기기 + 회전 두 방향) | 381초 | 0 | 0 |
| `node tests/e2e/layouts.mjs --no-build` | 12개 전부 통과 | 30장 | 190초 | 0 | 0 |

- 완주 내용: 3명(데스크톱 키보드 방장 · Pixel 7 세로 터치 · iPad 가로 터치)이 2판 완주. 1판 '지갑과 설거지'(A=데스크톱, B=Pixel, 배심원=iPad), 2판 '단체 과제 파일'(A=데스크톱, B=iPad, 배심원=Pixel — 이전 배심원 iPad가 배역이 되고, SPEC 1.1 사람 기준 공정 규칙대로 1판에 먼저 말하지 않은 iPad가 첫 발언), 두 판 모두 순위 반영, 종료 순위표(동점 공동 1위 표시 포함)가 판 점수 합계와 일치.
- 재접속 시간(로컬 서버): Pixel 새로고침 → resume 응답 31ms, 작성기 표시 82ms · iPad 세로 148ms · 방장 151ms · 다른 기기로 넘겨받기 181ms, 되찾기 154ms.
- 관찰(합격 조건 아님): F1 측정값은 `report.json`의 `metrics`, F2는 `observations` O1, F3은 `layouts-report.json`의 `observations` O2.
- 이 문서의 '에뮬레이션' 판정은 위 실행 기준이다. 실기기 판정은 2절의 사람 검증으로만 채운다.

## 최종 재실행 (통합 책임자, 검수 반영 후 최종 빌드)

| 스크립트 | 명령 | 결과 | 비고 |
|---|---|---|---|
| 3인 2판 실시간 완주 | `node tests/e2e/full-round.mjs --no-build` | **87/87 통과**, 381초, 스크린샷 70장 → `artifacts/e2e/` | 데스크톱(키보드)·Pixel 7 세로(터치)·iPad gen 7 가로(터치), 회전 촬영 포함 |
| 회전·새로고침·좌석 넘겨받기 | `node tests/e2e/layouts.mjs --no-build` | **12/12 통과**, 189초, 스크린샷 30장 | Pixel 7 가로·iPad 세로 |
| 화면 17종 × 기기 4종 | `node apps/client/scripts/shots.mjs` | 스크린샷 68장 실패 0, 키보드 스모크 통과, UX 점검 46/46 | 하단 제출 막대·회전·카운트다운 터치 통과·화면 키보드(에뮬레이션) |

모든 모바일 결과는 **Chromium 기기 에뮬레이션**이다(Playwright 1.63.0, Chromium 158). iPad Safari(WebKit)와 Android 실제 IME·화면 키보드는 위 2절 항목대로 **실기기 미검증 — 사람 검증 인계**.
