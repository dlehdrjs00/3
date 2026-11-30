# 브라우저 E2E · 모바일 에뮬레이션 점검

> `npm run e2e` (= `node e2e/run.mjs`) 의 실행 방법과 마지막 실행 결과. 원자료는 실행할 때마다 다시 써지는 `e2e/out/report.json`(git 제외)이다.
> 이 문서의 표는 **2026-11-30 실행 결과**를 옮긴 것이다. 다시 실행해 숫자가 달라지면 report.json 을 기준으로 고친다.

## 1. 실행

```bash
npm run e2e                          # 전용 빌드 → 방 서버(자식 프로세스) → S1~S6 → 서버 종료 → 보고서. 실패가 있으면 종료 코드 1
node e2e/run.mjs --skip-build        # e2e/out/dist 를 다시 쓰지 않고 실행(이미 빌드했을 때)
node e2e/run.mjs --only S1,S4        # 일부 시나리오만
node e2e/run.mjs --quiet             # 단계 로그 줄이기
```

순서:

1. **전용 빌드** — `vite build --config apps/client/vite.config.ts --outDir <저장소>/e2e/out/dist --emptyOutDir`.
   `apps/client/dist` 는 건드리지 않는다. (vite 설정의 `root` 가 `apps/client` 라서 상대 `outDir` 은 `apps/client` 기준이 된다 → 절대 경로로 넘긴다.)
2. **방 서버** — `CAGE_PORT=<8811~8819 중 빈 포트> CAGE_HOST=127.0.0.1 CAGE_DB=:memory: CAGE_STATIC=e2e/out/dist tsx apps/server/src/main.ts`
   를 자식 프로세스(별도 프로세스 그룹)로 띄우고 `/healthz` 가 200 이 될 때까지 기다린다. 끝나면 그룹 전체에 SIGTERM(5초 뒤 SIGKILL). E2E 프로세스가 중간에 죽어도 `exit`·신호 처리기가 서버를 끈다.
3. **시나리오** — Playwright Chromium 하나를 띄우고 시나리오마다 새 브라우저 컨텍스트를 만든다(컨텍스트 = 기기 하나, localStorage 분리).
4. **산출물** — `e2e/out/report.json`, `e2e/out/screens/*.png`(실패 단계는 `FAIL-*` 스크린숏), `e2e/out/downloads/`(도록 HTML/JSON), `e2e/out/build.log`, `e2e/out/server.log`.

전체 소요: 약 1분(빌드 1초 미만 + 시나리오 약 60초).

### 파일

```
e2e/run.mjs                       진입점(빌드·서버·시나리오·보고서·종료 코드)
e2e/lib/proc.mjs                  전용 빌드, 빈 포트 고르기, 서버 자식 프로세스 시작·종료
e2e/lib/helpers.mjs               기록기(Scenario), 콘솔·페이지 오류·WebSocket 프레임 감시, 견고한 셀렉터, 넘침·터치 목표·초점 링·배지 점검
e2e/lib/flows.mjs                 화면 조작 흐름(로비·과거·미래·1장 묶음) — 버튼·입력만 쓰고 서버 영수증(committed)까지 확인
e2e/scenarios/s1-two-player.mjs   S1 두 사람 실플레이(어둠 경로 + 빛새 경로)
e2e/scenarios/s2-practice-catalog.mjs  S2 1인 연습 → 도록(인쇄·HTML/JSON 저장)
e2e/scenarios/s3-resume.mjs       S3 재접속(이어하기)
e2e/scenarios/s4-devices.mjs      S4 기기 매트릭스(Pixel 7·iPad gen 7 × 세로·가로)
e2e/scenarios/s5-keyboard.mjs     S5 키보드 전용
e2e/scenarios/s6-color.mjs        S6 색 비의존
```

### 판정 규칙

- **단계(step)** 가 실패하면 그 시나리오는 멈추고 `fail`. 실패 단계의 스크린숏을 남긴다.
- **점검(check)** 은 세 등급: `error`(실패로 집계), `warn`(관찰만 — 종료 코드에 넣지 않음), `known`(이미 보고한 제품 버그 — 버그 ID 를 달고 기록만, 고쳐지면 자동으로 통과로 바뀜).
- 명령을 보내는 모든 조작은 화면 변화가 아니라 **그 좌석 소켓이 받은 영수증**(`{t:'receipt', receipt.status:'committed'}`)으로 확인한다.

