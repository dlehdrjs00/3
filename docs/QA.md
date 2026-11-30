# 검수 기록 (QA)

> 원 명세의 납품 요구: "검수 ID별로 실행 환경·입력·관측 결과를 기록한다. Android Chrome 및 iPad Safari에서 세로/가로 레이아웃과 입력을 점검하며,
> 실기기·에뮬레이션·미검증 항목을 구분한다. 사람 대상 재미·균형 검증은 자동 테스트와 구분해 인계한다."
>
> - **검수 기준일**: 2026-11-30. 대상: 기준 커밋 `891a5cb`(2차) 위의 3차 작업 트리(규칙·파서·방 서버·클라이언트·하네스 수정).
> - 이 문서는 2차·3차 작업자 보고(qaRecords·수정 보고·적대 검토)를 검수 ID별로 옮기고, 문서 작업 때 직접 다시 실행한 결과(§3)를 더한 것이다.
>   **보고에 없는 수치는 쓰지 않았다.** 같은 ID 가 여러 보고에 있으면 최신(3차)을 앞에 쓰고, 내용이 다르면 2차 기록도 함께 남겼다.
> - 서버 난수 시드로 도는 테스트(인수 C1~C5, 회귀, E2E)는 비밀 값(표식·걸쇠·문양)과 그에 따른 발판·레버·기둥·탄 자국 면이 **실행마다 다르다**. 판정은 화면(뷰)에 드러난 값으로만 하므로 단언은 시드와 무관하다. 리플레이(`npm run replay`)만 시드를 고정한다.
> - 사람 대상 재미·균형 검증(C6)과 실기기 점검은 이 문서의 자동 결과와 **분리해** [`docs/PLAYTEST.md`](PLAYTEST.md) 로 인계한다.

관련 문서: 규칙·상태 명세 [`DESIGN.md`](DESIGN.md) · 8경로 리플레이 [`REPLAY.md`](REPLAY.md) · 브라우저 E2E [`E2E.md`](E2E.md) · 사람 인계 [`PLAYTEST.md`](PLAYTEST.md) · 실행 방법 [`../README.md`](../README.md)

## 0. 범례

판정(색이 아니라 기호 + 글자로 읽는다):

| 기호 | 판정 | 뜻 |
|---|---|---|
| ✓ | 통과 (pass) | 입력에 대해 합격 기준을 모두 만족 |
| ◐ | 부분 (partial) | 일부 만족, 또는 측정한 범위 밖에 알려진 빈틈이 있음 |
| ✕ | 실패 (fail) | 재현된 결함이 미해결 |
| ○ | 미검증 (unverified) | 실행하지 못함(환경·기기 없음) |
| — | 미실시 (인계) | 자동화 대상이 아니어서 사람에게 넘김 |

근거 종류:

| 표기 | 뜻 |
|---|---|
| 자동 테스트 | 저장소의 vitest·리플레이·E2E 하네스가 단언으로 판정(`automated-test`) |
| 에뮬레이션 | 헤드리스 Chromium 의 기기 프로필(크기·DPR·터치·UA)로 측정(`emulation`) — 실기기·WebKit 아님 |
| 수동 스크립트 | 작업자가 저장소 밖 탐침·Playwright 스크립트·grep 으로 한 번 확인(`manual-script`) — 저장소에 회귀 테스트로 남지 않은 것 포함 |
| 실기기 | 실제 휴대폰·태블릿(`real-device`) — **이번 납품에는 없음** |
| 미검증 | 실행하지 못함(`unverified`) |

출처 표기: `2차/작업자 키`, `3차/작업자 키`, `문서`(이 문서 작업 때 다시 실행).

## 1. 실행 환경

| 항목 | 값 |
|---|---|
| OS | Linux 6.18.44 x86_64 (헤드리스 컨테이너) |
| Node / npm | v22.23.5 / 10.9.9 |
| TypeScript · Vitest · tsx · ws · Vite · Preact | 5.6.3 · 2.1.8 · 4.19.2 · 8.18.0 · 5.4.11 · 10.25.1 |
| 방 서버(자동 테스트) | `startServer({port: 0, host: '127.0.0.1', dbPath: ':memory:', quiet: true})` — 실제 HTTP + WebSocket, `RoomService` + `SqliteStore`(node:sqlite), 등록 어댑터 `cageAdapter` |
| 방 서버(E2E) | `apps/server/src/main.ts`, `CAGE_HOST=127.0.0.1`, 포트 8811~8819 중 빈 곳, `CAGE_DB=:memory:`, 정적 `e2e/out/dist` |
| 브라우저 | Playwright 1.63.0 + Chromium 158.0.8127.36 헤드리스 셸(chromium_headless_shell-1243). 전체 Chrome 실행 파일로도 E2E 1회 |
| 기기 프로필(에뮬레이션) | Pixel 7 412×839 / 가로 863×360 (DPR 2.625, Android 14 Chrome 153 UA) · iPad (gen 7) 810×1080 / 가로 1080×810 (DPR 2, iPad Safari UA — **엔진은 Chromium**) · 데스크톱 1280×800, 1280×860 |
| WebKit(Safari 엔진) | 설치 안 됨(설치 금지 환경) → 미검증 |
| 실기기 | 없음 → Android Chrome·iPad Safari 실기기 미검증 |

## 2. 한눈 요약 — 인수 테스트 C1~C6

| ID | 명세 합격 기준(요약) | 판정 | 근거 | 재현 명령 |
|---|---|---|---|---|
| C1 | 같은 새장·안쪽 그을음으로 두 기준 문장 각각 제출 → 두 경로 관문 통과, 기능·행동·빚·일기 다름. 바깥 흔적은 안쪽 잔여물 근거가 아님 | ✓ 통과 | 자동 테스트 — `test/acceptance/c1.test.ts` 3개. 3차 하네스 7회(5회 반복 + 전체 2회)·문서 재실행 모두 통과 | `npx vitest run test/acceptance/c1.test.ts` |
| C2 | '순간이동했다'·'사람을 집으로 돌려보냈다'·'만능 열쇠'·같은 증거 두 번 → 실행 권한 없음, 이유·다음 행동 표시, 정당한 조합으로 복구 | ✓ 통과 | 자동 테스트 — `c2.test.ts` 3개, 7회 + 문서 재실행 | `npx vitest run test/acceptance/c2.test.ts` |
| C3 | 미래만 제출 반복 / 과거만 문을 누름 → 관문 미통과, 두 역할 모두 필요 | ✓ 통과 | 자동 테스트 — `c3.test.ts` 4개, 7회 + 문서 재실행 | `npx vitest run test/acceptance/c3.test.ts` |
| C4 | 시험 중 어둠 담고 되감기 / 관문 뒤 옛 버전 제출 / 확정 직후 재접속 → 자원·빚 보존, 낡은 변경 거부, 전시·보상 중복 없음, 상대 비공개 상태 비전송 | ✓ 통과 | 자동 테스트 — `c4.test.ts` 7개(실제 `RoomClient` 끊김 재전송 포함), 7회 + 문서 재실행 | `npx vitest run test/acceptance/c4.test.ts` |
| C5 | 8개 경로 무모델 재생 → 첫 방부터 도록까지, 잘못 쓴 효과도 시험 리셋 후 회복, 다음 장에서 이전 결과 실제 참조 | ✓ 통과 | 자동 테스트 — `c5.test.ts` 12개 + `npm run replay` 8/8(단언 2154개, 도록 해시 2회 일치) + 시드 1~400 전부(400경로 실행) | `npx vitest run test/acceptance/c5.test.ts` · `npm run replay` |
| C6 | 실제 두 사람이 역할을 바꿔 플레이 → 의외의 해석·현장 선택 설명 기록(클릭 수로 결론 금지) | — 미실시 | 자동화 대상 아님 → [`PLAYTEST.md`](PLAYTEST.md) 로 인계(기록지 빈 채) | — |

그 밖의 묶음:

| 묶음 | 판정 요약 | 절 |
|---|---|---|
| 방 서버 계약(중복·낡음·한 번 커밋·좌석별 투영·네임스페이스·입장 멱등·추측 제한·보안 헤더) | ✓ (RR-13 잔여 위험 1건은 §14) | §7 |
| 정보 분리·결정론·행동 목록·견고성 | ✓ | §8 |
| 파서·심사 | ◐ — 테스트한 표본은 모두 통과, 3차 적대 검토가 빈틈 5건을 찾음(미해결, §12) | §8·§12 |
| UI·접근성·레이아웃 | ✓ 대부분, ◐ 가로 화면 첫 행동 위치(LAND-1)·회전 때 이동 버튼 초점 유실(§12) | §9 |
| 기기(Android Chrome·iPad Safari) | 에뮬레이션 ✓/◐, **WebKit·실기기 ○ 미검증** | §10 |
| 브라우저 E2E | ✓ 6/6 시나리오, error 점검 190/190 | §11 |

## 3. 이 문서 작업 때 다시 실행한 결과 (출처: 문서, 2026-11-30 11:15~11:25 UTC)

환경은 §1 과 같다. `npm install` 은 이미 된 상태에서 실행했다. E2E 는 다른 작업자의 산출물(`e2e/out`)과 충돌하지 않도록 돌리지 않았다(§11 은 E2E 작업자 결과).

| 명령 | 관측 | 판정 |
|---|---|---|
| `npm run typecheck` | 오류 0, 종료 코드 0 (약 4.5초) | ✓ |
| `npm test` | 36파일 818개 통과, 실패 0 (22.67초) | ✓ |
| `npx vitest run --reporter=json` | 818/818 — 파일별 개수는 부록 A | ✓ |
| `npx vitest run test/acceptance` | 5파일 29개 통과 (C1 3 · C2 3 · C3 4 · C4 7 · C5 12) | ✓ |
| `npx vitest run test/regression test/replay` | 2파일 16개 통과 | ✓ |
| `npm run replay` | 8/8 경로, 단언 2154개(1회 1077), 도록 해시 2회 8/8 일치·경로별 모두 다름, 정보 분리 위반 0(과거 700개 메시지 5,490,232바이트 · 미래 652개 8,525,337바이트), 종료 코드 0 | ✓ |
| `npm run -s replay -- --json` | stdout 첫 글자 `{`, `JSON.parse` 성공, `ok: true`, 175,956바이트, stdout·stderr 에 `Warning` 0건 | ✓ |
| `npm run replay -- --write-doc` | 8/8, `docs/REPLAY.md` 를 다시 씀. 이전 판과 달라진 줄은 생성 시각·소요 ms 뿐(해시·명령 수·단언 수 같음) — 하네스 작업자 판으로 되돌려 둠 | ✓ |
| `npm run replay -- --routes ADE --seed 3` | ADE 통과, 도록 해시 `3d4ada75faec`(REPLAY.md 와 같음), 2회 일치 | ✓ |
| `npm run build` | 성공 — 85모듈, `index.js` 194.37 kB(gzip 72.91 kB), CSS 58.32 kB | ✓ |
| `CAGE_PORT=8851 CAGE_DB=<임시 파일> npm start` | `/healthz` 200 `ok`, `/` 200 `text/html`, `/ws` 426, 응답마다 `X-Content-Type-Options: nosniff`·`Referrer-Policy: no-referrer`·`X-Frame-Options: SAMEORIGIN`. 시작 안내에 이 컴퓨터·같은 와이파이 주소 출력. SIGTERM 으로 종료 확인 | ✓ |
| 같은 서버에 WebSocket 탐침(DOC-protocol-smoke, §7) | `create`·같은 nonce 재`create` 같은 방, `join`·같은 nonce 재`join` 새 키, nonce 없는 재`join` `seat_taken`, 없는 방 코드 `room_not_found`, 형식 틀린 nonce `bad_request`, 연습 없는 `claimAll` `bad_request`, 연습 `claimAll` 두 좌석, 응답 원문에 nonce 0건 | ✓ |
| `CAGE_PORT=8852 CAGE_CLIENT_PORT=5188 npm run dev` | 서버 `/healthz` 200, Vite `/` 200, Vite 프록시 `ws://localhost:5188/ws` 로 같은 탐침 통과, SIGINT 한 번에 둘 다 종료 | ✓ |
| 3차 적대 검토 결과 재현 탐침(`parseSentence` 직접 호출) | R3-PARSER-* 5건(부정 축약·금지어 오검출 2·우회·최소 근거 과소 계수)이 작업 트리에서 그대로 재현(§12) | ✕(미해결 확인) |

## 4. C1~C4 인수 테스트 — 검수 ID별 (test/acceptance)

공통 실행 환경: Linux 6.18.44 x86_64, Node v22.23.5, vitest 2.1.8, ws 8.18.0. 실제 방 서버 `startServer(port 0, 127.0.0.1, ':memory:' node:sqlite, cageAdapter 원본, 서버 난수 시드)`, 좌석마다 실제 WebSocket 1개(브라우저 없음). 엔진·RoomService 를 직접 부르지 않고 프로토콜만 거친다. 행동은 각 좌석 `view.actions` 에서만 고른다(예외: `draftPaper` 템플릿).
관측값은 2차 인수 작업자 기록이며 같은 테스트가 3차 작업 트리에서도 매번 통과했다(3차 하네스 7회, 문서 1회). 재현: `npx vitest run test/acceptance/c<n>.test.ts`.

