# 《악마의 편집》 브라우저 클라이언트

Vite 8 + Preact 11 + TypeScript. 한국어 UI, 모바일 우선(Android Chrome 412px, iPad 820/1180px 세로·가로).

## 명령

```bash
# 저장소 루트에서
npx tsc -p apps/client/tsconfig.json --noEmit   # 타입 검사
npm run build -w @de/client                      # apps/client/dist 생성
npx vitest run apps/client                       # 단위·통합 테스트 (dist가 있으면 번들 누출 검사 포함)
node apps/client/scripts/shots.mjs               # 픽스처 스크린샷 + 레이아웃 점검 → artifacts/screens/

npm run dev -w @de/client                        # 개발 서버 :5173 ('/ws' → ws://localhost:8787 프록시)
```

`shots.mjs` 옵션: `--only=reveal,cut-role` `--devices=pixel7-portrait,ipad-landscape` `--base=http://localhost:5173` `--ux-only`(UX 점검만, report.json 안 씀)

## 개발용 픽스처 모드

서버 없이 `?fixture=<이름>`으로 화면을 연다. 명령은 콘솔 기록과 토스트만 남긴다. 시각은 로드 시각을 기준으로 계산하므로 타이머가 실제로 움직인다.

`home` `lobby` `briefing-role-tutorial` `briefing-juror` `debate-role-myturn` `debate-role-lead`(시작 3초 카운트다운) `debate-role-waiting` `debate-role-burst` `debate-juror`
`cut-role` `cut-juror` `jury-juror` `jury-juror-overlap` `jury-role` `reveal` `reveal-incomplete` `ended`

픽스처 데이터(`src/fixtures/`)는 손으로 만든 `GameView`다. 서버 콘텐츠를 import하지 않으며, 사실표 문장은 모두 `(예시)`로 시작하는 가짜 문장이다. 픽스처 묶음은 `?fixture`가 있을 때만 따로 내려받는다.

## 구조

| 경로 | 내용 |
|---|---|
| `src/net.ts` | WebSocket 클라이언트: create/join/resume(reqId 매칭), `de:session` 저장, 지수 백오프(0.5→8초) 재연결·자동 resume, `replaced` 시 중단, 명령 영수증 처리(stale → 새 commandId로 1회 재시도), 8초 무응답 → 재연결 후 같은 commandId 재전송, ping/pong 시계 보정 |
| `src/lib/netlogic.ts` | 위의 순수 판단 로직 (백오프, commandId, 영수증 결정) |
| `src/lib/clock.ts` | 서버 시계 오프셋 (RTT/2 보정, 이동 평균, 느린 표본 제외) |
| `src/lib/composer.ts` | 작성기 사전 검증: 서버 `evaluateBundle`과 같은 규칙을 `ComposerConstraints` 위에서 계산 |
| `src/lib/cards.ts` | 배심원 두 장의 겹침·가려진 구간·줄 번호 축 |
| `src/screens/*` | 홈·로비·브리핑(튜토리얼)·공방·발췌·배심·공개·종료 |
| `src/fixtures/*` | 개발용 픽스처 뷰 |

## 누출 방지

클라이언트는 `@de/devils-edit/client-safe`(config·text·rules·types)와 `@de/room-core/contract`만 import한다. `test/bundle-leak.test.ts`가 dist의 모든 JS에서 사실표 문장·변형 키·변형 id·검토 메모를 찾는다(서버 콘텐츠 모듈은 이 테스트 안에서만 읽는다).

## 점검 범위 (에뮬레이션)

`shots.mjs`는 Playwright Chromium으로 뷰포트·터치·모바일 플래그를 에뮬레이션한다. 실기기(Android Chrome, iPad Safari) 확인은 아직 하지 않았다. 확인 항목: 콘솔 오류 0, 가로 스크롤 없음, 터치 대상 ≥ 44px, 원문 줄 겹침 없음, 키보드만으로 작성기·발췌 조작, IME 조합 중 Enter 미전송. UX 점검(U1~U6): 제출·봉인·투표 제출 막대가 첫 화면 안, 시작 카운트다운이 터치를 막지 않음, 회전 뒤 원문 상자가 최신 줄 유지, 포커스 이동(튜토리얼·대화상자), 자유 줄 안내 문구 잘림 없음, 화면 키보드(visualViewport 에뮬레이션)에서 입력란·막대가 보임. 검토 기록은 `artifacts/ux/notes.md`.

### 핵심 조작 막대 (`Dock`)
공방 제출·발췌 봉인·배심 투표 제출은 `ui/common.tsx`의 `Dock` 안에 있다. 폭 ≤ 759px 또는 높이 ≤ 520px(폰 세로·가로)이면 화면 아래 고정 막대(남은 시간 칩 포함), 그보다 넓으면 제자리에서 화면 아래에 붙는다(sticky). 고정 높이는 `--dock-h`, 화면 키보드에 가려진 높이는 `--kb`(`useViewportInsets`, iOS Safari용)로 CSS에 전달한다. Android Chrome은 `index.html`의 `interactive-widget=resizes-content`로 레이아웃이 키보드만큼 줄어든다.