### 셀렉터 정책

`data-testid` 를 먼저 찾고, 없거나 바뀌면 **역할·접근성 이름(글자)** 으로 대체한다(`e2e/lib/helpers.mjs` 의 `pick`). 어떤 전략으로 찾았는지는 report.json `selectors.byStrategy` 에 남는다.
미래 화면·도록에는 testid 가 없어(2026-11-30 기준) 처음부터 역할 기반으로 찾는다: 면 바로 가기 `group "면 바로 가기" > button`, 부위 `button "<부위> 돋보기로 조사 — …"`, 문장 `textbox "과거형 문장"`, 증거 `region "≡ 증거 보드" > checkbox`, `button "저장하고 심사 받기"`, `button "제출 — 과거에게 기능 부여"`, 도록 `button "⎙ 인쇄" / "⇩ HTML로 저장" / "⇩ JSON으로 저장"`.
과거 행동은 `[data-testid=past-action-<type>][data-payload='<JSON>']` → 대체 `button` 접근성 이름(엔진 `ActionView.label`).

## 2. 환경

| 항목 | 값 |
|---|---|
| OS | Linux 6.18.44 (linux/x64), 헤드리스 |
| Node | v22.23.5 |
| Playwright | 1.63.0 |
| 브라우저 엔진 | Chromium 158.0.8127.36 (Playwright 내장, headless) |
| WebKit | **설치 안 됨** → iPad Safari 엔진 동작은 미검증 |
| 방 서버 | `apps/server/src/main.ts`, 127.0.0.1:8811, `CAGE_DB=:memory:`, 정적 파일 `e2e/out/dist` |
| 로케일 | `ko-KR` |

### 에뮬레이션 프로필 (Playwright `devices`, 엔진은 모두 Chromium)

| 검수 ID | 프로필 | 뷰포트(CSS px) | DPR | isMobile / hasTouch | User-Agent | 프로필 기본 엔진 |
|---|---|---|---|---|---|---|
| M-android-portrait | `Pixel 7` | 412×839 | 2.625 | ✓ / ✓ | `Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.8010.12 Mobile Safari/537.36` | chromium |
| M-android-landscape | `Pixel 7 landscape` | 863×360 | 2.625 | ✓ / ✓ | (위와 같음) | chromium |
| M-ipad-portrait | `iPad (gen 7)` | 810×1080 | 2 | ✓ / ✓ | `Mozilla/5.0 (iPad; CPU OS 12_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6 Mobile/15E148 Safari/604.1` | **webkit → Chromium 으로 대체 실행** |
| M-ipad-landscape | `iPad (gen 7) landscape` | 1080×810 | 2 | ✓ / ✓ | (위와 같음) | **webkit → Chromium 으로 대체 실행** |
| (S5·S6) | 데스크톱 | 1280×800 / 1280×860 | 1 | ✗ / ✗ | Chromium 기본 | chromium |

iPad 프로필은 화면 크기·DPR·터치·UA 만 흉내 낸 것이다. Safari(WebKit)의 레이아웃·`100dvh`·가상 키보드·입력 확대·`<dialog>` 동작은 이 결과로 보장되지 않는다.

## 3. 시나리오 결과 (2026-11-30, `npm run e2e` 전체 6/6 통과, 종료 코드 0)

| ID | 내용 | 결과 | 걸린 시간 | 비고 |
|---|---|---|---|---|
| S1 | 두 사람 실플레이 — 과거 = Pixel 7 에뮬 컨텍스트, 미래 = iPad (gen 7) 에뮬 컨텍스트 | **통과** (단계 29, 점검 16/17 + known 1) | 약 15초 | 어둠 경로 A·빛새 경로 B 각각 별도 방. known: BUG-presence-stale |
| S2 | 1인 연습 → 1장 관문 → 도록(인쇄·HTML/JSON 저장) | **통과** (단계 15, 점검 2/2) | 약 4초 | iPad (gen 7) 에뮬 |
| S3 | 재접속 — 이어하기로 같은 좌석 복귀, 최신 뷰 | **통과** (단계 7, 점검 7/8, warn 1) | 약 2초 | 방 코드만으로 좌석 가져가기 거절도 확인. warn: 휴대폰에서 '이어하기' 버튼이 첫 화면 밖 |
| S4 | 기기 매트릭스 4프로필 × 5화면 (a)(b)(c)(d) | **통과** (점검 48/52, warn 4) | 약 23초 | warn: 화면 전환 때 스크롤 위치 |
| S5 | 키보드 전용(Tab/Shift+Tab/Enter/Space/화살표) | **통과** (단계 12, 점검 21/23, warn 2) | 약 4초 | warn: 명령 뒤 초점 유실, 고정 상단 막대가 초점 가림 |
| S6 | 색 비의존 DOM 검사 | **통과** (점검 19/20 + known 1) | 약 9초 | known: BUG-presence-stale |