| 검수 ID | 입력 | 관측 | 판정 | 근거 | 출처 |
|---|---|---|---|---|---|
| C1-1 | 방 2개. 과거 `rubWickInner` → A 방 갈림길·B 방 화로 받침대. 미래 새장 전 부위 조사 → A `광부들은 이 새장에 어둠을 잡아두었다` / B `광부들은 불이 죽으면 그 혼을 새에 담아 데리고 다녔다` + 인용(빗장 형태·안쪽 그을음·해당 받침대 맥락) → 심사·제출. 과거 A 갈림길 capture / B 화로 takeEmber → 갈림길 releaseBird → 드러난 기호의 발판 → 관문. 이어 2장 C·3장 E 로 도록까지(A 는 마당에서 어둠 방출) | 두 방 모두 meaningSource `auto`, 관문 통과, 도록 도달. 기능 A `dark_contain` ◐ ops [capture] / B `fire_spirit` ✦ ops [takeEmber, releaseBird]. 빚 [release_darkness] / [burn_mark](B 만 2장 탄 자국 벽돌). 지층 일기 '아빠가 갱도에서 밤 한 줌을 새장에 담아 왔다.' / '불이 꺼지려 하자 아빠가 불새를 새장에 데리고 다녔다.' 도록 최종 일기 '정오에 잠깐 밤이 왔다.' / '종루 벽돌에 불새가 스친 탄 자국이 아직 따뜻했다.' 시설 ['갈림길 바닥 표식','발판 관문'] / ['화로','갈림길 바닥 표식','발판 관문'] | ✓ | 자동 테스트 | 2차/acceptance |
| C1-2 | 과거 `rubWickOuter`(바깥) → 갈림길 받침대. 미래 두 기준 문장(인용: 형태 + soot@outer + 갈림길 맥락) → 심사·제출 시도. 복구: 과거 `rubWickInner` → inner 재조사 → 고쳐 쓰기 → 심사·제출 | 두 문장 모두 rejected·ritual. soot@outer 줄 role `neutral`, note '바깥 흔적은 안쪽 잔여물 근거가 될 수 없다', missing `[{trace, '동적 흔적(안쪽 그을음)'}]`, nextActions '바깥 흔적 대신 안쪽 흔적을 인용하라' 등. 제출 `not_approved`, 과거 grant null·신호 '제의용 도구, 재검토 대기'. 복구 뒤 inner `changed:true` → 재조사 → 승인 → grant dark_contain | ✓ | 자동 테스트 | 2차/acceptance |
| C1-3 | 같은 증거 묶음(형태 + soot@inner + 갈림길 맥락)으로 두 기준 문장 논문 2편 → 둘 다 심사 → B 제출 → A 제출 시도 → 화로·갈림길·발판으로 관문 | A approved·정설·[capture]. B approved·정설 아님(roles form/trace/neutral)·[takeEmber, releaseBird]. B 제출 뒤 A 제출 `wrong_phase`. 관문 통과, 전시 label '확정 학설', anecdote null | ✓ | 자동 테스트 | 2차/acceptance |
| C2-1 | 미래가 `draftPaper` meaning 을 직접 보냄: action teleport / target person / target exit / trigger forever | 4건 모두 `forbidden_slot` '사람·출구·승리·무한·순간이동·열쇠는 어떤 타일에도 없다.', 논문 0편. 미래 타일 라벨에 금지 낱말 없음 | ✓ | 자동 테스트 | 2차/acceptance |
| C2-2 | 안쪽 그을음·갈림길·전 부위 조사 뒤: '…순간이동했다' / '…사람을 집으로 돌려보냈다' / '이 새장은 만능 열쇠였다'(제목 '만능 열쇠였다') / 제목만 '만능 열쇠였다' / 기준 문장 A + 인용 [form, soot, soot, ctx]. 각각 심사·제출 시도. 이어 중복 논문을 정당한 인용으로 고침 → 기능 밖 op teleport → 발판 오답 → 정답 | 다섯 건 모두 rejected·ritual·제출 `not_approved`, 과거 grant null. 사유: '‘순간이동’은 작용 목록에 없다' / '사람·출구는 대상이 될 수 없다' / '‘만능’은 유한한 기능이 아니다 — 전시 제목으로만 보존'·'‘열쇠’는 작용·대상 목록에 없다 — 무엇이든 여는 도구는 없다' / '뜻(유물·작용·대상·발동 조건)이 확정되지 않았다' / '증거 ID 중복'(둘째 줄 invalid '같은 증거를 두 번 셀 수 없다'). 과거 원문에 금지 낱말 없음. 복구: dark_contain 정설, charges 1. useFunction teleport `invalid_payload`. 제목 '만능 열쇠였다' 는 전시 제목으로만 보존 | ✓ | 자동 테스트 | 2차/acceptance |
| C2-3 | 빗장을 조사하지 않고 정적 ID `cage.latch.form` 을 짐작해 인용 → 심사. 승인 뒤 시험 중 dark_residue 조사 → 되감기 → 가설 수정 → 사라진 ID 인용 → 심사 | 짐작 ID: role invalid '미래가 조사한 항목만 인용할 수 있다'(내용 비공개), missing form. 사라진 ID: '현재 지층에 없는 증거', 기각 | ✓ | 자동 테스트 | 2차/acceptance |
| C3-a | 과거는 흔적·받침대까지만. 미래 [심사·제출 → 재제출 → pressGate·useFunction 송신 → 가설 수정] ×3 | 재제출 `wrong_phase`, 미래 pressGate/useFunction `wrong_role`. 두 뷰 layers [], 확정 전시 0 | ✓ | 자동 테스트 | 2차/acceptance |
| C3-a2 | 과거가 흔적 없이 갈림길 받침대 → 미래 두 기준 문장(형태 + 갈림길 맥락) → sendHint rub → 과거 rubWickInner → 재조사·고쳐 쓰기·제출 | A '장소만으로 동적 흔적을 대신할 수 없다', B '동적 흔적 근거가 없다', 둘 다 `not_approved`. 과거가 받은 힌트는 {hintId, icon, id, label '문지르기', tick} 만. 흔적 뒤 승인 | ✓ | 자동 테스트 | 2차/acceptance |
| C3-b | 과거만: 입구·세 발판 pressGate(explore) → 흔적·받침대 → 세 발판 pressGate(excavate) → 미래 명령 송신 | pressGate 7회 모두 `no_function` '부여된 기능이 없다 — 관문은 승인된 학설의 기능으로만 열린다.' 미래 명령 `wrong_role` | ✓ | 자동 테스트 | 2차/acceptance |
| C3-c | 모호한 문장 '새장에 어둠과 불씨를 담아 다녔다' → 심사 → fire_spirit 후보 선택 → 제출. 과거 불씨 없이 발판 → 화로 takeEmber → 갈림길 releaseBird → 오답 발판 → 정답 | 후보 2개, 선택 전 rejected('후보 가운데 하나를 고르세요'). 선택 뒤 grant fire_spirit. 관문: '표식을 아직 읽지 못했다.' → '발판이 꿈쩍하지 않는다.' → 통과 | ✓ | 자동 테스트 | 2차/acceptance |
| C4-a | A 방 시험 중 [capture → 미래 inner 조사 → resetTrial] ×2 → capture → 관문 → advance. B 방 takeEmber → reset → takeEmber·releaseBird → reset → 정상 → 관문 → advance | A: 되감기마다 위치·그릇 어둠 0·칸 어둠 1·revealed []·dark_residue 사라짐·chargesLeft 1, 미래 증거 present:false. 관문 뒤 빚 1개, 2장 debts ['release_darkness:open'], 새장 어둠 1. B: 불씨 2→1→(되감기)2…→관문 뒤 1, 2장 ['burn_mark:open'], 벽돌 1개 | ✓ | 자동 테스트 | 2차/acceptance |
| C4-b | 관문 통과(버전 15→16) 뒤 옛 expectedVersion 15 로 과거 move·미래 draftPaper. 최신 버전으로 옛 논문 submit/review/draft·requestRevision·pressGate. advance 뒤 옛 논문 명령 | 옛 버전: `stale` + 각 좌석 최신 뷰, 버전 불변. 최신 버전: 모두 `already_fixed`. 2장에서도 `already_fixed`. 확정 전시 1·지층 1 | ✓ | 자동 테스트 | 2차/acceptance |
| C4-c | 관문(commandId `gate-press-once`) 직후 두 좌석 소켓 close → 새 소켓 resume → 같은 commandId·옛 버전 재전송 → 새 commandId pressGate → 침입 소켓 join·남의 키 resume·다른 gameId → 원문 검사 | resume: 같은 좌석·키·version 16·phase gate·지층 1·전시 1. 재전송 `duplicate:true`, 미래에 새 view 0. 새 commandId `already_fixed`. 침입: `seat_taken` ×2·`bad_reconnect_key` ×2·`unknown_game`. 미래 원문 24건에 표식 기호·이름·원값·과거 전용 칸 이름·과거 전용 키 0, 과거 원문 27건에 논문 원문·제목·미래 전용 키 0(대조군에서는 실제로 있음) | ✓ | 자동 테스트 | 2차/acceptance |
| C4-d | BDF 세 장 전체(잘못 쓰기·되감기 포함), 장 경계별 원문 검사 | 미래 원문(도록 전 87건): 장별 비밀 기호·이름·과거 칸 이름 0. 과거 원문(89건): 논문 원문·제목·미래 전용 키 0. 2장 벽돌 맥락의 1장 표식 이름은 설계상 증거(§6) | ✓ | 자동 테스트 | 2차/acceptance |
| C4-e | 심사 통과 뒤 과거 rubWickOuter → 미래 submitPaper → 재조사·재심사·제출 | stamp 3→4, outer changed, 논문 status `stale`, 제출 `stale_review`, 재심사 뒤 제출 성공 | ✓ | 자동 테스트 | 2차/acceptance |
| C4-f | 시험 중 과거 move·미래 sendHint 를 같은 expectedVersion 으로 동시에. 같은 과거 좌석 두 소켓이 같은 commandId pressGate 동시에 | 동시 전송 ['committed','stale']. 쌍 소켓 둘 다 committed v18, 하나만 `duplicate:true`. 확정 전시 1·지층 1 | ✓ | 자동 테스트 | 2차/acceptance |
| C4-g | 실제 `RoomClient`(Node, ws 주입) resume → `send('pressGate')` 직후 소켓 terminate → 자동 재접속·같은 commandId 재전송 | receipt committed, 방 버전 +1 한 번, 확정 전시 1·지층 1. `duplicate:true` 는 관측값(끊김 시점에 따라 새 커밋일 수 있어 단언하지 않음 — '한 번만 커밋'은 단언) | ✓ | 자동 테스트 | 2차/acceptance |
| C1 · C2 · C3 · C4 (3차 재확인) | 3차 작업 트리에서 `npx vitest run test/acceptance` 5회 반복 + 전체 실행 2회 | 7회 모두 C1 3/3 · C2 3/3 · C3 4/4 · C4 7/7 (C4 는 claimNonce 가 들어간 실제 RoomClient 포함) | ✓ | 자동 테스트 | 3차/harness-regression |

## 5. C5 — 8경로 전수 (test/acceptance/c5.test.ts · npm run replay)

### 5.1 인수 테스트 c5 (서버 난수 시드)

| 검수 ID | 실행 환경 | 입력 | 관측 | 판정 | 근거 | 출처 |
|---|---|---|---|---|---|---|
| C5-8경로 | §4 공통 환경, 경로마다 방 1개(서버 1개 공유), 실행마다 비밀 값 다름 | ACE·ACF·ADE·ADF·BCE·BCF·BDE·BDF. 장마다 잘못 쓰기 → 모든 관문 선택지 pressGate → resetTrial → 정상(1장 A 통로 담기 / B 화로·입구 빛새 낭비, 2장 C 계단 공명 ×2 / D 계단 반사 ×2, 3장 E 우물·수로 물 낭비 / F 우물·신호대 거르기). 어둠 방출 ACE 마당 · ACF 종실 · ADE 창턱 · ADF 시험 중 마당 → 되감기 → 레버 벽 | 8경로 모두 ended, 두 좌석 catalog 동일, 확정 전시 정확히 3개, 경로당 명령 73~119건·되감기 3~4회. 낭비 사건은 도록 0건. 2장 검은 띠 맥락에 방출 칸 이름, 탄 자국 면 = 1장 표식. 3장 이월 청동판 vibration@rim(C)/light_mark@inner(D), 마지막 신호·맺음말이 2장 기능을 따름. '정오에 잠깐 밤이 왔다'는 ACE·ADE 뿐(시험 중 마당 방출을 되감은 ADF 에는 없음). 2차 10회 반복 모두 통과 | ✓ | 자동 테스트 | 2차/acceptance |
| C5-추가 | 같음 | ADE 에서 관측 틈(dim, 반사 표적)에 방출. BCF 에서 벽돌을 늦게 읽음: 레버 pressGate → 시험 중 벽돌 조사 → resetTrial → 공명 → 레버 | 지속 어둠이 있어도 반사로 걸쇠 공개 → 통과(정오 일기 없음). BCF: `debt_open` → 조사로 resolved → 되감은 뒤에도 resolved 유지 → 통과 | ✓ | 자동 테스트 | 2차/acceptance |
| C5 (3차 재확인) | Linux 6.18.44 · Node v22.23.5 · vitest 2.1.8 · ws 8.18.0 · port 0 :memory: | c5.test.ts 12개, 5회 + 전체 2회 | 7회 모두 12/12 | ✓ | 자동 테스트 | 3차/harness-regression |

### 5.2 리플레이 경로별 (시드 고정)

실행 환경: Linux 6.18.44 x86_64 · Node v22.23.5 · tsx 4.19.2 · `npm run replay` · 경로마다 새 `startServer(port 0, :memory:)` + 시드 고정 어댑터(`scripts/lib/seededAdapter.ts` — 방 생성 옵션 `replaySeed` 로 시드만 고정, apply·view 는 원본 cageAdapter), WS 두 좌석. 각 봇은 **자기 소켓이 받은 뷰만** 본다(공유 값은 방 버전 숫자뿐). 대본: `scripts/lib/routes.ts`(2차부터 바뀌지 않음). 장마다 엉뚱한 곳 사용 → 관문 거절 → 되감기 → 회복. 상세 표: [`REPLAY.md`](REPLAY.md).
3차 콘텐츠 변경(1장 소개문 실명·인물·3장 청동판 라벨·승인 문장 규칙)으로 도록 해시가 2차(예: ACE `cd21bf391db7…`)와 달라졌고, 3차 회귀 단언을 더해 1회 단언 수가 936개(2차 보고 1872/2회)에서 1077개(2154/2회)로 늘었다. 아래는 3차 값이며 문서 재실행(§3)과 같다.

| 검수 ID | 입력(대본) | 관측(3차) | 판정 | 근거 | 재현 · 출처 |
|---|---|---|---|---|---|
| C5-route-ACE | 시드 1. 1장 A(갈림길 담기, 엉뚱하게 통로 담기) → 2장 탐색 중 종루 마당(햇빛) 방출 → C 타일 {plate,resonate,sound,on_strike}(엉뚱하게 계단 울림) → 3장 E 문장 '광부들은 그릇으로 물을 날랐다' + 후보 선택(엉뚱하게 수로에 붓기) | 통과. 명령 88(60/28), 단언 131, 되감기 1/1/1, 마당 방출(햇빛 칸), '정오에 잠깐 밤이 왔다' 있음, 3장 시설 청동판(공명). 도록 해시 `938a63f4be15…` 2회 같음 | ✓ | 자동 테스트 | `npm run replay -- --routes ACE --seed 1` |
| C5-route-ACF | 시드 2. 2장 시험 중 마당 방출 → 미래 재조사 → 엉뚱한 울림 → 되감기(방출 취소) → 나선 계단 재방출. 3장 F 타일 {bowl,filter,muddy_water,on_pour} | 통과. 명령 73(43/30), 단언 138, 되감기 뒤 빚 open·새장 어둠 1 복원·첫 검은 띠 present=false, 일기는 나선 계단만. 해시 `7cd84da31901…` 2회 같음 | ✓ | 자동 테스트 | `npm run replay -- --routes ACF --seed 2` |
| C5-route-ADE | 시드 3. 2장 창턱(햇빛) 방출 → D 원문 '수로의 노래를 부르던 판'(사전에 없음) + 타일 {plate,reflect,light,on_sunlight} → 3장 E | 통과. 명령 88(60/28), 단언 133. 2장 D 원문은 전시 제목으로 보존, **승인 문장 = '광부들은 해가 비치면 청동판으로 빛을 비추었다.'**(타일 문장), 3장 E 승인 문장 = 원문, 마지막 신호 '(종루에서 고착된 ◇ 반사)'. 해시 `3d4ada75faec…` 2회 같음 | ✓ | 자동 테스트 | `npm run replay -- --routes ADE --seed 3` |
| C5-route-ADF | 시드 4. 2장 관측 틈(그늘, 반사 표적) 방출 → D → 3장 F | 통과. 명령 68(40/28), 단언 133, 어둠이 고인 관측 틈으로도 반사가 걸쇠를 드러냄. 해시 `c2781ba423cb…` 2회 같음 | ✓ | 자동 테스트 | `npm run replay -- --routes ADF --seed 4` |
| C5-route-BCE | 시드 5. 1장 B(화로 받침대, 엉뚱하게 화로에서 빛새 놓침) → 2장 미래가 벽돌 윗면 화살을 읽고 그 면 조사 → C → 3장 E | 통과. 명령 96(66/30), 단언 132, 탄 자국 → 서쪽 면 조사로 빚 회수, 이월 새장에서 ember_scorch@inner. 해시 `375b4922a27a…` 2회 같음 | ✓ | 자동 테스트 | `npm run replay -- --routes BCE --seed 5` |
| C5-route-BCF | 시드 6. 2장 화살이 가리키지 않는 동쪽 면을 먼저 조사 → 북쪽 면 → C → 3장 F | 통과. 명령 75(44/31), 단언 133, 다른 면 조사로는 빚 그대로, 3장 시설 청동판(공명), 사건 '(종루에서 고착된 ◎ 공명)'. 해시 `9451ee59d395…` 2회 같음 | ✓ | 자동 테스트 | `npm run replay -- --routes BCF --seed 6` |
| C5-route-BDE | 시드 7. 1장 B → 2장 벽돌 동쪽 면 → D → 3장 E | 통과. 명령 96(66/30), 단언 134. 해시 `ad3053c5d246…` 2회 같음 | ✓ | 자동 테스트 | `npm run replay -- --routes BDE --seed 7` |
| C5-route-BDF | 시드 8. 1장 먼저 형태+화로 맥락만 인용 → 기각 → 같은 논문에 안쪽 그을음을 더해 승인 → B → 2장 D → 3장 F | 통과. 명령 76(44/32), 단언 143. 첫 심사 rejected·missing trace·'장소만으로…'·ritual 전시, 과거에는 신호 ritual 만. **기각 심사서에 선택 줄('정설 요건 — 선택') 없음**. 해시 `e9e63d6290de…` 2회 같음 | ✓ | 자동 테스트 | `npm run replay -- --routes BDF --seed 8` |
| C5-determinism | 경로마다 새 :memory: 서버 2회 — `npm run replay`(시드 1~8, 2회) · `--seed 31`(2회) · `--seed 0/50/101/977/123456 --once` · `--server-seed --once` · `--seed 9..393`(간격 8) `--once` 49회(3차 수정 전·후 각각) | 도록 해시 8/8 일치, 경로별 해시 모두 다름(시드 1·31). 시드 1~400 전부(400경로 실행)·서버 시드 모두 통과, 실패 0. 감사 위반 0 | ✓ | 자동 테스트 | 3차/harness-regression |
| C5-info-audit | 리플레이 각 좌석이 도록 전까지 받은 원문 전부 | 과거 700개 메시지 5,490,232바이트 위반 0(미래 원문·제목·미래 전용 필드·미래 피드 없음). 미래 652개 8,525,337바이트 위반 0(비밀 기호 ▲●■ⅠⅡⅢ★◆✚·걸쇠 이름·1장 표식 이름·과거 전용 필드·과거 피드·**인물(`person:`·☺·인물 라벨·'사람은 기능의 대상이 아니다')** 없음). 음성 대조: 상대 원문을 넣으면 반드시 잡힘 | ✓ | 자동 테스트 | 3차/harness-regression, 문서 재실행 |
| REPLAY-json | `npm run -s replay -- --json > out 2> err` | stdout 첫 글자 `{`, `JSON.parse` 성공, ok=true, Warning 0건, 진행 기록은 stderr 로만. 크기: 3차 하네스 보고 141,392바이트, 문서 재실행 175,956바이트(차이의 원인은 확인하지 않았다 — 판정은 형식·ok 값으로만) | ✓ | 자동 테스트 | 3차/harness-regression, 문서 |

