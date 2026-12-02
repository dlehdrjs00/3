# 《악마의 편집》

한국어 3~8인 브라우저 파티 게임입니다. 두 배역이 같은 대화를 12턴 동안 번갈아 쓰고, 각자 **고칠 수 없는 연속 세 줄**만 잘라 배심원에게 내밉니다. 한 줄도 고치지 않았는데, 무엇을 생략했는지에 따라 판결이 달라집니다.

- **선서 질문**은 카드에서 골라 상대에게 묻습니다. **선서 답** ‘응/아니’는 받은 질문 중 **가장 오래된 것(FIFO)** 에 대해 서버가 비공개 사실표대로 씁니다.
- **연타 토큰**(1인 3개)을 쓰면 한 턴에 두 줄을 냅니다. 질문 두 개를 붙이면, 뒤따르는 ‘응’이 실제로는 첫 질문의 답인데도 두 번째 질문의 답처럼 보입니다.
- **배심원**(1~6명)은 공방을 보지 않고 대기하다가 두 장만 받습니다. 쟁점 A/B마다 참·거짓·판단 보류를 고르고, “이 두 장만 보면 누가 사과해야 할까?”에 비밀 투표합니다. 원문을 공개한 뒤에는 사과표만 바꿀 수 있고 점수는 고정됩니다.
- 사건 3개: ‘지갑과 설거지’, ‘단체 과제 파일’, ‘합주실 예약’(각각 질문 8개, 쟁점 2개, 검토된 사실표 변형 8개). 판마다 역할이 바뀝니다.

규칙 원문은 `docs/original-brief.md`, 구현 결정은 `docs/SPEC.md`에 있습니다.

---

## 요구 사항

- **Node.js 22.13 이상**: 내장 `node:sqlite`를 씁니다. 실행할 때 `ExperimentalWarning: SQLite is an experimental feature`가 한 번 출력되는데, 정상입니다.
- npm 10 이상
- (브라우저 검증 스크립트만) Playwright + Chromium: 아래 ‘브라우저 검증’ 참고
- (휴대폰·태블릿) 자유 줄 글자 수를 `Intl.Segmenter`로 셉니다: Chrome 87 이상, Safari 14.1 이상(iPadOS 14.5 이상), Firefox 125 이상. 이보다 오래된 브라우저에서는 화면의 글자 수가 근사로 계산되어 서버 판정과 다를 수 있습니다.

## 설치

이 게임은 저장소 `dlehdrjs00/3`의 **`ccr-9706bb52-fwwnw2` 브랜치**에 있습니다. 이 저장소의 기본 브랜치는 **다른 프로젝트**(‘말의 질량 보존 메신저’)이므로, **받을 때 반드시 브랜치를 지정**하세요. 지정하지 않아도 설치·빌드·실행이 오류 없이 되고 같은 8787 포트에 **다른 게임**이 뜹니다.

```bash
git clone -b ccr-9706bb52-fwwnw2 https://github.com/dlehdrjs00/3.git devils-edit
cd devils-edit
git checkout dd5c5bf                  # 플레이테스트 기준 SHA에 고정 (docs/build-verification.md 0절)
git log -1 --format=%h                # 결과가 dd5c5bf여야 함 (고정 뒤에는 git branch --show-current가 빈 줄인 것이 정상)
npm ci                                # 잠금 파일 그대로 설치 (또는 npm install)
```

**이 게임이 맞는지 확인**: `README.md` 첫 줄이 `# 《악마의 편집》`, `package.json`의 `"name"`이 `devils-edit-monorepo`, `npm start` 첫 안내가 `《악마의 편집》 방 서버가 시작되었어요.`

- **이미 다른 브랜치로 받아 둔 폴더**(얕은 클론 `--depth 1`·단일 브랜치 클론 포함)에서 옮기기:
  ```bash
  git remote set-branches --add origin ccr-9706bb52-fwwnw2
  git fetch origin ccr-9706bb52-fwwnw2
  git checkout ccr-9706bb52-fwwnw2 && git pull
  git checkout dd5c5bf                  # 다시 고정
  npm ci && npm run build               # 옮긴 뒤 다시 설치·빌드
  ```
- **git이 없으면** 압축 파일로 받습니다.
  - 기준 SHA로 고정한 압축본: `https://github.com/dlehdrjs00/3/archive/dd5c5bf8899da2a0d8d2a75a2eb65c0baf30e57c.zip` → 압축을 풀면 폴더 `3-dd5c5bf8899da2a0d8d2a75a2eb65c0baf30e57c`
  - 브랜치 최신 압축본: `https://github.com/dlehdrjs00/3/archive/refs/heads/ccr-9706bb52-fwwnw2.zip` → 폴더 `3-ccr-9706bb52-fwwnw2`
  - 압축을 푼 폴더로 이동(`cd 3-…`)한 뒤 `npm ci`. 기록 양식에는 받은 압축본의 SHA를 적습니다.