### S1 두 사람 실플레이 — 단계

A) 어둠 경로 (방 1)

1. 과거(Pixel 7): 로비에서 역할 라벨 `과거 · 광부` → `방 만들기` → 상단 방 코드(5자리) 읽기.
2. 미래(iPad): 역할 라벨 `미래 · 고고학자` → 방 코드 입력 → `들어가기`.
3. 과거: `등잔 심지를 새장 안쪽에 문지르기` → 이동 목록 `좁은 통로로` → `어두운 갈림길로` → `갈림길 옆 받침대에 물건 올려 두기`.
4. 미래: 면 `앞면`→부위 `빗장`, 면 `안쪽 들여다보기`→`안쪽 바닥`, 면 `출토 맥락`→`출토 맥락` 조사 → 문장 `광부들은 이 새장에 어둠을 잡아두었다` 입력(뜻 확정 칸에 `어둠 담기` 후보 확인) → 증거 보드 체크 3개 → `저장하고 심사 받기` → 심사서 `승인` → `제출 — 과거에게 기능 부여`.
5. 과거: 기능 카드 등장 → `◐ 새장을 열어 어둠 담기 → 지금 칸` → `드러난 정보` 의 표식 글자(세모/동그라미/네모) 읽기 → 같은 이름의 발판으로 이동 → `관문 통과 — 발판을 밟아 관문 열기`.
6. 두 화면 모두 `관문이 열렸다` 표시.
7. **확정 직후 재접속**: 과거 페이지를 닫고 같은 컨텍스트에서 새 페이지 → 로비 `이어하기` → 관문 배너가 다시 보이고, 받은 `joined` 뷰가 같은 좌석(`past`)·단계 `gate`·지층 기록 1개, 미래 전시품 수 변화 없음.
8. 과거 `다음 장으로` → 두 화면 `2장 · 종루`.
9. 과거: 빚 패널 `열림 — 관문 전에 회수` → 시작 칸(종루 마당, 햇빛)에서 `종루 마당에서 새장의 어둠 풀어 주기` → `회수함` + `종루 마당에서 풀었다 — 한낮에 잠깐 어둑해졌다가 흩어졌다.` / 미래 빚 패널 `회수됨`.
10. 두 사람 화면(연습 막대 없는 상단)의 넘침·터치 목표 점검(과거 Pixel 7: 조작 요소 10개, 미래 iPad: 21개 — 모두 통과).

B) 빛새 경로 (방 2)

1. 새 방(과거 만들기·미래 입장). 과거: 안쪽 그을음 → `화로 방으로` → `화로 옆 받침대에 물건 올려 두기`.
2. 미래: 같은 세 부위 조사 → `광부들은 불이 죽으면 그 혼을 새에 담아 데리고 다녔다` → `불의 혼 나르기` 후보 → 인용 3 → 승인 → 제출.
3. 과거: `화로에서 불씨 담기` → 입구 → 통로 → 갈림길 → `빛새 놓아주기` → 표식 → 발판 → 관문.
4. 미래 `다음 장으로` → 2장. 미래: 전시실 탭 `그을린 벽돌` → 면 `윗면` 조사 → `화살 모양 탄 자국 — (동|북|서)쪽 면을 가리킨다` 읽기 → 그 면을 조사 → 빚 `회수됨`(`벽돌 서쪽 면에서 지난 지층의 빛새 자국을 확인했다.`) / 과거 `회수함`.
5. A 와 B 의 2장 빚 회수 결과 문장이 서로 다름을 확인.