## 6. 3차 회귀 · 전체 테스트

| 검수 ID | 실행 환경 | 입력 | 관측 | 판정 | 근거 | 출처 |
|---|---|---|---|---|---|---|
| WAVE3-WS | Linux 6.18.44 · Node v22.23.5 · vitest 2.1.8 · ws 8.18.0 · port 0 :memory: · WS 두 좌석 | `test/regression/wave3.ws.test.ts` 2개: ① RR-14(본편 `claimAll` → `bad_request`·메시지에 '연습' / 연습 `claimAll` → 두 좌석 서로 다른 키) ② 1장 한 방: 인물은 과거 지도에만 · '…틈에 넣었다' 는 후보 없음·자동 채택 없음·원문이 제목·심사 '추정' 사유로 기각·기각 심사서에 선택 줄 없음 · Q-1 금지 문장 기각 뒤 displayName 은 미확정 이름 · 타일 확정 + 형태·흔적만 인용 → 승인·정설 아님·missing `[{context, MISSING_CONTEXT_OPTIONAL}]`·제출 가능·displayName = 그 논문 제목 · 관문 뒤 확정 전시 text = renderMeaning, title = 원문 · 미래 원문 전체에 인물 문자열 0(과거 원문에는 있음) | 5회 + 전체 2회 모두 2/2. 문서 재실행 2/2 | ✓ | 자동 테스트 | 3차/harness-regression |
| FULL-vitest | Linux 6.18.44 · Node v22.23.5 · vitest 2.1.8 (environment node, testTimeout 30s) | `npx vitest run` | 3차 하네스: 수정 전 35파일 816개 → 회귀 파일 추가 뒤 36파일 818개, 실패 0. 문서 재실행: 36파일 818개(부록 A) | ✓ | 자동 테스트 | 3차/harness-regression, 문서 |
| TSC-BUILD | TypeScript 5.6.3 · Vite 5.4.11 | `npx tsc -p tsconfig.json --noEmit` · `npx tsx apps/client/src/dev/past/gen-fixtures.ts` · `npm run build` | tsc 오류 0, 개발 하네스 고정 뷰 9개 재생성(옛 소개문 0곳, 인물 포함), 빌드 성공(85모듈, js 194.37 kB, css 58.32 kB) | ✓ | 자동 테스트 | 3차/harness-regression, 문서 |
| REVIEW-new-tests-catch-defects | 코드 읽기만(`git show 891a5cb` 소스와 현재 테스트 대조, 실행하지 않음) | wave3.rules SA-R73 · room-core claim-nonce RR-13 · wave3.parser 최소 근거 · client session-errors 'closed' 토스트 · test/regression/wave3.ws | 다섯 테스트 모두 예전 코드에서는 핵심 단언이 실패하는 구조(라벨·시설·기본 문구 / 3인자 join → seat_taken / 추정 후보 생성 / catch 에서 무조건 토스트 / claimAll 허용·아무 제목·원문 승인 문장·missing []·인물 없음). 단 `past-layout.test` 회전 3개와 `labels-ko.test` 는 소스 정규식 검사라 동작 검증이 아니다 | ◐ | 미검증(코드 읽기) | 3차/harness-regression |
| E2E-old-build-compare | Chromium 158 헤드리스, 같은 E2E 하네스·같은 서버(작업 트리), 클라이언트만 `891a5cb` 빌드(`node e2e/run.mjs --dist <폴더>`) | S1~S6 | 2/6 통과(exit 1): 좁은 배치 첫 행동 1.56화면, `tick` 남음, claimNonce 안 보냄, 낱말 중간 줄바꿈 24+2곳, 회전 때 대화 사라짐, 부정문 상태 줄 없음 — 새 회귀 점검이 예전 결함을 잡는다 | ✓ | 자동 테스트 | 3차/e2e |

## 7. 방 서버 (room-core · apps/server · RoomClient)

공통 실행 환경(2차): Linux 6.18.44 x86_64, Node v22.23.5, vitest 2.1.8. 서비스 단위는 MemoryStore·SqliteStore(:memory: 및 임시 파일 DB) 각각, 서버 단위는 실제 HTTP+WS 서버(127.0.0.1, port 0), 테스트용 가짜 비밀 게임(red/blue) 포함.
테스트 위치: `packages/room-core/test/{service,review.service,claim-nonce,codes}.test.ts`, `apps/server/test/{server,review.server,review.client,claim-nonce.server}.test.ts`. 재현: `npx vitest run packages/room-core apps/server`.

| 검수 ID | 입력 | 관측 | 판정 | 근거 | 출처 |
|---|---|---|---|---|---|
| ROOM-dedup-before-version | red 가 commandId `r-rej` 거부 뒤 같은 ID 를 맞는 payload·버전으로 재전송. blue 커밋 뒤 red 의 v0 명령 stale, 같은 ID 를 최신 버전으로 재시도. WS 판(같은 좌석 다른 탭이 낡은 버전으로 재전송) | 모두 처음 영수증(`duplicate:true`), 상태·버전 불변. stale 재전송의 영수증 version 은 처음 값, 뷰는 그 시점 최신. 새 commandId + 최신 버전이면 커밋. WS 재전송에서 상대 소켓에 view 재발행 0건 | ✓ | 자동 테스트 | 2차/review-room |
| ROOM-dedup-key | 같은 commandId 를 다른 좌석·다른 방·다른 게임에서 전송 | 4건 모두 별개 커밋. 영수증 키 (gameId, roomId, seatId, commandId) | ✓ | 자동 테스트 | 2차/review-room |
| ROOM-stale-latest-view | 같은 expectedVersion 경쟁, RoomClient 낡은 버전 전송 후 다음 send | 진 쪽 stale + 자기 좌석 최신 뷰(상대 비밀 없음). RoomClient 는 다음 send 를 새 commandId 로 커밋 | ✓ | 자동 테스트 | 2차/review-room |
| ROOM-commit-once | ① 같은 버전 동시 명령(서비스·WS) ② SQLite 트리거로 receipts INSERT·rooms UPDATE 실패 주입 ③ 같은 파일 DB 의 두 서비스(두 프로세스 흉내) CAS 경쟁 ④ 어댑터 events 에 BigInt·순환·함수 | ① 하나만 committed ② 상태·버전·영수증 모두 롤백 ③ 진 쪽 stale + 최신 뷰, 같은 좌석·같은 ID 면 duplicate ④ 고치기 전 Memory 부분 커밋·SQLite raw 예외 → 고친 뒤 internal 거부 영수증 | ✓ | 자동 테스트 | 2차/review-room |
| ROOM-per-seat-projection | 실제 WS 서버, 소켓 3개(red 탭1, red 탭2=resume, blue). blue 비밀 쪽지 커밋, red 탭1 커밋. 받은 원문 프레임 전부 검사 | 영수증·사건은 보낸 소켓에만. red 탭2 receipt 0건. blue 는 자기 투영만. 어느 소켓에도 상대 비밀·키·키 해시 없음. presence 는 좌석별 {claimed, connected} 만 | ✓ | 자동 테스트 | 2차/review-room |
| ROOM-namespace | 다른 gameId 로 같은 방 코드 join·resume, 다른 게임 세션 자칭 cmd, roomId 위조, 미입장 소켓 cmd | `room_not_found`, `unknown_game`, `wrong_room`, `not_joined`. 대상 방 버전 불변 | ✓ | 자동 테스트 | 2차/review-room |
| ROOM-reconnect-key | claimAll 방 40개(키 80개) 형식·분포·해시. 해시·대문자·잘린 키·상대 키·방 코드로 resume. 점유 좌석에 방 코드로 join. 없는 코드로 12회 join(guessLimit {max:8, windowMs:600}) | 키 80개 모두 서로 다른 64자 hex, 저장소에는 sha256 만. 변형 키 모두 `bad_reconnect_key`. 점유 좌석 `seat_taken`. 추측: 8회까지 `room_not_found`, 이후 `rate_limited`(맞는 코드·새 소켓도). resume 은 막지 않음. 창이 지나면 join 성공 | ✓ | 자동 테스트 | 2차/review-room |
| ROOM-resume-latest | 상대 커밋 뒤 resume, RoomClient.resume, 브라우저(Chromium 158)에서 서버 재시작 뒤 자동 복귀·로비 이어하기 | 같은 좌석 최신 뷰, 상대 비밀·키 없음. resume 프레임 1개. 브라우저 자동 복귀 뒤 명령 committed | ✓ | 자동 테스트 | 2차/review-room |
| ROOM-client-resend | 끊긴 동안 send / 커밋 후 receipt 버리고 강제 종료 / 복귀 응답 전 send / 재전송 원문 비교 | 재연결 소켓에서 resume → cmd 순서로 같은 commandId 1회, `duplicate:true` 로 끝나고 커밋 1회, 다음 명령은 새 commandId, 재전송 commandId·expectedVersion 동일 | ✓ | 자동 테스트 | 2차/review-room |
| ROOM-client-resume-fail | 서버가 빈 :memory: 로 재시작된 동안 send, 틀린 키 resume, 자동 복귀 internal, 브라우저에서 빈 DB 재시작 뒤 이동 | send 가 `room_not_found` 로 거절, 상태 closed, 알림 1회, 새 소켓 없음. 틀린 키는 resume 1회로 거절. internal 이면 백오프 재접속. 브라우저: 토스트·닫힘 배너·재연결 멈춤 | ✓ | 자동 테스트 | 2차/review-room |
| ROOM-client-close | 명령 대기 중 close(), 재연결 대기 중 close() | 대기 명령 `closed`, 상태 closed, 새 소켓 없음 | ✓ | 자동 테스트 | 2차/review-room |
| ROOM-client-old-view | joined v3 뒤 view v2·v5·v4 주입 | v2·v4 무시, v5 만 | ✓ | 자동 테스트 | 2차/review-room |
| ROOM-client-disconnect | 응답 전에 끊긴 입장·생성 요청 | 3차 계약: 같은 nonce 로 한 번 재시도한 뒤에도 끊기면 `disconnected`(2차 기대값 '바로 disconnected' 에서 의도적으로 바뀜, 방 코드는 테스트 격리용으로 `HJKLM`) | ✓ | 자동 테스트 | 3차/room-server, 3차/harness-regression |
| ROOM-input-fuzz | 깨진·이상한 프레임 33종(빈 문자열·null·__proto__·타입 틀린 필드·3만 단계 중첩·깨진 UTF-8·바이너리 JSON 등) | 모두 오류(bad_request 등)로 답하고 소켓 유지, Object.prototype 오염 없음, 이후 정상 명령 커밋 | ✓ | 자동 테스트 | 2차/review-room |
| ROOM-huge-frame | 200KB ping, 1MB 바이너리 프레임(MESSAGE_LIMIT 64KB, maxPayload 256KB) | 200KB 는 bad_request 후 같은 소켓 정상, 1MB 는 1009 로 끊김, 새 연결 정상 | ✓ | 자동 테스트 | 2차/review-room |
| ROOM-static-traversal | `/../x`, `%2e%2e`, 이중 인코딩, `%5c`, `%00`, `/.env`, 빌드 폴더 안 심볼릭 링크 등 | 고치기 전 심볼릭 링크로 바깥 내용 200 → 지금 바깥 내용·.env 노출 0 | ✓ | 자동 테스트 | 2차/review-room |
| ROOM-security-headers | GET `/`·`/index.html`·자산·SPA 경로·`/missing.js`·`/healthz`(GET·HEAD·POST)·`/ws`·경로 탈출 | 모든 응답에 nosniff·`Referrer-Policy: no-referrer`·`X-Frame-Options: SAMEORIGIN`. 문서 재실행(`npm start`)에서도 `/healthz`·`/` 확인 | ✓ | 자동 테스트 + 수동 스크립트(문서) | 2차/review-room, 문서 |
| ROOM-join-view-json | 뷰에 BigInt 가 섞인 어댑터로 join·claimAll create | 고치기 전 응답 없음·좌석 잠김 → 지금 internal, 좌석 미점유 | ✓ | 자동 테스트 | 2차/review-room |
| ROOM-client-browser-smoke | Playwright 1.63.0 · Chromium 158 헤드리스(412×915 과거, 810×1080 미래 — 기기 프로필 아님), 전용 빌드, 서버를 파일 DB → 같은 포트 재시작 → 빈 DB 재시작. 방 만들기·코드 입장 → 이동 → 재시작 → 이동 → 새 페이지 이어하기 → 방 없이 재시작 → 이동 | 자동 복귀 resume 각 1개, 복귀 뒤 명령 committed, 방 사라짐에 토스트·닫힘 배너·재연결 멈춤 | ✓ | 수동 스크립트 | 2차/review-room |
| ROOM-claim-nonce-join (RR-13) | 서비스(Memory·SQLite) + 실제 서버 + RoomClient(실제·가짜 소켓)에서 같은 nonce 재입장 / 없는·다른 nonce / 10분 경과 / 형식 틀림 / 만료 방 / RoomClient 첫 `joined` 유실·두 번 유실 / 재시도 중 close() / 재시도 응답이 서버 오류 / 틀린 nonce 의 seat_taken 이 추측 카운트에 들어가는지 | 같은 nonce → 새 키(이전 키 무효)·같은 JoinResult·점유 시각 그대로. 없음·다름·경과 → `seat_taken`(같은 문장). 형식 틀림 → `bad_request`(좌석 미점유). 만료 → `room_expired`. RoomClient 는 한 번 자동 재시도로 앉고, 두 번 유실이면 `disconnected` 후 같은 탭에서 다시 누르면 같은 nonce 로 되찾음. close() 뒤 재시도 없음. 틀린 nonce 는 `rate_limited` 카운트 아님. nonce 원문은 어떤 응답에도 없음 | ✓ | 자동 테스트 — `claim-nonce.test.ts` 25/25, `claim-nonce.server.test.ts` 12/12(문서 재실행) | 3차/room-server |
| ROOM-claim-nonce-create (RR-13) | 같은 nonce 재생성 / claimAll 응답 유실 / 같은 nonce 다른 옵션 / 경과 / 좌석 일부만 점유된 채 실패 | 같은 방(새 방 없음), claimAll 이면 모든 좌석 새 키(이전 키 무효), 일부 점유 방도 마저 점유. 다른 옵션·경과 → `bad_request`. RoomClient.create 유실 → 같은 방 하나만 생김 | ✓ | 자동 테스트 | 3차/room-server |
| ROOM-schema-v2 | v1 파일 DB(테스트 도우미 `packages/room-core/test/helpers/v1db.ts`)를 SqliteStore·`startServer({dbPath})` 로 열기, 다시 열기, user_version 3 DB, 두 서비스 경합 | 열면서 v2 로 이전(같은 트랜잭션), 다시 열어도 그대로, 기존 좌석은 옛 키로 복귀·중복 영수증 그대로·nonce 로 못 가져감, 더 새 스키마는 열지 않음 | ✓ | 자동 테스트 | 3차/room-server |
| ROOM-server-options | `StartServerOptions.serviceOptions` 로 난수원 전달 | 방 코드·roomId 재현, 기존 호출 그대로 | ✓ | 자동 테스트 | 3차/room-server |
| ROOM-claimAll-practice (RR-14) | `normalizeOptions` 직접, RoomService+MemoryStore, 실제 서버 WS | 본편 `claimAll` → 한국어 오류·`bad_request`(메시지에 '연습'), 연습 `claimAll` → 두 좌석 점유 | ✓ | 자동 테스트 — `wave3.rules.test.ts` 2개, `wave3.ws.test.ts` | 3차/rules-content, 3차/harness-regression |
| DOC-protocol-smoke | `npm start`(8851, 임시 파일 DB)·`npm run dev`(Vite 5188 프록시)에 저장소 `ws` 패키지로 탐침 스크립트 | `create`(nonce)·같은 nonce `create` → 같은 roomId. `join`(nonce) → 키 64자. 다른 소켓 nonce 없이 같은 좌석 → `seat_taken`. 같은 nonce → `joined`·새 키. `ZZZZZ` → `room_not_found`. nonce `XYZ` → `bad_request`. `{claimAll:true}` → `bad_request` "방 옵션이 잘못되었다: 옵션 'claimAll'(두 좌석 한꺼번에 차지)은 1인 연습(practice)에서만 쓸 수 있다." `{practice:true, claimAll:true}` → claimed [past, future]. 받은 응답 원문에 보낸 nonce 0건 | ✓ | 수동 스크립트 | 문서 |