## 실행

```bash
npm run build      # 클라이언트 빌드 → apps/client/dist
npm start          # 방 서버 + 정적 파일 (이 컴퓨터에서는 http://localhost:8787)
```

- 서버가 시작되면 맨 위 구분선 사이에 **`휴대폰·태블릿에서 열 주소:`** 가 나옵니다(예시: `http://192.168.0.10:8787` — 실제 주소는 여러분 컴퓨터의 시작 안내를 보세요). 같은 Wi-Fi의 휴대폰·태블릿은 이 주소로 접속합니다.
- `http://localhost:8787`은 **이 컴퓨터에서만** 열립니다. 휴대폰에 입력하면 휴대폰 자신을 가리켜 열리지 않습니다.
- 휴대폰·태블릿 접속 절차(같은 Wi-Fi·게스트망, 방화벽 허용, 절전·주소 변경 주의, 문제 해결, 기록 방법)는 **`docs/real-device-guide.md`** 를 보세요. 이 저장소의 작업 환경(클라우드 컨테이너)에서는 실기기 접속을 확인하지 못했습니다.
- 환경 변수
  - `PORT`: 기본 8787
  - `HOST`: 기본 0.0.0.0
  - `DB_PATH`: 기본 `data/devils-edit.sqlite`. 방·좌석·영수증이 저장되므로, 서버를 다시 켜도 진행 중인 방이 복원됩니다.
  - `CLIENT_DIST`: 기본 `apps/client/dist`
- 개발 모드(핫 리로드): `npm run dev`. 클라이언트는 http://localhost:5173, 서버는 :8787이고 `/ws`는 프록시됩니다.

## 한 판 재현

### 사람 3명(또는 브라우저 창 3개)으로

1. `npm run build && npm start`를 실행합니다.
2. 첫 번째 창에서 http://localhost:8787 → 닉네임 입력 → **방 만들기**. 화면 위에 4자리 방 코드가 보입니다.
3. 두 번째·세 번째 창(다른 브라우저 프로필이나 시크릿 창, 또는 휴대폰)에서 닉네임 → 방 코드 → **입장**.
4. 방장이 **시작**합니다(3~8명). 역할이 배정되고 브리핑이 나옵니다. 첫 판에는 튜토리얼이 있습니다.
5. 두 배역이 **준비**하면 공방이 시작됩니다(12턴 × 15초 = 180초). 배심원 화면은 대기 상태로 남습니다.
6. 발췌(30초): 각 배역이 연속 3줄을 골라 **봉인**합니다.
7. 배심(45초): 배심원이 두 장(㉠/㉡)을 보고 투표합니다.
8. 공개: 원문, 두 캡처, ‘응’ → 질문 연결선, 진위, 점수를 확인합니다. 방장이 **다음 사건**을 누르면 역할이 바뀐 다음 판이 시작됩니다.

같은 기기에서 창을 여러 개 띄울 때는 창마다 **다른 브라우저 프로필**을 쓰세요. 접속 정보가 `localStorage`에 저장되기 때문입니다.

### 자동 재현

| 무엇 | 명령 | 소요 |
|---|---|---|
| 기준 장면 5줄(E1)을 엔진으로 재생 | `npx vitest run tests/acceptance/e1-reference-scene.test.ts` | 1초 |
| 실서버 + 브라우저 3대(데스크톱 키보드, Pixel 7 터치, iPad 터치)로 2판 실시간 완주 | `npm run test:e2e` | 약 6분 |
| 기기 회전·새로고침·좌석 넘겨받기 | `npm run test:layouts` | 약 3분 |
| 기기 점검 에뮬레이션 D1~D6(한글 조합·15자·화면 키보드·회전·잠금 복귀·마감) | `npm run test:device` | 약 8분 |
| 루프백이 아닌 주소로 3인 1판 완주(LAN 경로) | `npm run test:lan` | 약 4~5분 |

## 테스트

```bash
npm test                 # 전체 단위·인수·규칙·보안·도구 테스트 (vitest, 1,005개 — 815a566 기준)
npm run typecheck        # 서버·공용 타입 검사 (클라이언트: npx tsc -p apps/client/tsconfig.json --noEmit)
npm run validate:content # 사건 카드 데이터 검증 (문자 수·제약·변형 조합)
npm run sim              # E6: 고정 시드 1,000판 시뮬레이션 → docs/sim-report.md
```