정보 분리(각 방): 각 좌석 소켓이 받은 모든 뷰(`joined`·`receipt`·`view`)를 깊이 우선으로 훑어
미래 좌석 뷰에 `secrets / revealed / map / resources / hand / position / vessel / world` 키가,
과거 좌석 뷰에 `papers / evidence / citedEvidenceIds / rawText / museum / exhibits / usedEvidence / knowledge / secrets` 키가 **하나도 없음** (A: 미래 뷰 16개·과거 뷰 14+4개, B: 20·20개). 받은 뷰의 `role` 도 모두 자기 좌석.

### S2 1인 연습 → 도록

`1인 연습 시작`(소켓 2개 확인) → 상단 `연습 좌석 교대` 막대(`⌂ 과거`/`⌕ 미래`)를 눌러 가며 S1-A 와 같은 1장 조작 → 관문 직후 도록 화면.
도록: `도판 1`·`마지막 면`·`연습 도록` 글자, 아이의 일기 `아빠가 갱도에서 밤 한 줌을 새장에 담아 왔다.`
`⎙ 인쇄` → `window.print` 1회 호출(가짜로 바꿔 횟수만 셈). `⇩ HTML로 저장` → 다운로드 이벤트 `cage-catalog-<방코드>.html`(약 4.6KB, `<script>` 없음, 제목 포함).
`⇩ JSON으로 저장` → `cage-catalog-<방코드>.json`, `catalog.entries` 1개. print 매체 에뮬레이션에서 도구 막대 `display:none`. `◀ 게임 화면으로` → `도록 다시 보기` 왕복.

### S3 재접속

과거 흔적·이동·받침대 → 과거 페이지 닫기 → 그동안 미래가 `빗장` 조사 → 다른 기기(새 컨텍스트)가 같은 방 코드로 과거 좌석 입장 시도 → `그 역할은 이미 다른 사람이 앉아 있습니다…` 거절 →
원래 기기의 새 페이지에서 로비 `이어하기` 목록에 방 코드가 보이고 `이어하기` → 보낸 메시지 `resume`(재접속 키), 받은 좌석 `past`, 버전이 닫기 전보다 큼(미래 조사 반영), 위치 `crossroads`, 흔적 1개, 단계 `excavate`/`review`, 화면 글자 `지금 선 칸 · 어두운 갈림길`, 복귀 뒤 이동 명령 커밋.

### S4 기기 매트릭스

프로필마다 1인 연습 방에서 **모든 조작을 `tap()`** 으로 한다(좌석 교대 막대 포함). 화면 5개: 로비 / 과거 탐색(입장 직후) / 미래 심사(승인 직후) / 과거 시험(표식 드러난 뒤) / 도록.

| 검수 ID | (a) 가로 넘침 | (b) 터치 목표 ≥44×44 | (c) tap → 명령 | (d) 콘솔·페이지 오류 | 경고 |
|---|---|---|---|---|---|
| M-android-portrait (412×839) | 5화면 모두 없음(scrollWidth 412) | 6·12·39·23·7개 모두 통과, 예외 0 | 1인 연습 `create` 1회, 1장 명령 13개 보냄·13개 커밋 | 0 | 입장 직후 scrollY 928, 도록 scrollY 850 |
| M-android-landscape (863×360) | 없음(863) | 모두 통과 | 13/13 커밋 | 0 | 입장 직후 scrollY 586, 도록 944 |
| M-ipad-portrait (810×1080) | 없음(810) | 모두 통과 | 13/13 커밋 | 0 | 도록 scrollY 292 |
| M-ipad-landscape (1080×810) | 없음(1080) | 모두 통과 | 13/13 커밋 | 0 | 도록 scrollY 384 |

점검 방법: (a) `document.documentElement.scrollWidth ≤ innerWidth` 그리고 SVG 내부를 뺀 보이는 요소의 `getBoundingClientRect().right ≤ innerWidth`(가로 스크롤 컨테이너 안은 제외).
(b) 보이는 `button, a[href], input, select, textarea, summary, [role=button], [role=tab], [role=checkbox], [role=radio]` 의 사각형(숨은 radio/checkbox 는 감싼 label). 문장 속 인라인 링크만 예외로 따로 모은다(이번 실행 0개).
입력 글꼴 16px 미만(iOS Safari 초점 확대 유발)도 따로 보는데, 모든 화면에서 0개.

### S5 키보드 전용 (데스크톱 1280×800, 포인터 사용 없음)