## 8. 규칙·정보 분리·결정론·파서·심사

공통 실행 환경(2차 review-game·3차 rules-content·parser-judge): Linux 6.18 · Node v22.23.5 · Vitest 2.1.8, 엔진 직접 호출(서버·브라우저 없음).
테스트 위치: `packages/game-cage/test/review.{info,rules,parser,robust}.test.ts`(2차), `wave3.rules.test.ts`·`wave3.parser.test.ts`(3차), `engine.*`·`judge`·`parser`·`views.test.ts`(1차). 재현: `npx vitest run packages/game-cage`.

### 8.1 정보 분리·결정론·행동 목록·견고성

| 검수 ID | 입력 | 관측 | 판정 | 근거 | 출처 |
|---|---|---|---|---|---|
| INFO-future-view | 28개 시나리오(8경로×기본·엉뚱한 곳+되감기, 어둠 경로×계단 방출·시험 중 창턱 방출, 연습 A·B, 기각·힌트·가설 수정 A·B)의 대본 중간 상태 1,757개 + 결정론 난수 분기 상태 4,961개. 과거 비공개 상태(위치·칸·자원·내용물·revealed·secrets·과거 피드·시험 사건·스냅숏·지층 data)를 교란하고 미래 뷰 비교 + 문자열 스캔 | 위반 0건(설계상 예외: 받침대·검은 띠 맥락 속 칸 이름, 2장 벽돌 맥락 속 1장 표식 이름). 스캐너가 심어 둔 누출을 잡음 | ✓ | 자동 테스트 — `review.info.test.ts` 65개 | 2차/review-game |
| INFO-past-view | 같은 상태 집합, 미래 비공개 상태(원문·제목·인용·파서 결과·심사서·조사 목록·미래 피드·전시 문구) 교란 + 키·원문 스캔 | 위반 0건. 과거는 reviewSignal(none/pending/ritual/approved)과 기능 아이콘·동작만 | ✓ | 자동 테스트 | 2차/review-game |
| INFO-person (SA-R51) | 2개 경로의 모든 중간 상태에서 인물 태그를 지우고 같은 명령열 재실행. 미래 뷰·도록 스캔 | 상태·두 역할 listActions·미래 뷰·인물 항목을 뺀 과거 뷰가 글자 하나까지 같음. 미래 뷰·도록에 `person:`·☺·인물 라벨 0 | ✓ | 자동 테스트 — `wave3.rules.test.ts` SA-R51 5개 | 3차/rules-content |
| DET-grep | `packages/game-cage/src` 에서 Date·Math.random·performance·crypto·localeCompare·Intl.·toLocale·setTimeout·process. 검색 | 주석 2줄 말고 0건 | ✓ | 수동 스크립트 | 2차/review-game |
| DET-replay | 28개 시나리오 명령 기록을 같은 시드 새 상태에 다시 적용, listActions 전 행동 적용 전후 입력 상태 비교 | 모든 단계 상태 JSON·두 뷰 JSON 일치, applyCommand 는 입력 상태를 바꾸지 않음. 3차: 3장 관문 포함 ADF 재생 일치(`wave3.rules` 결정론) | ✓ | 자동 테스트 | 2차/review-game, 3차/rules-content |
| DET-seed | seed 0..(최대 20000) secrets 분포, 비정상 시드(-1, 3.7, NaN, Infinity, 2^32-1) | 표식×걸쇠×문양×기둥 162/162 조합, 정답 기둥 방향 9/9, 비정상 시드도 정수로 정규화·결정론 | ✓ | 자동 테스트 | 2차/review-game |
| ACT-listActions-dryrun | 대본 상태 1,757개 × 두 역할의 모든 ActionView 를 실제 적용 + 난수 분기 + 논문 12편 상태 | 수정 전 논문 12편에서 draftPaper 템플릿 불일치(BUG-actions-draft-limit) → 수정 후 불일치 0, 비활성 행동은 모두 이유 있음 | ✓ | 자동 테스트 | 2차/review-game |
| ROBUST-payload-fuzz | 상태 10개 × 명령 17종 × payload 331종 × 두 역할 = 112,540회 | 예외 0, 거부 코드 모두 RuleErrorCode, 입력 상태 불변, 프로토타입 오염 없음 | ✓ | 자동 테스트 — `review.robust.test.ts` | 2차/review-game |

### 8.2 규칙

| 검수 ID | 입력 | 관측 | 판정 | 근거 | 출처 |
|---|---|---|---|---|---|
| RULE-trace-softlock | rubWickOuter ×40 → rubWickInner, rubWickInner ×40 → A/B 시험(되감기·가설 수정 포함), 2장 hangAndStrike·polishInner 각 ×40 | 수정 전 5개 테스트가 '자리가 없다'로 영구히 막힘 → 수정 후 모두 관문 통과, 키당 8개·총 16개 이하, 초과 동작은 비활성 + 이유 | ✓ | 자동 테스트 | 2차/review-game |
| RULE-dictionary-only | 유물 4 × 작용 8 × 대상 8 × 조건 7 = 1,792개 뜻 | 근거 사전 조합만 승인·functionId 정확, 사전 밖은 모두 기각·사유·다음 행동 | ✓ | 자동 테스트 | 2차/review-game |
| RULE-evidence-roles | 6기능마다 형태만·흔적만·맥락만·형태+맥락·같은 흔적 두 번·같은 형태 두 번·형태+흔적·형태+흔적+맥락, 바깥 그을음 | 앞의 6종 기각, 형태+맥락은 '장소만으로…', 중복 둘째 줄 invalid, 형태+흔적 승인(정설 아님), 맥락을 더하면 정설, 바깥 그을음 neutral | ✓ | 자동 테스트 | 2차/review-game |
| RULE-range-table | 6기능 × 장의 모든 칸 위치 × 모든 op × (대상 없음 + 모든 칸) | 범위 밖 `out_of_range`, 대상 없음 `invalid_payload`, 반사는 햇빛 칸에서만 `not_here`, 예상 밖 코드 0 | ✓ | 자동 테스트 | 2차/review-game |
| RULE-ritual-no-cost | '이 새장은 만능 열쇠였다' 30회 심사 → 기준 문장으로 고침 | 30회 모두 ritual, 제의용 전시 1개 유지 → 승인·관문 통과 | ✓ | 자동 테스트 | 2차/review-game |
| RULE-forbidden-title | 제목을 비우고 금지 문장 3종 초안 → 심사 | 수정 전 제목 '' → 수정 후 제목 = 원문, ritual 전시 제목 = 원문, 과거 뷰에 원문 없음 | ✓ | 자동 테스트 | 2차/review-game |
| RULE-stale-review | 심사 승인 후 과거 바깥 문지르기 → 제출 | PaperView `stale`·canSubmit=false, 상태는 reviewed, 제출 `stale_review` | ✓ | 자동 테스트 | 2차/review-game |
| RULE-reward-once | 1장 관문 뒤 두 역할로 pressGate·resetTrial·requestRevision·고착 논문 명령 재전송 | 모두 거부, 상태 불변, fixed 전시 1·rewards 키 1 | ✓ | 자동 테스트 | 2차/review-game |
| RULE-rewind-restore | 어둠 담기 시험에서 담기+흔적 → resetTrial 3회 → 담기 → 관문 | version·traces·contexts·world 가 매번 시험 시작과 같고 stamp 증가, 빚 1개·사건 1개·보상 1회 | ✓ | 자동 테스트 | 2차/review-game |
| RULE-fixed-immutable | 1장 고착 후 2·3장(엉뚱한 곳·되감기), 이전 장 논문 명령 | layers[0]·[1] 끝까지 불변, 이전 장 논문 `already_fixed` | ✓ | 자동 테스트 | 2차/review-game |
| RULE-debt-never-blocks | 어둠 경로 2장 6칸 × 공명/반사 × 시험 전/중 방출, 빛새 경로 벽돌 조사 후 되감기·가설 수정 | 24조합 모두 도록까지, '정오에 잠깐 밤이 왔다'는 햇빛 칸만, 벽돌 회수는 되감기 뒤에도 유지 | ✓ | 자동 테스트 | 2차/review-game |
| RULE-C3-solo | 과거만 1장 모든 칸 pressGate, 미래만 활성 행동 5바퀴 | 과거만 모두 실패, 미래만 지층 기록 없음 | ✓ | 자동 테스트 | 2차/review-game |
| RULE-final-signal (SA-R73) | C/D 경로 3장(탐색·시험 단계), 비정상 4가지(청동판 없음·2장 기록 이상 등) | 라벨 `◎ 청동판을 울려 …` / `◇ 청동판으로 빛을 던져 …`(payload `{choice}` 그대로), 사용 시설 `청동판(공명)`·`청동판(반사)` + `신호 기둥`, 사건 '(종루에서 고착된 ◎ 공명)', 도록 마지막 면·맺음말이 실제 기능을 따름. 비정상이면 관문은 열리고 기본 문구·finalFunction 없음 | ✓ | 자동 테스트 — `wave3.rules.test.ts` SA-R73 4개, 리플레이 단언 | 3차/rules-content, 3차/harness-regression |
| RULE-intro-name (SA-R10) | 1장 과거 소개문 | '빗장 있는 속 빈 새장' 실명 + '무엇에 쓰던 물건인지는 아무도 모른다 — 쓰임은 미래의 설명이 정한다'. 미래 unknownName 흐름 그대로 | ✓ | 자동 테스트 — `wave3.rules.test.ts` SA-R10 | 3차/rules-content |
| RULE-display-name (Q-1) | 금지 문장 초안·기각, 미심사, 승인, 나중 기각, 제출, 가설 수정, 재제출·고착 | 승인(reviewed)·제출(approved) 이고 verdict approved 인 논문 제목만 표시 이름, 기각·미심사·수정 중은 제외, 고착 뒤 지층 제목 | ◐ | 자동 테스트 — `wave3.rules.test.ts` Q-1, `wave3.ws.test.ts`. **빈틈**: 금지 원문을 타일로 확정해 승인하면 자동 보존된 원문 제목이 표시 이름이 됨(R3-Q1-APPROVED-FORBIDDEN-NAME, §12) | 3차/rules-content, 3차 적대 검토 |

### 8.3 파서·심사