플레이가 끝난 뒤의 사실 기록(관찰자·진행자 전용, 서버 DB를 **읽기 전용**으로 엶):

```bash
npm run playtest:report -- [--db data/devils-edit.sqlite] [--room <코드>] [--out <저장소 밖 경로.md>] [--list]
```

- `--db` 기본은 `DB_PATH` 환경 변수, 없으면 `data/devils-edit.sqlite`(서버 기본값). `--room`을 생략하면 가장 최근 방, `--out`을 생략하면 표준 출력, `--list`는 방 목록만 보여 줍니다.
- **서버가 원문 공개를 확정한 판만** 상세(사실표·원문·답변 연결·봉인·배심표)를 담습니다. 아직 공개 전인 판은 사건 제목·현재 단계만 ‘공개 전 판 — 상세 제외’로 나오며, 다음 판이 진행 중이어도 이미 공개된 판은 그대로 나옵니다(보관이 없는 예전 DB도 같은 제한).
- 공개된 판의 상세에는 개별 사과표(게임 화면에서는 집계만)도 들어 있습니다. 다음 판이 남아 있을 때는 참가자에게 보여 주지 말고, 실수로 커밋되지 않게 저장소 밖에 저장하세요. 절차는 `docs/human-playtest.md`, 모양은 `docs/playtest-report-sample.md`(가짜 진행 샘플).

### 브라우저 검증

Playwright(Chromium)가 필요합니다. 이 저장소의 스크립트는 `require('playwright')`로 불러오므로, 전역 설치본이나 `npm i -D playwright && npx playwright install chromium` 둘 다 됩니다.

```bash
npm run shots            # 화면 17종 × 기기 4종 스크린샷 + 가로 넘침·터치 대상·키보드·UX 점검 → artifacts/screens/
npm run test:e2e         # 실서버 3인 2판 완주 → artifacts/e2e/
npm run test:layouts     # 회전·새로고침·좌석 넘겨받기
npm run test:device      # 기기 점검 에뮬레이션 D1~D6: 한글 조합·15자·화면 키보드·회전·잠금 복귀·마감 비재시작 → artifacts/e2e-device/ (약 8분)
npm run test:lan         # 루프백이 아닌 주소(이 컴퓨터의 LAN IPv4)로 3인 1판 완주 — 실기기와 같은 서버 경로 → artifacts/e2e-lan/ (약 4~5분)
npm run test:sleep       # 서버 일시 정지(절전 흉내)·재시작 뒤 같은 주소·DB 복귀, 마감 비재시작 → artifacts/e2e-sleep/ (약 4분)
```

이 스크립트들의 모바일 결과는 모두 **Chromium 기기 에뮬레이션**(Pixel 7, iPad gen 7 — iPad도 엔진은 Chromium)이며 실기기 결과가 아닙니다. 결과 요약과 실기기 점검표는 `docs/device-matrix.md`에 있습니다.

## 검수 기록

| 문서 | 내용 |
|---|---|
| `docs/acceptance-report.md` | 검수 ID(E1~E6)별 실행 환경·입력·관측 결과·판정 |
| `docs/review-findings.md` | 검수자 5명이 찾은 결함과 처리 결과(수정·부분·유지·후속) |
| `docs/device-matrix.md` | Android Chrome·iPad Safari 세로/가로: 실기기 / 에뮬레이션 / 미검증 구분, 에뮬레이션 결과 요약, 사람이 채우는 실기기 점검표(R0~R11)와 점검 순서 |
| `docs/real-device-guide.md` | 사용자 컴퓨터에서 서버를 켜고 휴대폰·태블릿으로 접속하는 안내(준비물·시작 안내 읽는 법·문제 해결·보안·기록 방법). 작업 환경에서 실기기 접속은 확인하지 못함 |
| `docs/real-device-run-log.md` | 실기기 검증 전 실행 경로 기록: 깨끗한 클론에서 README 절차 재현, 서버 시작 안내 개선, 비루프백 주소 3인 완주(Chromium 에뮬레이션) |
| `docs/build-verification.md` | 최종 빌드 검증 기록(커밋·환경·명령·결과, 수행하지 못한 검증) |
| `docs/playtest-report-sample.md` | `npm run playtest:report` 보고서 샘플 — 가짜 시계 자동 진행 결과이며 사람 플레이 기록이 아님 |
| `docs/sim-report.md` | E6 시뮬레이션 보고서(정책별 승률·보류율·사실 정확도) |
| `docs/content-review.md` | 사건 카드 검토표(질문·사실표·변형·제약·연타 덫) |
| `docs/human-playtest.md` | **사람 대상 재미·균형 검증 인계서**(자동 테스트와 별개, 아직 수행 안 함) |
| `artifacts/ux/notes.md` | UX·접근성 검토 기록과 실기기 확인 항목 |