| 목표 | 키 | 초점 링 |
|---|---|---|
| 로비 역할 radio | Tab 1회 → `→` 로 미래 선택, `←` 로 과거 | label 고리(`.role-option:focus-within`) |
| `1인 연습 시작` | Tab 4회 → Enter | outline 3px |
| `등잔 심지를 새장 안쪽에 문지르기` | Tab 10회 → Space(커밋) | outline 3px |
| 지도 칸 `좁은 통로` (SVG `g[role=button]`) | Shift+Tab 4회 → Enter(커밋) | SVG 고리(`.pm-focus`) |
| 지도 칸 `어두운 갈림길` | Tab 1회 → Enter(커밋) | SVG 고리 |
| `갈림길 옆 받침대에 물건 올려 두기` | Tab 9회 → Enter(커밋) | outline 3px |
| 좌석 교대 `⌕ 미래` | Shift+Tab 12회 → Enter | outline 3px |
| 유물 돌리기 무대 → 면 | Tab → `→`(안쪽 들여다보기), `←←`(출토 맥락) | outline 3px |
| 부위 `빗장`·`안쪽 바닥`·`출토 맥락` | Tab 6회 → Enter(각각 커밋) | outline 3px |
| 증거 체크박스 3개 | Tab → Space ×3 | outline 3px |
| `과거형 문장` textarea | Tab 3회 → 타자 → `해석 후보` 표시 | outline 3px |
| `초안 저장(새 논문)` → `심사 받기` | Tab → Enter(커밋) ×2 → 심사서 `승인` | outline 3px |

총 Tab/Shift+Tab 127회. 경고 2건은 아래 알려진 문제 E2E-2(명령 뒤 초점 유실)·E2E-3(고정 상단 막대가 초점 가림).

### S6 색 비의존

두 사람 방(데스크톱 컨텍스트 2개)에서 1장(기각 → 다시 써서 승인) → 2장 빚 열림 → 회수까지 진행하며 7개 화면 상태를 검사.

- S6 의 7개 화면에서 `.badge` 70개 모두 기호(`.badge-sym`)와 글자(`.badge-text`)가 둘 다 있음(S1·S2 화면 3곳 26개 포함 시 96개). `tone-*` 색 클래스 요소 117개 모두 글자 있음.
- 연결 상태: 상단 배지 `✓ 연결됨`.
- 심사 결과: 기각 = `✕` + `기각 — 제의용 도구, 재검토 대기` + `수정 기회 소모 없음…` + `다음 행동` 목록(문장 `광부들은 이 새장으로 순간이동했다`, 제목 `만능 열쇠`), 전시실에 `제의용 도구, 재검토 대기` 글자. 승인 = `✓` + `승인`, `★ 정설` 배지.
- 빚 상태: 과거 `△ 열림 — 관문 전에 회수` → `✓ 회수함`, 미래 `○ 열림` → `● 회수됨`.
- 상대 접속 상태: 미래가 페이지를 닫아도 과거 화면 배지가 `● 미래 접속 중` 으로 남음(서버의 `{t:'presence', future.connected:false}` 는 도착) → known BUG-presence-stale.

## 4. 검수 ID별 기록