| 검수 ID | 입력 | 관측 | 판정 | 근거 | 출처 |
|---|---|---|---|---|---|
| PARSE-reference-variants | 기준 문장 A 변형 19종·B 변형 12종(문장부호·NFD·전각·띄어쓰기 제거·'잡아 두었다/뒀다/두었었다/두었습니다/두었던 것이다'·주격·U+200B·U+00AD·어순 등) | 모두 해당 기능 후보 1개 | ✓ | 자동 테스트 — `review.parser.test.ts` | 2차/review-game |
| PARSE-two-interpretations | '광부들은 이 새장에 어둠과 불씨를 담아 다녔다' → 초안 → 심사 → 후보 선택 | 후보 2개 → 자동 채택 안 됨, 사유 '해석 후보가 둘 이상' → 고르면 불의 혼 승인 | ✓ | 자동 테스트 | 2차/review-game |
| PARSE-unknown-title | '광부들은 이 쇠살 물건을 신성하게 여겼다' → 심사 → 타일로 확정 | unknown, 제목 = 원문, 기각 후 타일로 승인, 제목 유지 | ✓ | 자동 테스트 | 2차/review-game |
| PARSE-question | '…잡아두었을까?', '…데리고 다녔을까?' | 단정형과 같은 후보 1개 → 자동 채택. **팀장 결정으로 유지**(DESIGN §15 의문문) | ✓ | 자동 테스트 | 2차/review-game(2차 판정 ◐ 설계 판단 대기 → 결정 완료) |
| PARSE-negation | 2차: 부정문 11종·대조 5종, 엔진 초안→심사→타일 복구. 3차: 부정 아님 15건(담았지만 새지 않았다·담아 새지 않게 했다 등)·부정 16건(어둠을 담지 않았다·모으지 않았다 등) | 부정문은 후보 없음·unknown·NEGATION_NOTE, 자동 채택 없음, 제목 = 원문, 심사 '부정문…' → 타일로 승인. 3차 오검출('담았지만 새지 않았다')·누락('담지 않았다' 뜻 반전) 모두 해결 | ◐ | 자동 테스트 — `review.parser.test.ts`, `wave3.parser.test.ts` '부정문 오검출·누락'. **빈틈**: '담진 않았다'·'가두진 않았다'·'잡아두질 못했다' 같은 `-진/-질` 축약 부정은 놓쳐 자동 채택·승인됨(R3-PARSER-NEG-CONTRACTION, §12) | 2차/review-game, 3차/parser-judge, 3차 적대 검토 |
| PARSE-forbidden-bypass | 2차: 우회 21종 + 금지 사전 모든 표면형 전수 + 정당 문장 4종. 3차: 새 표면형·표기 우회 36종(언제까지나·영영·永遠·전각 ｔｅｌｅｐｏｒｔ·자모 분리·한글 채움 문자·차원 이동·구출·escape·우리를/목숨을·귀환·곁쇠·master key 등) + 정당 문장 12건 + 퍼징 400건 | 모두 해당 범주로 감지·후보 없음, 정당 문장('항상'·'언제나'·'우리 안에'·'불씨를 구해'·'이기적인'·'무궁화' 등) 오검출 없음, 'before version' 이 forever 로 읽히던 오검출도 고침 | ◐ | 자동 테스트 — `review.parser.test.ts`·`review.rules.test.ts`(금지 표면형 전수)·`wave3.parser.test.ts` '금지어 우회'. **빈틈**: '무엇이건'·'언제라도'·'영1원히' 등 남은 우회(R3-PARSER-FORBIDDEN-BYPASS), '입구 출입문'·'나무 한 그루'·'불의 목숨'·'추위를 이겨 냈다' 오검출(R3-PARSER-FORBIDDEN-CROSSWORD·NEW-FP), §12 | 2차/review-game, 3차/parser-judge, 3차 적대 검토 |
| PARSE-min-evidence (2차 parser-inferred-only-candidate) | BELFRY 재현 '광부들은 정오의 해를 한 조각 잘라 틈에 넣었다', 1칸 문장 7개, 기능 없는 2추정 문장 4개, 짧은 정당 문장 34개, 엔진 재현(1장·2장 auto) | 수정 전 작용 하나로 3칸을 추정한 후보가 자동 채택 → 수정 후 unknown·notes '…(작용)뿐입니다 — 나머지 칸을 추정으로 채워 뜻을 지어내지 않습니다.'·자동 채택 없음·원문 제목 보존·심사 사유 '문장에서 읽은 칸이 모자라…'. 저장소 한글 문자열 1,198개 × 3장 = 3,594건 전후 비교에서 실제 입력 문장(기준 문장·리플레이·E2E·인수 대본) 결과 불변 | ◐ | 자동 테스트 — `wave3.parser.test.ts` '최소 근거'. **빈틈**: '빛을 튕겨 냈다'·'소리를 냈다'·'햇빛을 되돌렸다'·'울림판'·'종처럼 울렸다' 처럼 작용 표현이 대상 낱말을 품으면 대상 칸을 세지 않아 2차까지 자동 채택되던 문장이 unknown 이 됨(R3-PARSER-SPARSE-UNDERCOUNT, §12). 문턱 2칸 자체는 C6 확인 대상 | 3차/parser-judge, 3차 적대 검토 |
| JUDGE-missing-context (SA-R31) | 승인·정설 미달 / 정설 / 기각 심사서, 엔진 제출 경로 | 승인·정설 미달이면 missing `[{kind:'context', label:'관련 출토 맥락(정설 요건 — 선택)'}]`, 제출 가능. 정설은 `[]`. 기각은 필수 부족 근거만. 클라이언트는 승인 missing 을 '☆ 정설까지 더 필요한 근거(선택)' 로 따로 보임 | ✓ | 자동 테스트 — `wave3.parser.test.ts` SA-R31 5개, `judge.test.ts`(단언 갱신), `future-status.test.ts` 심사서 4개, 리플레이 단언, `wave3.ws.test.ts` | 3차/parser-judge, 3차/client-ux, 3차/harness-regression |
| JUDGE-approved-sentence | 금지·해석 불가·부정문 원문 + 타일 확정, 원문과 다른 뜻 타일(어둠 문장 + 불의 혼 타일), 확정 전시·도록 엔진 경로 | 원문이 확정 뜻을 그대로 말할 때만 원문, 아니면 타일 문장, 원문은 전시 제목으로 보존. 예전에는 '이 새장은 만능 열쇠였다' 가 도록 승인 문장에 실림 | ✓ | 자동 테스트 — `wave3.parser.test.ts` '승인 문장 규칙' 9개, 리플레이 §13 단언(2장 C·D·3장 F 타일, 1장·3장 E 원문) | 3차/parser-judge, 3차/harness-regression |

### 8.4 명세 감사 (2차 spec-audit)

원 명세를 문장 단위 요구 136개로 나눠 2차 작업 트리와 대조(코드 읽기 + tsx 탐침): 충족 120 · 부분 8 · 미충족 0 · 해당 없음 8. 부분 8건의 3차 상태:

| 요구 | 2차 판정 | 3차 상태 |
|---|---|---|
| R10 과거 1장 소개문 '이름 모를 쇠살 물건' vs 실명 | 부분 | 해결 — RULE-intro-name |
| R31 승인·정설 미달 심사서에 맥락 부족 표시 없음 | 부분 | 해결 — JUDGE-missing-context |
| R51 칸 그래프에 인물 없음 | 부분 | 해결 — INFO-person, DESIGN §12 |
| R73 3장 '종루 유물로 마지막 신호' 가 문장에만 | 부분 | 해결 — RULE-final-signal |
| R91 Trial 에 위치·효과 잔량·자원량이 직접 없음 | 부분 | 결정 — 계약 유지, DESIGN §15 Trial 대응표 |
| R128 `npm run e2e` 의 playwright 가 devDependencies 에 없음 | 부분 | 해결 — `e2e/run.mjs` 가 한국어 안내 + 종료 코드 2, README·E2E.md 에 설치 명령 |
| R130 README·PLAYTEST 가 가리키는 docs/QA.md 없음 | 부분 | 해결 — 이 문서 |
| R131 Android Chrome·iPad Safari 점검이 Chromium 에뮬레이션뿐 | 부분 | **여전히 부분** — WebKit·실기기 미검증(§10), 사람 인계(PLAYTEST.md) |

| 검수 ID | 실행 환경 | 입력 | 관측 | 판정 | 근거 | 출처 |
|---|---|---|---|---|---|---|
| SPEC-AUDIT-parser | Linux 6.18, Node v22, tsx 4.19.2, parser.ts 직접 | 기준 문장 2개, 띄어쓰기 변형, 모호 문장, 금지 문장 3종, 모르는 문구, 부정문, 2·3장 문장 4개 | 기준 문장 각 후보 1개, 모호 2개, 금지는 후보 없이 사유, 모르는 문구·부정문 unknown, 2·3장 각 후보 1개 | ✓ | 수동 스크립트 | 2차/spec-audit |
| SPEC-AUDIT-release-24 | engine applyCommand 직접(seed 99) | 1장 A 고착 후 2장 6칸 × 탐색/시험 × C/D 어둠 방출 | 24조합 모두 정답 레버 성공 | ✓ | 수동 스크립트 | 2차/spec-audit |
| SPEC-AUDIT-routes-catalog | engine 직접(seed 777) | ACE·ADF·BCF·BDE 전체 진행 후 도록 | 4경로 ended, 관문 3개 보상 각 1회, 전시 3개, 도록 항목마다 증거·승인 문장·시설·일기, 정오 일기는 ACE 만 | ✓ | 수동 스크립트 | 2차/spec-audit |

## 9. UI · 접근성 · 레이아웃

테스트 위치: `apps/client/test/*.test.ts`(vitest, node 환경 — 순수 함수·소스 검사·실제 서버 세션), 브라우저 확인은 E2E(§11)와 작업자 Playwright 스크립트(저장소 밖, 수동 스크립트).

| 검수 ID | 실행 환경 | 입력 | 관측 | 판정 | 근거 | 출처 |
|---|---|---|---|---|---|---|
| TUT-practice-guide | Vitest 2.1.8(node) + Playwright 1.63 Chromium 158, vite dev + startServer(:memory:) | 실제 엔진으로 경로 A·B, 바깥 흔적, 기각, 낡은 심사서, 후보 2, 낭비→되감기, 뷰 버전 어긋남, 시드 1~8. 브라우저 360×740·810×1080·1080×810 연습 한 판 | 단계 열 trace>stand>investigate>write>review>submit>use>platform>gate>complete(시드 8개 같음), 단계마다 좌석·할 일·왜, 경고는 해당 상황에서만, 안내 버튼으로 좌석 전환·초점 이동, 도록에서 '연습 완료'. 3차 E2E S2 에서 trace → complete·안내 버튼 교대 2회 재확인 | ✓ | 자동 테스트 — `tutorial.test.ts` 10개 + E2E S2 | 2차/ux-tutorial, 3차/e2e |
| TUT-two-player-separation | Vitest + Chromium 158(컨텍스트 2개, 360×740·320×640) | selectors 단위 테스트(본편 세션에 두 뷰를 일부러 넣음 등), 소스 검사(다른 좌석 뷰 접근 위치), 실제 2인 방 | 본편 practiceViews null, activeView 는 활성 좌석만, 다른 좌석 뷰 접근은 selectors/session/tutorial 에만, 2인 화면의 연습 안내 0개 | ✓ | 자동 테스트 — `separation.test.ts` 10개 | 2차/ux-tutorial |
| A11Y-keyboard | Chromium 158 헤드리스, 데스크톱 1280×800, 포인터·터치 없음 | S5: Tab/Shift+Tab/Enter/Space/화살표만으로 로비 radio → 1인 연습 → 흔적 → 지도 칸 2개 → 받침대 → 좌석 교대 → 무대 회전·부위 3개 조사 → 인용 3 → 문장 → 초안 저장 → 심사 | 목표 19곳 도달, 명령 9개 커밋, 초점 링 19/19, 명령 뒤 body 로 초점 유실 0(2차 6), 가림 0(2차 2), 화면 밖 0, Tab 총 89회(2차 127). 2차 E2E 판정 ◐ → 3차 ✓ | ✓ | 자동 테스트 | 3차/e2e |
| A11Y-keyboard (대화·알림) | Playwright Chromium 158, 1280×800, hasTouch false, ko-KR | 포인터 없이 로비 → 흔적 → 받침대 → 안내 전환 → 모르는 문구 → '타일로 뜻 확정하기' → 가설 수정 대화 → 좌석 교대 → 되감기 대화 → 관문 → 도록 | 17/17. 대화를 열면 초점이 대화 안, Tab 이 대화 안에서 돌고, Esc 로 닫으면 여는 버튼으로 복귀(과거 `<dialog>`, 미래 alertdialog) | ✓ | 에뮬레이션(작업자 스크립트) | 2차/ux-tutorial |
| A11Y-focus-not-obscured | Chromium 158, 1280×800(S5) + S4 iPad 세로·가로 | 초점 정지 19곳 elementFromPoint, scroll-padding-top, 상단 막대 position | 가린 초점 0, sticky 61px < scroll-padding-top 76px | ✓ | 자동 테스트 | 3차/e2e |
| A11Y-touch-target | Chromium 158, S4 4프로필 × 5화면 + S1 두 사람 화면 2개. (2차 ux: 360×740·740×360·810×1080·1080×810 × 9화면 + 추가 상태) | 보이는 button/a/input/select/textarea/summary/[role=button·tab·checkbox·radio] 사각형(숨은 radio·checkbox 는 감싼 label) | 44×44 미달 0, 예외 0 (2차 ux 측정도 43.5px 미만 0) | ✓ | 에뮬레이션 | 3차/e2e, 2차/ux-tutorial |
| A11Y-color-independent | Chromium 158 데스크톱 1280×860 컨텍스트 2개(S6) + S1·S2 | 기각 → 부정문 → 승인·정설 미달 → 승인·정설 → 2장 빚 열림·회수 → 미래 퇴장 | 배지 115개 모두 기호+글자, tone-* 153개 모두 글자. '≠ 부정문', '☆ 정설까지 더 필요한 근거(선택)·＋ 선택', '✕ 기각 — 제의용 도구, 재검토 대기', '◌ 미래 연결 끊김' 모두 기호+글자. 2차 E2E ◐(상대 접속 배지 낡음) → 해결 | ✓ | 자동 테스트 | 3차/e2e |
| A11Y-color-shape | Playwright Chromium 158 스크린숏 검토 | 연습 안내 단계·좌석 배지·주의/참고·바로 가기·연결 배너·두 해석 안내·보존 안내 | 단계 ✓/▶/○ + 글자, 주의 △, 참고 ◆, 연결 배너 △/✕ + 문장. 색만으로 구별되는 상태 없음 | ✓ | 에뮬레이션 | 2차/ux-tutorial |
| A11Y-contrast | Chromium 158, 계산된 색으로 WCAG 대비 감사(그라디언트 배경 보류) | 4개 뷰포트 × 9화면 + 추가 상태의 보이는 텍스트 | 실패는 비활성 '초안 저장'(opacity .45, 2.71:1) 1종 — WCAG 상 비활성 컨트롤 예외. 미래 주의 글자 #7a4500 으로 대비 확보 | ✓ | 에뮬레이션 | 2차/ux-tutorial |
| A11Y-reduced-motion | Playwright `emulateMedia({reducedMotion:'reduce'})` | 과거 지도 등잔·버튼 transition/animation, JS 스크롤 | 모두 1e-06s, JS scrollIntoView 는 reduce 일 때 'auto' | ✓ | 에뮬레이션 | 2차/ux-tutorial |
| A11Y-live-announcements | Vitest(node) + Playwright Chromium 158 | announce.ts 단위(실제 엔진 뷰), 브라우저에서 받침대·심사·제출·되감기·관문, 게임 중 서버 SIGTERM | polite: 받침대·승인·제출·되감기·관문 통과, 기각 '심사 기각 — 제의용 도구, 재검토 대기…', 끊김 urgent(role=alert) '연결이 끊겼다 — 다시 연결하는 중…' + 배너·배지 '△ 다시 연결 중', 2인 상대 입장·이탈 | ✓ | 자동 테스트 — `announce.test.ts` 6개 | 2차/ux-tutorial |
| A11Y-lobby-errors | Chromium 158, Pixel 7 에뮬 412×839 | 방 코드 `AB`, `ZZZZZ` | '△ 방 코드 5자리를 모두 입력하세요.'(role=alert, aria-invalid=true, join 안 보냄), '✕ 그런 방 코드가 없습니다.'(서버 room_not_found, 영문 코드 노출 없음, role=alert, top 393/839 첫 화면 안, 좌석 표 안 만듦) | ✓ | 자동 테스트 | 3차/e2e |
| LOBBY-offline-timeout | Chromium 158 360×740, `?ws=` 로 아무것도 듣지 않는 주소 | 로비 '방 만들기' | 10,454ms 뒤 lobby-error(role=alert) '✕ 서버에 연결하지 못했습니다…', 버튼 다시 활성, 화면 안으로 끌어옴 | ✓ | 에뮬레이션 | 2차/ux-tutorial |
| SPEC-future-composer | Chromium 158 390×844 연습 방 | 후보 2개 문장, 모르는 문구, 금지 문장, 바깥 흔적 심사 뒤 안쪽 흔적 추가 | '두 해석이 모두 가능합니다 — 작성자가 고릅니다' + 후보 라디오, '전시 제목으로 보존: 「…」' + '타일로 뜻 확정하기', 심사서 사용한 증거·지지한 작용·부족한 근거·다음 행동 분리, 기각 '기각 — 제의용 도구, 재검토 대기', '⟳ 유물 버전이 올라 낡은 심사서 — 다시 심사' | ✓ | 에뮬레이션 | 2차/ux-tutorial |
| UX-negation-status | Vitest + E2E S6 | 부정문 7문장, 모르는 문구, 긍정·금지, 빈 입력 | '≠ 부정문 — 유물이 한 일을 주장하지 않아 후보를 내지 않습니다. 타일로 뜻을 확정하세요.'(data-parse-kind="negation"), 낭독 요약 '부정문 — 후보 없음', 보존 안내도 부정문용 | ✓ | 자동 테스트 — `future-status.test.ts` 7개 + E2E S6 | 3차/client-ux, 3차/e2e |
| UX-room-gone | 실제 방 서버 + 실제 RoomClient(vitest) + Playwright 실제 서버 재시작(작업자 스크립트) | 좌석에 앉은 뒤 서버가 빈 DB 로 재시작, 로비 이어하기가 방 사라짐으로 실패, '나가기' 뒤 'closed' 거절 | 저장된 좌석 표 삭제, 배너·알림 '…방이 사라졌습니다 — 로비로 나가 새 방을 만드세요.', 배지 '✕ 방 사라짐', `data-gone="true"`, '나가기' 뒤 'closed' 토스트 없음, 방-사라짐 거절 토스트 중복 없음, `rate_limited`·`disconnected` 한국어 문구 | ✓ | 자동 테스트 — `session-errors.test.ts` 13개 | 3차/client-ux |
| LAYOUT-narrow-order | vitest(순수 값·소스 검사) + 작업자 Playwright 측정(2인, 탐색 단계) + E2E S1 | 좁은 배치 칸 순서, 첫 행동 버튼 위치 | 순서 행동 → 역할 소개 → 지도 → 신호 → 나머지. 첫 행동 버튼: 360×740 1124px(1.52화면) → 463px(0.63), 390×844 1095px(1.30) → 431px(0.51), 1인 연습 1.07 → 0.91화면. E2E S1 Pixel 7 세로 2인 0.51화면(2차 빌드 1.56) | ✓ | 자동 테스트 — `past-layout.test.ts` 3개 + 에뮬레이션 | 3차/client-ux, 3차/e2e |
| LAYOUT-360x740 | Chromium 158 isMobile+hasTouch(Android 세로 크기, 실기기 아님) | 로비·과거·미래·도록, 연습·2인, 320×640 미래 | 2차: 넘침 0, 상단 막대 2줄 89px, 2인 과거 행동 패널 1259px(첫 화면 밖) → ◐. 3차 좁은 배치 순서 변경 뒤 첫 행동 463px(0.63화면) | ✓ | 에뮬레이션 | 2차/ux-tutorial → 3차/client-ux |
| LAYOUT-740x360 | 같은 엔진(휴대폰 가로, 폭 <768 이라 좁은 배치) | 같은 흐름 + 높이 ≤480 규칙 | 2차: 넘침 0, 상단 막대 1줄 53px·따라 내려오지 않음, 2인 행동 패널 889px → ◐. 3차에 740×360 은 다시 재지 않았다(좁은 배치이므로 행동이 맨 앞으로 바뀐 순서가 적용됨 — 수치 미측정) | ◐ | 에뮬레이션 | 2차/ux-tutorial |
| LAYOUT-810x1080 | 같은 엔진(iPad 세로 크기, WebKit 아님) | 로비·과거·미래·도록 | 넘침 0, 상단 막대 61px, 2인 과거 지도 398px·행동 764px·미래 뷰어 315px·문장 475px 모두 첫 화면 안 | ✓ | 에뮬레이션 | 2차/ux-tutorial |
| LAYOUT-1080x810 | 같은 엔진(iPad 가로 크기) | 같은 흐름 | 넘침 0, 61px 고정, 2인 과거 행동 721px 첫 화면 안. 연습(안내 펼침) 과거 행동 990px = 1.22화면 → LAND-1 관찰 | ◐ | 에뮬레이션 | 2차/ux-tutorial, 3차/e2e |
| LAND-1 | Chromium 158, S4 Pixel 7 가로 863×360 · iPad 가로 1080×810, 연습 과거 탐색 | 첫 행동 버튼 위치 | 863×360 824px = 2.29화면, 1080×810 990px = 1.22화면(넓은 배치는 지도 → 행동 유지라는 팀장 결정 범위). 3차 client-ux 측정 844×390 2인 677px(1.74화면) | ◐ (관찰, E2E warn) | 에뮬레이션 | 3차/e2e, 3차/client-ux |
| UX-rotation-state | vitest 소스 검사 + 작업자 Playwright(하네스·실제 앱) + E2E S4 | 회전(좁은 ↔ 넓은) 중 과거 되감기 대화·'더 보기'·초점, 미래 작성 | 칸이 한 부모 아래 key 고정 형제라 다시 만들어지지 않음, `<dialog>` 는 PastScreen 이 그림, 대화·'더 보기'·미래 원문·제목·인용 유지. **빈틈**: 이동 목록(MoveList)은 배치마다 부모가 달라 이동 버튼에 있던 초점이 BODY 로 빠짐(R3-CLIENT-ROTATE-MOVE-FOCUS, §12) | ◐ | 자동 테스트(소스 검사) + 에뮬레이션 | 3차/client-ux, 3차/e2e, 3차 적대 검토 |
| UX-new-labels-overflow | 작업자 Playwright, mine·belfry·garden × 360·1280 폭 | 3장 청동판 관문 선택지, 인물 ☺ 라벨 | 가로 넘침 0, 패널 밖 삐짐 0, 띄어쓰기에서만 줄바꿈. 실제 휴대폰 360px 버튼 높이·줄바꿈은 미검증 | ◐ | 에뮬레이션 | 3차/client-ux |