### 검증 범위 요약

- **자동으로 검증한 것**(규칙·자동화 검증)
  - 규칙(E1~E4)
  - 공개 전 누출 없음과 1회 확정(E5)
  - 1,000판 교착·미답·불법 창·초과 자원 0건(E6)
  - 좌석 탈취·입력 악용·XSS·경로 탈출 방어
  - 자유 줄 15자 판정의 클라이언트·서버 일치(무작위 5,000건)
  - 실서버 3인 브라우저 완주(Chromium 데스크톱·기기 에뮬레이션)
- **에뮬레이션만 한 것**: 모바일 결과는 모두 Chromium 기기 에뮬레이션입니다(Pixel 7, iPad gen 7 — iPad도 엔진은 Chromium). 기기 점검 D1~D6과 루프백이 아닌 주소로의 완주도 같은 에뮬레이션이며, 이 컨테이너의 주소는 사용자의 Wi-Fi에서 접근할 수 없습니다.
- **미검증(사람 검증으로 인계)** — **실기기·사람 검증은 아직 수행하지 않았습니다.** 자동 검증은 이를 대신하지 않습니다.
  - 실기기 접속(사용자 Wi-Fi에서 휴대폰·태블릿으로)
  - iPad Safari(WebKit) 실기기
  - Android 실제 한글 IME·화면 키보드
  - 재미·균형
  - 두 번째 판에서 실제로 해명 창과 맞폭로 창 사이를 바꾸는지
- **검증 기준값(검증이 끝날 때까지 바꾸지 않음)**: 12턴 × 15초 = 정확히 180초, 접근성 모드 25초/턴(두 배역 동의), 연타 토큰 3, 선서 질문 5회, 발췌 30초·배심 45초·미제출 시 단계마다 1회 유예 30초, 사건 3개(지갑과 설거지 → 단체 과제 파일 → 합주실 예약), 점수는 브리프 규칙. 자세한 표는 `docs/device-matrix.md` 1-1.

## 구조

```
packages/room-core/   방 생성·입장·복귀·명령 중복 방지(게임 무관). WebSocket·SQLite·좌석별 뷰 발행
packages/devils-edit/ 규칙 엔진(engine/), 규칙 순수 함수(engine/rules.ts), 좌석별 뷰(views/),
                      사건 카드(content/ — 서버 전용), 어댑터(adapter.ts), 텍스트 검증(text.ts)
apps/server/          Node HTTP + /ws + 정적 파일
apps/client/          Vite + Preact 클라이언트 (client-safe 모듈만 import — 사실표는 번들에 없음)
sim/                  E6 시뮬레이션(봇 정책: 무작위·연타 덫·방어·무반응 / 배심원: 순진·FIFO 인지·무작위)
tests/                acceptance(E1~E5), review(규칙 적합성), security(보안·누출), e2e(브라우저)
```

방 서버 계약은 `packages/room-core/src/contract.ts`에 있습니다.
- 명령 봉투: `{gameId, roomId, commandId, expectedVersion, type, payload}`
- 입장 결과: `{gameId, roomId, seatId, reconnectKey, version, view}`

## 보안 주의

- LAN에서는 평문 `ws://`로 통신합니다. **공용 Wi-Fi에서는 같은 망의 누군가가 배역의 사실표나 재접속 키를 엿볼 수 있습니다.** 믿을 수 있는 망에서 플레이하세요(TLS는 후속 과제). 휴대폰·태블릿 접속 안내와 보안 주의는 `docs/real-device-guide.md`(1·9절)에 있습니다.
- 방 코드는 4자이고, 시작 전 로비 방에만 새 좌석으로 들어갈 수 있습니다. 기존 좌석은 서버가 발급한 재접속 키로만 되찾을 수 있습니다.
- 서버 한도
  - IP당 동시 연결 64개, IP당 방 만들기 분당 10개, 서버 전체 방 2,000개
  - 같은 컴퓨터(루프백)에는 적용하지 않습니다.
- 알려진 잔여 한계: 공방 중 배심원은 메시지를 받지 않습니다. 다만 공방이 끝난 뒤 받는 메시지의 버전 증가 폭으로 "수동 제출 횟수의 총계"는 추정할 수 있습니다. 자세한 내용은 `docs/review-findings.md` D3-잔여를 보세요.