| 검수 ID | 실행 환경 | 입력 | 관측 | 판정 | 증거 종류 |
|---|---|---|---|---|---|
| M-android-portrait | Chromium 158 headless, Playwright `Pixel 7` (412×839, DPR 2.625, isMobile, hasTouch, Android Chrome UA) | 로비 → tap 으로 1인 연습 1장 전체 → 도록 | 5화면 가로 넘침 0, 터치 목표 미달 0, tap 명령 13/13 커밋, 오류 0. 화면 전환 때 스크롤 위치가 이어짐(경고) | 통과(에뮬레이션) | emulation |
| M-android-landscape | 같은 엔진, `Pixel 7 landscape` (863×360) | 같음 | 같음. 두 열 배치(≥768px). 고정 상단 막대가 높이 360 중 약 62px 차지 | 통과(에뮬레이션) | emulation |
| M-ipad-portrait | 같은 엔진, `iPad (gen 7)` (810×1080, DPR 2, iPad Safari UA — 엔진은 Chromium) | 같음 + S1 미래 좌석 | 넘침 0, 미달 0, 13/13 커밋, 오류 0 | 통과(에뮬레이션) | emulation |
| M-ipad-landscape | 같은 엔진, `iPad (gen 7) landscape` (1080×810) | 같음 | 같음 | 통과(에뮬레이션) | emulation |
| M-ipad-safari-engine | WebKit 미설치 | — | Safari(WebKit) 엔진에서 실행하지 못함 | **미검증** | unverified |
| M-android-chrome-real | 실기기 없음 | — | — | **미검증** | unverified |
| M-ipad-safari-real | 실기기 없음 | — | — | **미검증** | unverified |
| A11Y-keyboard | Chromium 158 데스크톱 1280×800, 포인터 없음 | S5 표 | 모든 목표 도달·명령 커밋, 초점 링 19곳 모두 보임. 명령 뒤 초점이 body 로 빠짐 6곳, 지도 칸 초점이 상단 막대에 가림 2곳(경고) | 부분 통과 | automated-test |
| A11Y-touch-target | S4 4프로필 × 5화면 + S1 두 사람 화면 2개 | 보이는 조작 요소 사각형 측정 | 44×44 미달 0, 예외 0 | 통과(에뮬레이션) | emulation |
| A11Y-color-independent | Chromium 158 데스크톱 | S6 | 배지 70개(+S1·S2 26개)·tone 요소 117개 모두 기호/글자, 연결·심사·빚 상태 글자 표시. 상대 접속 배지는 낡은 값(BUG-presence-stale) | 부분 통과 | automated-test |
| E2E-two-player-ch1 | Chromium 158, 과거 Pixel 7 · 미래 iPad (gen 7) 컨텍스트 2개 | S1 A·B | 두 경로 모두 UI 조작만으로 1장 관문 → 2장 빚 회수, 결과 문장 서로 다름, 정보 분리 키 0 | 통과 | automated-test |
| E2E-practice-catalog | Chromium 158, iPad (gen 7) 에뮬 | S2 | 연습 1장 → 도록, 인쇄 호출 1회, HTML/JSON 다운로드 내용 확인 | 통과 | automated-test |
| E2E-resume | Chromium 158, Pixel 7·iPad 에뮬 | S3 + S1 A-7 | 같은 좌석 최신 뷰(버전·위치·흔적·단계), 방 코드만으로 좌석 탈취 거절, 확정 직후 재접속 때 기록·전시 중복 없음 | 통과 | automated-test |
| E2E-info-separation | S1 A·B 프레임 | 좌석별 받은 뷰 키 검사 | 금지 키 0 | 통과 | automated-test |

## 5. 실기기 · 에뮬레이션 · 미검증 구분

| 대상 | 상태 | 근거 |
|---|---|---|
| Android Chrome **실기기** | 미검증 | 이 환경에 기기 없음 |
| iPad Safari **실기기** | 미검증 | 이 환경에 기기 없음 |
| WebKit(Safari) **엔진** | 미검증 | Playwright WebKit 미설치(설치 금지) |
| Android Chrome 크기·DPR·터치·UA | 에뮬레이션 통과 | S4 M-android-* (엔진은 데스크톱 Chromium 158 이라 실제 Chrome 153 모바일과 다를 수 있음) |
| iPad 크기·DPR·터치·UA | 에뮬레이션 통과 | S4 M-ipad-* (엔진은 Chromium) |
| 가상 키보드가 화면을 가릴 때 배치, 핀치 줌, 실제 손가락 크기·제스처, 회전 중 상태 유지 | 미검증 | 에뮬레이션으로 재현 불가 |
| 실제 인쇄 미리보기·종이 쪽 나눔 | 미검증 | `window.print` 호출과 print 매체 CSS(도구 막대 숨김)만 확인 |
| 네트워크 끊김 → 자동 재연결 | 미검증(E2E) | 서버·클라이언트 단위 테스트 쪽 범위. E2E 는 페이지를 닫고 '이어하기'만 시험 |
| 사람 대상 재미·균형(C6) | 자동 테스트 대상 아님 | `docs/PLAYTEST.md` 로 인계 |

실기기에서 확인할 것(인계): iPad Safari 에서 `<dialog>` 확인 대화(과거 되감기)·`100dvh`·고정 상단 막대, 문장 입력 때 가상 키보드가 `저장하고 심사 받기` 를 가리는지, Android Chrome 가로(높이 360 안팎)에서 지도·행동 패널을 한 손으로 오가는 거리.

## 6. 알려진 문제 (이번 실행에서 발견)