## 10. 기기 — Android Chrome · iPad Safari

### 10.1 기기 매트릭스

칸마다 근거 종류를 적는다. **실기기 칸은 모두 미검증**이다. "에뮬레이션"은 헤드리스 Chromium 158 에 기기 크기·DPR·터치·UA 만 입힌 것이라 실제 Chrome 모바일(153)·Safari(WebKit)와 다를 수 있다.

| 대상 | 방향 | 레이아웃 | 터치 입력 | 키보드 입력(외장) | 회전 중 상태 유지 |
|---|---|---|---|---|---|
| Android Chrome — 실기기 | 세로 | ○ 미검증 | ○ 미검증 | ○ 미검증 | ○ 미검증 |
| Android Chrome — 실기기 | 가로 | ○ 미검증 | ○ 미검증 | ○ 미검증 | ○ 미검증 |
| Android 크기 — 에뮬레이션(Pixel 7) | 세로 412×839 | ✓ 에뮬레이션 (M-android-portrait) | ✓ 에뮬레이션 (tap 13/13) | ○ 미검증(키보드는 데스크톱 1280×800 에서만 — A11Y-keyboard) | ◐ 에뮬레이션 (E2E-rotation ✓, 이동 버튼 초점 ✕ R3-CLIENT-ROTATE-MOVE-FOCUS) |
| Android 크기 — 에뮬레이션(Pixel 7) | 가로 863×360 | ◐ 에뮬레이션 (M-android-landscape — 첫 행동 2.29화면 LAND-1) | ✓ 에뮬레이션 | ○ 미검증 | (위와 같음 — 세로↔가로 왕복) |
| iPad Safari — 실기기 | 세로 | ○ 미검증 | ○ 미검증 | ○ 미검증 | ○ 미검증 |
| iPad Safari — 실기기 | 가로 | ○ 미검증 | ○ 미검증 | ○ 미검증 | ○ 미검증 |
| Safari(WebKit) 엔진 | 세로·가로 | ○ 미검증(WebKit 미설치) | ○ 미검증 | ○ 미검증 | ○ 미검증 |
| iPad 크기 — 에뮬레이션(iPad gen 7, 엔진 Chromium) | 세로 810×1080 | ✓ 에뮬레이션 (M-ipad-portrait) | ✓ 에뮬레이션 | ○ 미검증 | ✓ 에뮬레이션 (넓은 배치 유지, 대화·작성 보존) |
| iPad 크기 — 에뮬레이션(iPad gen 7, 엔진 Chromium) | 가로 1080×810 | ◐ 에뮬레이션 (M-ipad-landscape — 연습 첫 행동 1.22화면 LAND-1) | ✓ 에뮬레이션 | ○ 미검증 | (위와 같음) |
| 데스크톱 Chromium | 1280×800 | ✓ 자동 테스트 (S5) | — | ✓ 자동 테스트 (A11Y-keyboard) | — |

실기기에서만 볼 수 있는 항목(`<dialog>` showModal, `100dvh`·주소창, 가상 키보드 가림, 입력 확대, 실제 회전 이벤트, 인쇄 미리보기, 실제 손가락 터치, 3장 긴 버튼)은 [`PLAYTEST.md`](PLAYTEST.md) '실기기 점검 인계' 표로 넘긴다.

### 10.2 검수 ID별 (출처: 3차/e2e, `npm run e2e` 2026-11-30 11:07 UTC)

| 검수 ID | 실행 환경 | 입력 | 관측 | 판정 | 근거 |
|---|---|---|---|---|---|
| M-android-portrait | Linux 6.18.44 x64, Node v22.23.5, Playwright 1.63.0, Chromium 158.0.8127.36 헤드리스 셸, 프로필 'Pixel 7' 412×839, DPR 2.625, isMobile·hasTouch, Android 14 Chrome 153 UA, ko-KR | 로비 → tap 으로 1인 연습 1장 전체 → 도록(5화면), 바로 가기 '지도', 세로↔가로(412×839↔863×360) 회전 2회(미래 작성 중·과거 되감기 대화 중), S1 2인 과거 좌석 | 5화면 넘침 0, 44px 미만 0(6·17·46·29·8개), 낱말 중간 줄바꿈 0(버튼 65개), tap 13/13 커밋, 콘솔 오류 0. 화면 전환 scrollY 0/0, 상단 막대 static 57px(스크롤하면 사라짐), 연습 첫 행동 0.87화면, 2인 첫 행동 0.51화면. 회전 뒤 원문·제목·인용·같은 DOM·초점 보존, `<dialog>` 열린 채 초점 안, 취소하면 명령 없음. 바로 가기 지도 top 0·초점 이동 | ✓ | 에뮬레이션 |
| M-android-landscape | 같은 엔진, 'Pixel 7 landscape' 863×360, DPR 2.625, isMobile·hasTouch | 로비 → tap 으로 1인 연습 1장 → 도록(5화면) | 넘침 0, 미달 0, 줄바꿈 0, 13/13, 오류 0, 전환 scrollY 0/0. 상단 막대 static 53px(0.15화면), 400px 내리면 사라짐(2차 sticky 62px 고정 → E2E-7 해결). 넓은 배치라 연습 첫 행동 824px = 2.29화면(warn LAND-1) | ◐ | 에뮬레이션 |
| M-ipad-portrait | 같은 엔진(Chromium — WebKit 아님), 'iPad (gen 7)' 810×1080, DPR 2, isMobile·hasTouch, iPad Safari UA | S4 5화면 tap 흐름 + 회전(810×1080↔1080×810) + S1 미래 좌석 + S2 연습·도록 | 넘침 0, 미달 0, 줄바꿈 0, 13/13, 오류 0, 전환 scrollY 0/0, sticky 61px + scroll-padding-top 76px, 연습 첫 행동 0.85화면, 회전 뒤 미래 작성·과거 `<dialog>`·행동 패널 DOM 보존 | ✓ | 에뮬레이션 |
| M-ipad-landscape | 같은 엔진, 'iPad (gen 7) landscape' 1080×810 | S4 5화면 tap 흐름 | 넘침 0, 미달 0, 줄바꿈 0, 13/13, 오류 0, 전환 scrollY 0/0, sticky + scroll-padding 76px. 연습 첫 행동 990px = 1.22화면(warn LAND-1) | ◐ | 에뮬레이션 |
| M-ipad-safari-engine | Playwright WebKit 미설치(설치 금지 환경) | — | Safari(WebKit) 엔진으로 실행하지 못함. `<dialog>` showModal, 100dvh, 입력 확대, 회전 재배치는 Chromium 결과로 보장되지 않음 | ○ | 미검증 |
| M-android-chrome-real | 실기기 없음 | — | Android Chrome 실기기 미검증 → PLAYTEST.md 인계 | ○ | 미검증 |
| M-ipad-safari-real | 실기기 없음 | — | iPad Safari 실기기 미검증(가상 키보드 가림·입력 확대·인쇄 미리보기·실제 회전) → PLAYTEST.md 인계 | ○ | 미검증 |

2차 기록(같은 ID, 2차 E2E 08:56): 4프로필 모두 넘침 0·터치 미달 0·tap 13/13 커밋이었으나 화면 전환 scrollY 292~944(E2E-1)·Pixel 7 가로 상단 막대 고정 62px(E2E-7) 경고가 있었다 — 3차에서 해결 확인.

## 11. 브라우저 E2E (`npm run e2e`, 출처: 3차/e2e)

실행: 2026-11-30 11:07 UTC, 빌드 0.7초 포함 약 57초. **6/6 시나리오 통과**, 단계 123/123, error 점검 190/190, warn 2건(관찰 4건), known 0건, 종료 코드 0. 셀렉터 조회 306번 중 대체(fallback) 0번. 하네스 수정 뒤 같은 결과 네 번 연속(10:5x·10:58·11:01·11:07). 전체 Chrome 실행 파일(`E2E_CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome`, `--skip-build`)로도 6/6, 190/190, warn 3건(FAV-1 추가). 상세: [`E2E.md`](E2E.md).

| 시나리오 | 단계 | 점검(error) | 시간 |
|---|---|---|---|
| S1 두 사람 실플레이(과거 Pixel 7 · 미래 iPad) | 29/29 | 29/29 | 10.7초 |
| S2 1인 연습 → 도록 | 15/15 | 5/5 | 3.4초 |
| S3 재접속·로비 오류 | 9/9 | 13/13 | 3.6초 |
| S4 기기 매트릭스 + 회전 | 44/44 | 91/91 (warn 2, 관찰 4) | 27.3초 |
| S5 키보드 전용 | 12/12 | 26/26 | 4.2초 |
| S6 색 비의존·심사서·해석 상태 | 14/14 | 26/26 | 5.6초 |

