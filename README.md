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

## 설치

```bash
npm install
```

## 실행

```bash
npm run build      # 클라이언트 빌드 → apps/client/dist
npm start          # 방 서버 + 정적 파일 → http://localhost:8787
```

- 서버가 시작되면 이 컴퓨터 주소와 **같은 Wi-Fi용 LAN 주소**(예: `http://192.168.0.10:8787`)를 출력합니다. 휴대폰·태블릿은 LAN 주소로 접속합니다.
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

## 테스트

```bash
npm test                 # 단위·인수·규칙 검토·보안 테스트 전체 (vitest, 50개 파일·848개)
npm run typecheck        # 서버·공용 타입 검사 (클라이언트: npx tsc -p apps/client/tsconfig.json --noEmit)
npm run validate:content # 사건 카드 데이터 검증 (문자 수·제약·변형 조합)
npm run sim              # E6: 고정 시드 1,000판 시뮬레이션 → docs/sim-report.md
```

### 브라우저 검증

Playwright(Chromium)가 필요합니다. 이 저장소의 스크립트는 `require('playwright')`로 불러오므로, 전역 설치본이나 `npm i -D playwright && npx playwright install chromium` 둘 다 됩니다.

```bash
npm run shots            # 화면 17종 × 기기 4종 스크린샷 + 가로 넘침·터치 대상·키보드·UX 점검 → artifacts/screens/
npm run test:e2e         # 실서버 3인 2판 완주 → artifacts/e2e/
npm run test:layouts     # 회전·새로고침·좌석 넘겨받기
```

## 검수 기록

| 문서 | 내용 |
|---|---|
| `docs/acceptance-report.md` | 검수 ID(E1~E6)별 실행 환경·입력·관측 결과·판정 |
| `docs/review-findings.md` | 검수자 5명이 찾은 결함과 처리 결과(수정·부분·유지·후속) |
| `docs/device-matrix.md` | Android Chrome·iPad Safari 세로/가로: 실기기 / 에뮬레이션 / 미검증 구분 |
| `docs/sim-report.md` | E6 시뮬레이션 보고서(정책별 승률·보류율·사실 정확도) |
| `docs/content-review.md` | 사건 카드 검토표(질문·사실표·변형·제약·연타 덫) |
| `docs/human-playtest.md` | **사람 대상 재미·균형 검증 인계서**(자동 테스트와 별개, 아직 수행 안 함) |
| `artifacts/ux/notes.md` | UX·접근성 검토 기록과 실기기 확인 항목 |

### 검증 범위 요약

- **자동으로 검증한 것**
  - 규칙(E1~E4)
  - 공개 전 누출 없음과 1회 확정(E5)
  - 1,000판 교착·미답·불법 창·초과 자원 0건(E6)
  - 좌석 탈취·입력 악용·XSS·경로 탈출 방어
  - 실서버 3인 브라우저 완주
- **에뮬레이션만 한 것**: 모바일 결과는 모두 Chromium 기기 에뮬레이션입니다(Pixel 7, iPad gen 7).
- **미검증(사람 검증으로 인계)**
  - iPad Safari(WebKit) 실기기
  - Android 실제 한글 IME·화면 키보드
  - 재미·균형
  - 두 번째 판에서 실제로 해명 창과 맞폭로 창 사이를 바꾸는지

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

- LAN에서는 평문 `ws://`로 통신합니다. **공용 Wi-Fi에서는 같은 망의 누군가가 배역의 사실표나 재접속 키를 엿볼 수 있습니다.** 믿을 수 있는 망에서 플레이하세요(TLS는 후속 과제).
- 방 코드는 4자이고, 시작 전 로비 방에만 새 좌석으로 들어갈 수 있습니다. 기존 좌석은 서버가 발급한 재접속 키로만 되찾을 수 있습니다.
- 서버 한도
  - IP당 동시 연결 64개, IP당 방 만들기 분당 10개, 서버 전체 방 2,000개
  - 같은 컴퓨터(루프백)에는 적용하지 않습니다.
- 알려진 잔여 한계: 공방 중 배심원은 메시지를 받지 않습니다. 다만 공방이 끝난 뒤 받는 메시지의 버전 증가 폭으로 "수동 제출 횟수의 총계"는 추정할 수 있습니다. 자세한 내용은 `docs/review-findings.md` D3-잔여를 보세요.