| ID | 심각도 | 위치 | 재현 | 상태 |
|---|---|---|---|---|
| BUG-presence-stale | minor | `apps/client/src/screens/PastScreen.tsx` `PartnerBadge` 가 `view.common.presence` 를 읽음 | 과거가 방을 만든 뒤 미래가 입장 → 과거 화면은 다음 명령 전까지 `○ 미래 좌석 비어 있음`. 미래가 페이지를 닫아도 `● 미래 접속 중` 그대로. 서버는 `{t:'presence'}` 를 보내고 세션(`useSession().presence`)은 갱신되지만 화면이 그것을 읽지 않음 | 보고(미수정). E2E 는 `known` 으로 기록 |
| E2E-1 화면 전환 스크롤 | minor | `apps/client/src/App.tsx` (화면 전환) | 휴대폰에서 로비 아래쪽 `1인 연습 시작`/`방 만들기` 를 누르면 과거 화면이 scrollY 586~928 에서 열려 장 제목·지도가 안 보임. 관문 → 도록도 이전 스크롤(292~944)에서 열려 표지가 잘림 | 보고 |
| E2E-2 초점 유실 | minor (키보드) | `apps/client/src/screens/future/ArtifactViewer.tsx` 부위 버튼 `disabled={…busy}`, `PaperComposer`/`PaperList` 버튼 | 부위를 Enter 로 조사하면 요청 중 버튼이 `disabled` 가 되어 초점이 문서 처음으로 빠짐 → 다음 부위까지 Tab 26회. 초안 저장·심사 받기도 같음. 과거 받침대 버튼은 단계가 바뀌며 사라져 초점 유실 | 보고 |
| E2E-3 초점 가림 | minor (키보드) | 고정 상단 막대(`.topbar`) + `base.css` | 데스크톱에서 Shift+Tab 으로 지도 칸에 초점이 가면 칸이 상단 막대 아래로 스크롤되어 가림(WCAG 2.4.11) | 보고 |
| E2E-4 tick 표기 | cosmetic | 미래 증거 보드·발굴 일지 | 미래 화면은 `생성 tick 1 · 조사 tick 6`, 과거 화면은 `시각 1` — 한국어 화면에 영문 `tick` | 보고 |
| E2E-5 이동 버튼 줄바꿈 | cosmetic | 과거 이동 목록(데스크톱 1280 폭) | `→ 화로 방으로 이 / 동` 처럼 좁은 칸에서 낱말 중간 줄바꿈 | 보고 |
| E2E-6 이어하기 위치 | minor | `apps/client/src/screens/Lobby.tsx` | Pixel 7 세로(높이 839)에서 저장된 좌석의 `이어하기` 버튼이 문서 1380px 지점 — 첫 화면에 없어 끊긴 사람이 한참 내려야 한다 | 보고 |
| E2E-7 가로 휴대폰 상단 막대 | cosmetic | `apps/client/src/styles/base.css` `.topbar` (`position: sticky`, 641px 이상) | Pixel 7 가로(863×360)에서 고정 상단 막대가 높이 360 중 약 62px(17%)을 계속 차지 — 641px 이상은 폭만 보고 sticky 로 둔다 | 보고 |
| Q-1 기각 제목이 유물 이름으로 | 설계 질문 | `packages/game-cage/src/views.ts` displayName | 기각된 논문 제목(`만능 열쇠`)이 미래 전시실 탭·증거 보드 묶음 이름으로 쓰인다. 상태는 바뀌지 않지만 '만능 열쇠'가 유물 이름처럼 보인다 | 질의 |

## 7. 다른 작업자가 화면을 바꿀 때

- testid 가 바뀌어도 역할·글자 대체로 대부분 계속 돈다. 대체로도 못 찾으면 그 단계가 `찾지 못함: <무엇> (시도: testid, role…)` 로 실패하고 `e2e/out/screens/S?-FAIL-*.png` 가 남는다.
- 버튼 글자(접근성 이름)를 바꿀 때는 `e2e/lib/flows.mjs` 의 정규식(예: `/저장하고 심사 받기/`, `/제출 — 과거에게 기능 부여/`, `/면 바로 가기/`)을 함께 고친다.
- 미래 화면에 `data-testid` 를 붙이면(`future-screen`, `future-part-<부위 이름>`, `catalog`, `catalog-print`, `catalog-save-html|json`, `seat-switch-past|future`, `room-code`) 셀렉터가 자동으로 그것을 먼저 쓴다.