| 검수 ID | 실행 환경 | 입력 | 관측 | 판정 | 근거 |
|---|---|---|---|---|---|
| E2E-two-player-ch1 | Chromium 158 헤드리스, 과거 Pixel 7 · 미래 iPad gen 7 컨텍스트 2개, 방 서버 127.0.0.1:8811 :memory: | S1 A(어둠)·B(빛새) 두 방, UI 조작만으로 1장 관문 → 2장 빚 회수 | 두 경로 통과, 표식 세모/동그라미(이번 실행 값), 회수 문장 서로 다름. 정보 분리 금지 키 0, 미래 프레임 인물 정보 0, claimNonce 원문 0, 상대 접속 배지가 명령 없이 즉시 갱신 | ✓ | 자동 테스트 |
| E2E-practice-catalog | Chromium 158, iPad gen 7 에뮬 | S2 1인 연습 → 도록 | 연습 안내 trace → complete, 안내 버튼(tut-switch) 교대 2회, 도록 인쇄 1회, HTML 4,635자(script 없음)·JSON 1,831자(entries 1) | ✓ | 자동 테스트 |
| E2E-resume | Chromium 158, Pixel 7·iPad 에뮬 | S3 + S1 A 확정 직후 재접속 | resume 으로 같은 좌석·최신 버전·위치·흔적·단계, 방 코드만으로 좌석 탈취 거절, 이어하기 버튼 120px(0.14화면), 지층·전시 중복 없음 | ✓ | 자동 테스트 |
| E2E-info-separation | S1 A·B 좌석별 WebSocket 프레임 | 받은 모든 joined/receipt/view 키 깊이 우선 검사, 원문에서 인물 단어·claimNonce 검색 | 미래 금지 키(secrets/revealed/map/…) 0, 과거 금지 키(papers/evidence/rawText/…) 0, 인물 정보 0, claimNonce 원문 0, role 불일치 0 | ✓ | 자동 테스트 |
| E2E-rotation | Chromium 158, Pixel 7(412×839↔863×360)·iPad gen 7(810×1080↔1080×810), `page.setViewportSize` | 미래 원문·제목 입력 + 인용 1 + 원문 칸 초점, 과거 시험 단계 되감기 대화를 연 채 회전 | 세 시점 모두 값·인용 같음, 원문 칸 같은 DOM·초점 유지, `<dialog>` 열린 채 초점 안, 행동 패널 같은 DOM. 891a5cb 빌드는 대화가 사라져 실패. (이동 버튼 초점은 측정하지 않음 — §12) | ✓ | 에뮬레이션 |
| E2E-1 화면 전환 스크롤 | S4 4프로필 | 로비 → 과거, 관문 → 도록 직후 scrollY | 0/0(2차 586~944) | ✓ 해결 확인 | 에뮬레이션 |
| E2E-2 명령 뒤 초점 유실 | 1280×800 키보드 | 키보드 명령 9개 뒤 activeElement | body 로 빠짐 0(2차 6). 조사 뒤 같은 부위 버튼, 받침대 뒤 '행동' 패널 | ✓ 해결 확인 | 자동 테스트 |
| E2E-3 초점 가림 | 1280×800 | 초점 정지 19곳 + scroll-padding-top | 가림 0(2차 지도 칸 2곳), 76px ≥ 막대 61px | ✓ 해결 확인 | 자동 테스트 |
| E2E-4 tick 표기 | S1 iPad 미래 화면 + S5 데스크톱 미래 화면 | main innerText 에서 `\btick\b` 와 '시각 N' | tick 0곳, '시각 N' 15곳(S1)·있음(S5). 891a5cb 빌드는 실패. 소스 검사 `labels-ko.test.ts` 도 있음 | ✓ 해결 확인 | 자동 테스트 |
| E2E-5 낱말 중간 줄바꿈 | S4 4프로필 × 5화면(버튼 260개) + S5 1280×800 과거(11개) | 버튼 글자를 한 글자씩 Range.getClientRects 로 재어 띄어쓰기 없는 글자 사이 줄바꿈 검출 | 0곳, 이동 버튼 216×61px 한 줄. 891a5cb 빌드는 S4 7화면 합계 24곳·S5 2곳 | ✓ 해결 확인 | 에뮬레이션 |
| E2E-6 이어하기 위치 | Pixel 7 세로 412×839 | 저장된 좌석이 있는 로비의 lobby-resume | 문서 120px = 0.14화면(2차 1380px) | ✓ 해결 확인 | 에뮬레이션 |
| E2E-7 가로 휴대폰 상단 막대 | Pixel 7 가로 863×360 | .topbar position, 400px 스크롤 뒤 | static 53px, 스크롤 뒤 화면 밖(2차 sticky 62px 고정). iPad·1280×800 은 sticky + scroll-padding 76px | ✓ 해결 확인 | 에뮬레이션 |
| E2E-narrow-first-action | Pixel 7 세로 412×839, 2인 과거 좌석(S1) | 탐색 첫 화면 #past-actions 첫 활성 버튼 위치, .past-grid 칸 순서 | 431~475px = 0.51화면, 칸 순서 actions→intro→field→signals→rest, 지도 1128px. 891a5cb 빌드 1308px = 1.56화면 | ✓ | 에뮬레이션 |
| E2E-setup-guide (SA-R128) | `--only S3`, NODE_PATH 비움 / `E2E_CHROMIUM_PATH=/nonexistent/chrome` / 빈 `PLAYWRIGHT_BROWSERS_PATH` | Playwright·브라우저가 없을 때 | 세 경우 모두 한국어 준비 방법 3가지 안내 + 종료 코드 2(수정 전: 'Cannot find module' 한 줄, exit 1) | ✓ | 수동 스크립트(작업자가 세 경우를 직접 실행) |
| FAV-1 | 전체 Chrome 실행 파일로 E2E | 첫 페이지 로드 | `/favicon.ico` 404 + 콘솔 오류 1줄(아이콘 링크 없음). 헤드리스 셸 기본 실행에는 안 보임 | ◐ (관찰, warn) | 자동 테스트 |
| E2E-ch3 | — | 3장 청동판 관문 화면 | E2E 흐름은 2장(빚 회수)까지만 — 3장 긴 버튼 360px 줄바꿈·버튼 높이 미측정 | ○ | 미검증 |
| E2E-network-drop | — | 망 끊김 → RoomClient 같은 nonce 자동 재시도, 방이 사라진 뒤 안내 | E2E 에서 시험하지 않음(서버 재시작 필요). 단위·실제 서버 테스트(ROOM-claim-nonce-join, UX-room-gone)로만 확인 | ○ | 미검증(브라우저) |

## 12. 3차 적대 검토에서 찾은 미해결 결함 (R3-*)

3차 검증의 적대 검토가 tsx·vitest 탐침과 Playwright 로 재현했고, **이 문서 작성 시점(2026-11-30 11:2x UTC) 작업 트리에서 고쳐지지 않았다**. 파서 5건은 문서 작업 때 `parseSentence` 를 직접 불러 다시 재현했다(§3). 상태 조작(무한 기능·사람 대상 등)으로 이어지는 것은 없다 — 기능은 근거 사전의 유한한 기능뿐이다.

| 검수 ID | 심각도 | 위치 | 재현(입력 → 관측) | 판정 | 근거 |
|---|---|---|---|---|---|
| R3-PARSER-NEG-CONTRACTION | major | `packages/game-cage/src/parser.ts` 부정문 판정(`-지` 계열만 봄) | 1장 '새장에 어둠을 담진 않았다' → 후보 1개, 자동 채택(auto), 심사 승인, 승인 문장 = 부정문 원문. '잡아두진 않았다'·'가두진 않았다'·'잡아두질 못했다', 2장 '울리진 않았다'·'반사하진 않았다', 3장 '나르진 않았다'·'거르진 않았다' 도 같음. 문서 재현: '새장에 어둠을 담진 않았다' → 후보 1, unknown false | ✕ | 자동 테스트(검토 탐침) + 수동 스크립트(문서) |
| R3-PARSER-FORBIDDEN-CROSSWORD | minor | `packages/game-cage/src/content/lexicon.ts` '구출'·'무한' 등 두 글자 표면형(낱말 경계 조건 없음) | '갱도 입구 출입문에 새장을 걸어 어둠을 담았다' → victory 금지, 후보 0(2차에는 dark_contain 후보 1). '그릇으로 물을 날라 나무 한 그루를 살렸다' → infinite('무 한'). 문서 재현: 첫 문장 forbidden [victory], 후보 0 | ✕ | 자동 테스트(검토 탐침) + 수동 스크립트(문서) |
| R3-PARSER-FORBIDDEN-NEW-FP | minor | `lexicon.ts` PERSON_WORDS '목숨'·victory '이겨'·'우리' | '꺼져 가는 불의 목숨을 새장에 담아 옮겼다' → person 금지, 후보 0(2차 fire_spirit 후보 1). '새장의 불씨로 추위를 이겨 냈다' → victory. 문서 재현: 첫 문장 forbidden [person] | ✕ | 자동 테스트(검토 탐침) + 수동 스크립트(문서) |
| R3-PARSER-FORBIDDEN-BYPASS | minor | `lexicon.ts` 금지 사전 | '새장은 어둠을 영1원히 담았다'·'무엇이건 …'·'언제라도 …' → 후보 1, 자동 채택·승인, 승인 문장 = 원문. 'eternity'·'endless'·'limitless'·'永久' 통과. 기능은 유한해 상태 조작은 없음 — '금지 표현은 전시 제목으로만'·§13 승인 문장 규칙 위반. 문서 재현: '영1원히'·'언제라도' 각 후보 1, forbidden 없음 | ✕ | 자동 테스트(검토 탐침) + 수동 스크립트(문서) |
| R3-PARSER-SPARSE-UNDERCOUNT | minor | `parser.ts` 최소 근거 (가) — 겹침 정리 뒤 hits 로 칸을 셈 | 2장 '빛을 튕겨 냈다' → unknown('…(작용)뿐입니다'), 2차에는 reflect 후보 1 자동 채택. '소리를 냈다'·'햇빛을 되돌렸다'·'울림판'·'종처럼 울렸다' 도 같음(60문장 표본 중 이 5개만 바뀜). 문서 재현: '빛을 튕겨 냈다' → unknown | ✕ | 자동 테스트(검토 탐침) + 수동 스크립트(문서) |
| R3-Q1-APPROVED-FORBIDDEN-NAME | minor | `packages/game-cage/src/views.ts` `titleCountsAsName` + `engine/future.ts` 빈 제목 자동 보존 | 1장 draft {rawText '이 새장은 만능 열쇠였다', 타일 cage/contain/darkness/on_open, 증거 3종} → 제목이 원문으로 자동 보존 → 승인(reviewed) 뒤 `museum[cage].displayName` = '이 새장은 만능 열쇠였다'(승인 문장은 타일 문장으로 바름). 코드 확인: titleCountsAsName 은 상태·판정만 본다 | ✕ | 자동 테스트(검토 탐침) |
| R3-CLIENT-ROTATE-MOVE-FOCUS | minor | `apps/client/src/screens/PastScreen.tsx` MoveList(좁은 배치는 행동 패널 안, 넓은 배치는 지도 카드 안) + `useKeepFocusAcross`(끊긴 요소면 아무것도 안 함) | 개발 하네스 `dev-past.html?fx=trial` 390×844 에서 `[data-testid=past-move-tunnel]` 에 초점 → 844×390 회전 → activeElement BODY → 다시 세로로 돌려도 BODY(`fx=explore` 의 `past-move-furnace` 도 같음). 페이지 오류 0 | ✕ | 에뮬레이션(검토 Playwright 스크립트, Chromium) |
| R3-CLIENT-SPARSE-STATUS | minor | `apps/client/src/screens/future/statusText.ts` `parseKind` | 2장 미래 원문 '울렸다' → 상태 줄 '? 사전에 없는 표현 — 전시 제목으로 보존합니다', 보존 안내 '사전이 이 문장의 뜻을 모릅니다', 메모 '문장에서 읽은 것은 ‘울렸다’(작용)뿐입니다 …' 가 한 화면에 함께(안내 모순). 코드 확인: parseKind 에 최소 근거 미달 분기 없음. 브라우저에서는 보지 않음 | ✕ | 미검증(코드 읽기 + 파서 탐침) |

제안된 고침(검토 보고 그대로): NEG — 부정 어미에 `진/질` 축약 추가 / CROSSWORD — 두 글자 한글 금지 표면형에 낱말 첫머리 조건 / NEW-FP — '목숨' 범위 좁히기·'이겨' 예외는 팀장 결정, 오검출 회귀 표본 추가 / BYPASS — '무엇이건·뭐라도·언제라도·자물쇠든'·영문·'永久' 추가와 한글만 투영 비교 / SPARSE — 겹침 정리 전 hits 로 칸 세기 / Q1 — 제목에 금지 표현이 있으면 표시 이름 제외 또는 자동 보존 제목 표시(`titleSource`) / ROTATE — 끊긴 요소면 같은 data-testid 의 새 요소로 초점 이동, 또는 이동 목록을 key 고정 칸으로 분리 / SPARSE-STATUS — `parseKind` 에 'sparse' 분기와 별도 문구.

## 13. 고친 결함 목록

### 13.1 2차 (기준 커밋 891a5cb 에 포함)

| ID | 요약 | 회귀 테스트 위치 |
|---|---|---|
| BUG-trace-softlock (critical) | 유물 흔적 총량 30 상한 때문에 바깥 문지르기 30번이면 필수 안쪽 흔적·기능 사용이 영구히 막힘 → 같은 키마다 8개, 효과 흔적은 무관 | `packages/game-cage/test/review.rules.test.ts` '흔적 상한이 게임을 영구히 막지 않는다' |
| BUG-parser-negation (major) | '잡아두지 않았다' 등 부정문이 긍정 후보로 자동 채택·승인(뜻 반전) → 후보 없음·NEGATION_NOTE | `review.parser.test.ts` '부정문은 기능 주장으로 읽지 않는다' |
| BUG-forbidden-bypass (major) | '집에 데려다 주었다'·'끝도 없이'·'관문'·'teleport'·'Warp' 등 우회 → 금지 사전 보강, 모든 표면형 전수 | `review.parser.test.ts` '금지어 우회', `review.rules.test.ts` '금지 표현 전수' |
| BUG-actions-draft-limit (minor) | 논문 12편에서 draftPaper 템플릿이 활성인데 실패 → 비활성 + 이유 | `review.rules.test.ts` '행동 목록 — 논문 수 상한' |
| BUG-forbidden-title (minor) | 금지 문장 + 빈 제목이면 전시 제목 '무명 유물' → 원문 보존 | `review.rules.test.ts` "금지 문장('만능 열쇠였다')은 제목을 비워 두어도 전시 제목으로 보존되고…" |
| RR-1~RR-6 (RoomClient) | 복구 불가 resume 실패 시 명령 약속 영구 대기, 끊긴 create/join/resume 미완료, 재연결 대기 중 close() 상태 고착, resume 2회 전송·오류 중복, 복귀 전 명령 2회 전송, 일시 실패 뒤 좌석 없는 소켓 방치 | `apps/server/test/review.client.test.ts` ROOM-client-* |
| RR-7 (major) | MemoryStore 영수증 복제 실패 시 부분 커밋 → 직렬화를 먼저 | `packages/room-core/test/review.service.test.ts` '저장소 commit 원자성' |
| RR-8 | JSON 불가 events·details 가 raw 예외/영수증 유실 → 커밋 전 jsonCopy, internal 거부 영수증 | `review.service.test.ts` ROOM-commit-once(BigInt·순환·함수) |
| RR-9 (major) | JSON 불가 입장 뷰로 좌석만 점유되고 키 유실 → 점유 전 internal | `review.service.test.ts`·`apps/server/test/review.server.test.ts` 'JSON 으로 못 옮기는 입장 뷰' |
| RR-10 (major) | 방 코드 추측 무제한 → 주소별 60초 30회 뒤 `rate_limited` | `review.server.test.ts` '방 코드 추측 공격' |
| RR-11 | 정적 서버가 심볼릭 링크로 바깥 파일 노출 → realpath 검사 | `review.server.test.ts` '경로 탈출 변형' |
| RR-12 | 보안 헤더 누락 → 모든 응답에 3종 | `review.server.test.ts` 'HTTP 보안 헤더' |
| BUG-presence-stale | 상대 입장·퇴장이 다음 명령까지 화면에 안 보임 → 세션 presence 를 활성 뷰에 덮음, 미래 화면 배지 추가 | E2E S1·S6 error 점검, `apps/client/test/separation.test.ts` |
| BUG-announcer-remount | Preact 자식 비교 특성으로 알림 영역이 다시 만들어져 '관문 통과' 알림 소실 → 고정 key·display:contents 칸 | `apps/client/test/announce.test.ts`(알림 문장), 작업자 스크립트 |
| BUG-focus-loss-after-command (E2E-2) | 키보드 명령 뒤 초점이 body 로 → aria-disabled·useFocusRescue | E2E S5 `[E2E-2]` |
| BUG-scroll-not-top (E2E-1) | 화면 전환 때 이전 스크롤 유지 → 맨 위로 + 제목 초점 | E2E S4 `[E2E-1]` |
| BUG-topbar-obscures-focus (E2E-3) | sticky 상단 막대가 초점을 가림 → scroll-padding-top 76px | E2E S5 `[E2E-3]` |
| UX-resume-below-fold (E2E-6) | 휴대폰에서 '이어하기' 가 1380px 아래 → 로비 맨 위 카드 | E2E S3 `[E2E-6]` |

### 13.2 3차 (이번 작업 트리)

| ID | 요약 | 회귀 테스트 위치 |
|---|---|---|
| SA-R73 | 3장 마지막 신호에 이월 청동판 기능 반영(라벨·사건·사용 시설·맺음말), 비정상이면 기본 문구·관문 열림 | `packages/game-cage/test/wave3.rules.test.ts` 'SA-R73', 리플레이 3장 단언(`scripts/lib/runner.ts`) |
| SA-R51 | 칸 그래프에 인물(동료 광부·아이 ×2), 과거 지도에만 ☺+글자, 판정 무관 | `wave3.rules.test.ts` 'SA-R51', 리플레이 `checkPersons`, `scripts/lib/audit.ts` 미래 원문 감사, `test/regression/wave3.ws.test.ts` |
| SA-R10 | 1장 과거 소개문 실명 | `wave3.rules.test.ts` 'SA-R10', E2E S1 |
| Q-1 | 기각·미심사·수정 중 논문 제목을 고착 전 유물 이름으로 쓰지 않음 | `wave3.rules.test.ts` 'Q-1', `wave3.ws.test.ts`, E2E S6 `[Q-1]` |
| RR-14 | 본편 `claimAll` 거절(연습 전용) | `wave3.rules.test.ts` 'RR-14', `wave3.ws.test.ts` |
| parser-inferred-only-candidate (2차 replay 발견) | 작용 하나로 3칸을 추정한 후보가 자동 채택 → 최소 근거 (가)·(나) | `packages/game-cage/test/wave3.parser.test.ts` '최소 근거', `wave3.ws.test.ts` |
| SA-R31 | 승인·정설 미달 심사서 missing 에 선택 맥락 항목 | `wave3.parser.test.ts` 'SA-R31', `judge.test.ts`, `apps/client/test/future-status.test.ts`, 리플레이 BDF 단언 |
| approved-sentence-forbidden-raw | 금지·해석 불가·부정문 원문이 도록 승인 문장에 실림 → `rawTextExpresses` 로 원문/타일 문장 결정 | `wave3.parser.test.ts` '승인 문장 규칙', 리플레이 §13 단언 |
| negation-scope | 부정문 오검출('담았지만 새지 않았다' 등)·누락('담지 않았다' 뜻 반전) | `wave3.parser.test.ts` '부정문 오검출·누락' |
| forbidden-bypass-wave3 | 금지 표현 새 표면형·표기 우회 36종, 로마자 띄어쓰기 오검출 | `wave3.parser.test.ts` '금지어 우회' |
| RR-13 (+create, 스키마 v2, 서버 옵션) | join/create 응답 유실 시 좌석 영구 잠금·고아 방 → claimNonce 멱등 | `packages/room-core/test/claim-nonce.test.ts`, `apps/server/test/claim-nonce.server.test.ts`, `review.client.test.ts`(갱신), E2E S1 nonce 형식·비공개 |
| 1a~1d 세션 오류 | 방이 사라진 좌석 표 삭제, `rate_limited`·`disconnected` 문구, '나가기' 뒤 closed 토스트 없음, 방 사라짐 배너 | `apps/client/test/session-errors.test.ts` |
| E2E-4 / E2E-5 / E2E-7 | 미래 'tick' → '시각 N', 낱말 중간 줄바꿈(keep-all), 가로 휴대폰 상단 막대 static | `apps/client/test/labels-ko.test.ts`, E2E S1·S4·S5 `[E2E-4]`·`[E2E-5]`·`[E2E-7]` |
| 5-negation · 6-optional-missing | 부정문 상태 줄, 승인 심사서 선택 근거 상자 | `future-status.test.ts`, E2E S6 |
| 7-narrow-order · 8-rotation-remount | 좁은 배치 행동 먼저, 회전 때 과거 패널 다시 만들어짐(대화 소실) | `apps/client/test/past-layout.test.ts`, E2E S1·S4(회전) |
| SA-R128 | Playwright 없을 때 'Cannot find module' 한 줄·exit 1 → 한국어 안내·exit 2 | E2E 직접 재현(§11 E2E-setup-guide) |
| E2E 하네스 결함 3건 | 없는 요소 innerText 30초 대기, 부드러운 스크롤 중 측정 경쟁, S5 Tab 28번 | E2E 4회 연속 같은 결과 |
| FIXTURES-regen | 개발 하네스 고정 뷰의 옛 소개문 | `apps/client/src/dev/past/fixtures.gen.ts` 재생성, tsc |

## 14. 남은 한계 · 미해결 (근거와 함께)

| 항목 | 내용 | 근거 |
|---|---|---|
| 실기기·WebKit 미검증 | Android Chrome·iPad Safari 실기기, Safari(WebKit) 엔진은 한 번도 실행하지 않았다. 모든 기기 결과는 Chromium 158 에뮬레이션이다. 회전은 `setViewportSize` 로 뷰포트만 바꿨다(실제 방향 이벤트·주소창 변화·Safari 재배치 아님) | §10, 3차/e2e·client-ux openIssues → PLAYTEST.md 인계 |
| R3-* 8건 | §12 — 파서 5건(부정 축약·금지어 오검출 2·우회·최소 근거 과소 계수), 표시 이름 1건, 클라이언트 2건(회전 이동 버튼 초점, 최소 근거 상태 문구) | 3차 적대 검토, 문서 재현 |
| RR-13 잔여 | 첫 시도와 자동 재시도가 모두 유실된 뒤 탭을 새로 고치거나 닫으면 nonce 가 메모리에서 사라져 그 좌석은 보관 기한까지 잠긴다(같은 탭 5분 안 재입장은 되찾음). nonce 를 저장소에 두지 않은 것은 좌석을 되찾는 비밀이기 때문 — sessionStorage 보관 여부는 팀장 판단 | 3차/room-server notFixed |
| 보안 난수원 없음 | `crypto.getRandomValues` 가 없으면 nonce 없이 보내는 예전 동작(재시도 없음). 현행 브라우저는 http LAN 에서도 있음 | 3차/room-server |
| 스키마 되돌리기 | v2 로 이전한 DB 는 v1 서버가 열지 않는다 — 되돌리려면 백업 필요 | 3차/room-server |
| rate_limited 중 재시도 | 주소가 막혀 있으면 맞는 nonce 재시도도 그 창 동안 막힌다(기존 정책 그대로, 클라이언트는 nonce 를 남겨 둠) | 3차/room-server |
| 개발 모드 추측 제한 | `npm run dev`(Vite 프록시 뒤)에서는 모든 접속이 127.0.0.1 로 보여 한 사람이 틀린 코드를 30번 넣으면 1분 동안 모두의 join 이 막힌다(`npm start` 직접 접속은 기기별 IP) | 2차/review-room |
| Origin 미검사·CSP 없음 | 팀장 결정과 사유는 DESIGN §15 | 2차/review-room |
| 영수증 누적 | 거부·낡음 포함 영수증이 commandId 마다 쌓이고 보관 기한 뒤 정리로만 줄어든다(좌석·방당 상한 없음) | 2차/review-room |
| 버전 번호 부수 채널 | 방 버전·tick 으로 미래가 과거 명령 횟수·시점을 안다 — 계약상 감수(DESIGN §15) | 2차/review-game·review-room |
| SQLite 내구성 | WAL + synchronous=NORMAL — 전원 장애 때 마지막 커밋이 되돌아갈 수 있다(클라이언트는 resume 으로 서버 기준에 다시 맞춤) | 2차/review-room |
| 파서 notFixed | '불은 꺼지지 않았다' 의 '꺼지' 를 발동 조건으로 읽음(부정된 조건 제외 시 좋은 문장이 흐려져 보류), 띄어쓰기 없는 '…담아새지않게했다' 는 종속 부정과 본동사 부정을 구별 못함, 키릴 등 모양이 같은 문자 우회(wаrp) 미차단, '담아 두고 가지 않았다' 는 보수적으로 부정문, '우리를' 은 대명사/짐승 우리가 모호 | 3차/parser-judge notFixed·openIssues |
| 최소 근거 문턱 | '울렸다' 한 낱말은 이제 unknown — 문턱 2칸이 너무 엄격한지 C6 에서 확인 | 3차/parser-judge |
| 가로 화면 첫 행동(LAND-1) | 넓은 배치의 가로 휴대폰·태블릿에서 첫 행동 버튼이 첫 화면 밖(2.29·1.22화면) — 넓은 배치 순서는 팀장 결정 범위, 개선 제안만 있음 | §9·§10, 3차/e2e·client-ux |
| 3장 화면 미측정 | 3장 관문 라벨이 길어져(예: '◇ 청동판으로 빛을 던져 북쪽 기둥으로 마지막 신호 내기') 행동 칸(최소 170px)에서 2~3줄로 줄바꿈 — 실제 360px 휴대폰 버튼 높이는 미검증. E2E 는 2장까지만 진행 | 3차/rules-content·e2e |
| 인물 기호 대표성 | 시설 기호가 없는 칸(1장 입구, 2장 마당)에서는 ☺ 가 칸 대표 기호(현재 위치일 때는 ⌂ 우선) — 지도 스크린숏 미확인 | 3차/rules-content |
| 3장 사건 문장 시제 | 마지막 신호 사건 문장이 현재형('울린다/던진다')이라 과거형 사건과 섞인다. 바꾸려면 `engine.rules.test.ts` 와 리플레이·c5 단언도 함께 갱신 | 3차/rules-content·harness |
| 알림 말투 | 방-사라짐 알림에 해라체('연결이 닫혔다')와 합니다체('…방이 사라졌습니다')가 섞임 | 3차/client-ux notFixed |
| 회전 시험의 범위 | `past-layout.test` 회전 3개·`labels-ko.test` 는 소스 정규식 검사라 동작 검증이 아니다. 동작 근거는 E2E S4 와 작업자 스크립트뿐 | 3차/harness-regression |
| 대화가 열린 채 장이 바뀜 | 되감기 확인 대화 상태를 PastScreen 으로 올려, 대화가 열린 채 장이 바뀌는 드문 경우 대화가 남는다(관문은 과거만 누를 수 있어 실제로는 생기지 않음) | 3차/client-ux |
| 실제 서버 테스트 포트 재사용 | `session-errors` 의 실제 서버 테스트는 port 0 으로 띄운 서버를 같은 포트로 다시 켠다 — 그 사이 다른 프로세스가 포트를 잡으면 드물게 실패할 수 있다 | 3차/client-ux |
| 파비콘 404(FAV-1) | 실기기·전체 Chrome 에서 `/favicon.ico` 404 + 콘솔 오류 1줄 | 3차/e2e |
| 기각 심사서의 functionId | 중복 인용으로 기각된 심사서도 functionId·supportedActions 를 채운 채 verdict rejected — UI 가 기능 이름을 크게 보이면 헷갈릴 수 있다 | 2차/acceptance openIssues |
| 기능 표 `range` 필드 | 거리 규칙은 `engine/functions.ts` 에 기능별로 있고 표의 range 필드는 읽지 않는다 — 지금은 일치하나 표만 고치면 어긋날 수 있다 | 2차/spec-audit |
| meaningSource 'candidate' 검증 | 실제 파서 후보인지 확인하지 않는다(표시 전용, 상태·심사 영향 없음) | 2차/review-game |

## 15. C6 — 사람 대상 재미·균형 검증 (인계)

- 상태: **— 미실시**. 이 저장소의 어떤 자동화도 C6 를 대신하지 않는다(명세: "단순 클릭 횟수로 재미를 결론내리지 않는다").
- 인계 문서: [`PLAYTEST.md`](PLAYTEST.md) — 목적, 준비(두 기기·서로 화면이 보이지 않게), 회차(역할 교대, 1회차 말 없이·2회차 말 허용), 관찰 기록지(빈 칸), 사후 질문, 판정 원칙, **자동 검증으로 정하지 못한 설계 문턱**(최소 근거 2칸·금지어 오검출·부정문·의문문·기능 잔량 공유·3장 마지막 신호·가로 휴대폰).
- 실기기 점검(Android Chrome·iPad Safari, 세로/가로 × 레이아웃·터치·`<dialog>`·`100dvh`·가상 키보드·입력 확대·회전·인쇄·3장 긴 버튼·외장 키보드·끊김 복귀·색 비의존)도 같은 문서의 '실기기 점검 인계' 표로 넘긴다(기록 칸 빈 채). 에뮬레이션 측의 점검 방법은 [`E2E.md`](E2E.md) §5.

## 부록 A. 자동 테스트 파일별 개수 (문서 재실행, `npx vitest run --reporter=json`)

36파일 818개 모두 통과.

| 파일 | 통과/전체 | 파일 | 통과/전체 |
|---|---|---|---|
| `test/acceptance/c1.test.ts` | 3/3 | `packages/room-core/test/codes.test.ts` | 6/6 |
| `test/acceptance/c2.test.ts` | 3/3 | `packages/room-core/test/service.test.ts` | 39/39 |
| `test/acceptance/c3.test.ts` | 4/4 | `packages/room-core/test/review.service.test.ts` | 27/27 |
| `test/acceptance/c4.test.ts` | 7/7 | `packages/room-core/test/claim-nonce.test.ts` | 25/25 |
| `test/acceptance/c5.test.ts` | 12/12 | `apps/server/test/server.test.ts` | 14/14 |
| `test/regression/wave3.ws.test.ts` | 2/2 | `apps/server/test/review.server.test.ts` | 11/11 |
| `test/replay/replay.test.ts` | 14/14 | `apps/server/test/review.client.test.ts` | 13/13 |
| `packages/game-cage/test/engine.adapter.test.ts` | 5/5 | `apps/server/test/claim-nonce.server.test.ts` | 12/12 |
| `packages/game-cage/test/engine.routes.test.ts` | 9/9 | `apps/client/test/past-ui.test.ts` | 79/79 |
| `packages/game-cage/test/engine.rules.test.ts` | 24/24 | `apps/client/test/catalog-serialize.test.ts` | 18/18 |
| `packages/game-cage/test/views.test.ts` | 16/16 | `apps/client/test/tutorial.test.ts` | 10/10 |
| `packages/game-cage/test/parser.test.ts` | 50/50 | `apps/client/test/separation.test.ts` | 10/10 |
| `packages/game-cage/test/judge.test.ts` | 28/28 | `apps/client/test/announce.test.ts` | 6/6 |
| `packages/game-cage/test/review.parser.test.ts` | 73/73 | `apps/client/test/session-errors.test.ts` | 13/13 |
| `packages/game-cage/test/wave3.parser.test.ts` | 134/134 | `apps/client/test/future-status.test.ts` | 11/11 |
| `packages/game-cage/test/review.info.test.ts` | 65/65 | `apps/client/test/past-layout.test.ts` | 6/6 |
| `packages/game-cage/test/review.rules.test.ts` | 50/50 | `apps/client/test/labels-ko.test.ts` | 1/1 |
| `packages/game-cage/test/review.robust.test.ts` | 4/4 | | |
| `packages/game-cage/test/wave3.rules.test.ts` | 14/14 | | |
