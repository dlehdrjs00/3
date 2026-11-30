# 검수 기록 (QA)

> 원 명세의 납품 요구: "검수 ID별로 실행 환경·입력·관측 결과를 기록한다. Android Chrome 및 iPad Safari에서 세로/가로 레이아웃과 입력을 점검하며,
> 실기기·에뮬레이션·미검증 항목을 구분한다. 사람 대상 재미·균형 검증은 자동 테스트와 구분해 인계한다."
>
> - **검수 기준일**: 2026-11-30. 대상: 기준 커밋 `999cbce`(5차) 위의 6차 작업 트리(팀장 결정 D1~D7 — 파서·사전의 잡음 낱말 보기·극복 목록 보강·승리 동의어·사소한 오검출 해소, 클라이언트 회전 뒤 초점 요소 스크롤, 6차 적대 검토 지적의 최종 수정, 커밋 전). 5차까지의 기록은 그대로 두고 6차 결과를 앞에 더했다.
> - 이 문서는 2차~6차 작업자 보고(qaRecords·수정 보고·적대 검토)를 검수 ID별로 옮기고, 문서 작업 때 직접 다시 실행한 결과(§3)를 더한 것이다.
>   **보고에 없는 수치는 쓰지 않았다.** 같은 ID 가 여러 보고에 있으면 최신(6차)을 앞에 쓰고, 내용이 다르면 이전 기록도 함께 남겼다.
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

출처 표기: `2차/작업자 키`, `3차/작업자 키`, `4차/작업자 키`(parser-lexicon·rules4·client4·harness4·e2e4·review4·followup4), `5차/작업자 키`(parser5 (G')·client5 배치·e2e5 E2E·review5p 후속 수정 독립 검토·fix5 후속 수정·harness5 전체 재검증·review5f 최종 적대 검토·fixF 최종 수정), `6차/작업자 키`(parser6 파서·사전 D1·D4·D5·D6 · client6 클라이언트 D7 · harness6 전체 재검증 · review6 적대 검토 · fix6 최종 수정), `문서`(이 문서 작업 때 다시 실행).

## 1. 실행 환경

| 항목 | 값 |
|---|---|
| OS | Linux 6.18.44 x86_64 (헤드리스 컨테이너) |
| Node / npm | v22.23.5 / 10.9.9 |
| TypeScript · Vitest · tsx · ws · Vite · Preact | 5.6.3 · 2.1.8 · 4.19.2 · 8.18.0 · 5.4.11 · 10.25.1 |
| 방 서버(자동 테스트) | `startServer({port: 0, host: '127.0.0.1', dbPath: ':memory:', quiet: true})` — 실제 HTTP + WebSocket, `RoomService` + `SqliteStore`(node:sqlite), 등록 어댑터 `cageAdapter` |
| 방 서버(E2E) | `apps/server/src/main.ts`, `CAGE_HOST=127.0.0.1`, 포트 범위(기본 8811~8819, 4차 `--ports 8821-8823`·후속 `8871-8879`, 5차 `8831-8839`(E2E 작업자)·`8841-8849`(하네스)·`8861-8869`(문서), 6차 `8871-8879`(하네스)·`8881-8889`(최종 수정)·`8891-8899`(문서)) 중 빈 곳, `CAGE_DB=:memory:`, 정적 `e2e/out/dist` |
| 브라우저 | Playwright 1.63.0 + Chromium 158.0.8127.36 헤드리스 셸(chromium_headless_shell-1243). 전체 Chrome 실행 파일(`/opt/pw-browsers/chromium-1243/chrome-linux64/chrome`, 헤드리스 모드)로도 E2E 1회 |
| 기기 프로필(에뮬레이션) | Pixel 7 412×839 / 가로 863×360 (DPR 2.625, Android 14 Chrome 153 UA, 5차: 같은 컨텍스트에서 뷰포트만 390×844·844×390 으로 바꾼 재측정·회전 포함) · iPad (gen 7) 810×1080 / 가로 1080×810 (DPR 2, iPad Safari UA — **엔진은 Chromium**) · 4차 S7: Galaxy S8 360×740 (DPR 3, Android 7 Chrome 153 UA) · iPhone 13 UA 390×844 (DPR 3, **엔진은 Chromium**) · 데스크톱 1280×800, 1280×860 |
| WebKit(Safari 엔진) | 설치 안 됨(설치 금지 환경) → 미검증 |
| 실기기 | 없음 → Android Chrome·iPad Safari 실기기 미검증 |

## 2. 한눈 요약 — 인수 테스트 C1~C6

| ID | 명세 합격 기준(요약) | 판정 | 근거 | 재현 명령 |
|---|---|---|---|---|
| C1 | 같은 새장·안쪽 그을음으로 두 기준 문장 각각 제출 → 두 경로 관문 통과, 기능·행동·빚·일기 다름. 바깥 흔적은 안쪽 잔여물 근거가 아님 | ✓ 통과 | 자동 테스트 — `test/acceptance/c1.test.ts` 3개. 6차 하네스 인수 2회 반복 매회 통과, 문서 재실행(§3 전체 vitest) 통과(5차 3회·4차 5회 반복도 통과). 6차 파서 변경(D1·D4·D5·D6·최종 수정) 뒤에도 두 기준 문장은 각각 후보 1개(`wave6.parser` '유지', `wave6.final`, 6차 하네스 999cbce 대비 JSON 같음 — 5차도 c227de2 대비 같음) | `npx vitest run test/acceptance/c1.test.ts` |
| C2 | '순간이동했다'·'사람을 집으로 돌려보냈다'·'만능 열쇠'·같은 증거 두 번 → 실행 권한 없음, 이유·다음 행동 표시, 정당한 조합으로 복구 | ✓ 통과 | 자동 테스트 — `c2.test.ts` 3개, 6차 하네스 2회 반복 + 문서 재실행(5차 3회·4차 5회 반복) | `npx vitest run test/acceptance/c2.test.ts` |
| C3 | 미래만 제출 반복 / 과거만 문을 누름 → 관문 미통과, 두 역할 모두 필요 | ✓ 통과 | 자동 테스트 — `c3.test.ts` 4개, 6차 하네스 2회 반복 + 문서 재실행(5차 3회·4차 5회 반복) | `npx vitest run test/acceptance/c3.test.ts` |
| C4 | 시험 중 어둠 담고 되감기 / 관문 뒤 옛 버전 제출 / 확정 직후 재접속 → 자원·빚 보존, 낡은 변경 거부, 전시·보상 중복 없음, 상대 비공개 상태 비전송 | ✓ 통과 | 자동 테스트 — `c4.test.ts` 7개(실제 `RoomClient` 끊김 재전송 포함), 6차 하네스 2회 반복 + 문서 재실행(5차 3회·4차 5회 반복) | `npx vitest run test/acceptance/c4.test.ts` |
| C5 | 8개 경로 무모델 재생 → 첫 방부터 도록까지, 잘못 쓴 효과도 시험 리셋 후 회복, 다음 장에서 이전 결과 실제 참조 | ✓ 통과 | 자동 테스트 — `c5.test.ts` 12개(4차에 3장 사건 과거형 기대로 갱신 — §5.1) + `npm run replay` 8/8(단언 2202개, 도록 해시 2회 일치·`docs/REPLAY.md` 와 같음 — 6차 하네스 2회·문서 2회, 5차 하네스 3회·문서 2회) + 시드 9~393(간격 8) `--once` 49회(5차 2번·6차 하네스 1번 — 경로별 해시 392개가 세 번 모두 바이트 단위로 같음) + 기준 시드 1~8 = 시드 1~400 전부 실패 0 | `npx vitest run test/acceptance/c5.test.ts` · `npm run replay` |
| C6 | 실제 두 사람이 역할을 바꿔 플레이 → 의외의 해석·현장 선택 설명 기록(클릭 수로 결론 금지) | — 미실시 | 자동화 대상 아님 → [`PLAYTEST.md`](PLAYTEST.md) 로 인계(기록지 빈 채) | — |

그 밖의 묶음:

| 묶음 | 판정 요약 | 절 |
|---|---|---|
| 방 서버 계약(중복·낡음·한 번 커밋·좌석별 투영·네임스페이스·입장 멱등·추측 제한·보안 헤더) | ✓ (RR-13 잔여 위험 1건은 §14) | §7 |
| 정보 분리·결정론·행동 목록·견고성 | ✓ | §8 |
| 파서·심사 | ◐ — **6차**: 팀장 결정 D1(잡음 낱말 보기)·D4(극복 목록)·D5(승리 동의어)·D6(사소한 오검출) 반영, D2·D3 은 유지 결정. 6차 적대 검토 R6-* 11건(확인 9·plausible 2, minor 6·nit 5) 가운데 5건 수정·1건 일부 수정(R6-WIN-OPPONENT-HIDDEN)·nit 4건 미수정·문서 1건은 이 문서 작업에서 고침(§12.7). 5차에 남았던 R5-*·R5F-* 가운데 R5-OVERCOME-WHITELIST-FP·R5F-ISOLATED-NOISE-TOKEN-BYPASS·R5F-IGYEO-GYEOU-FP 는 해결, R5-VICTORY-SYNONYM-GAP·R5-OVERCOME-COMPOUND-BYPASS 는 일부 해결(§12.6). 5차까지: R3-PARSER-* 5건·R4-PARSER-* 7건 해결 유지, R5-* 15건·R5F-* 10건 기록(§12.4·§12.5). 남은 것은 §14 | §8·§12 |
| 규칙·뷰(표시 이름·사건 시제) | ✓ — R3-Q1 해결, 3장 사건 과거형 | §8·§12 |
| UI·접근성·레이아웃 | ✓ — 회전 초점(이동 버튼·빠른 이동 — 5차 E2E `[JUMP-ROTATE]`), 5차 결정 7 달성: 휴대폰 가로(863×360·844×390) 첫 행동 버튼 전체가 첫 화면 안(`[LAND-FIT]`) · **6차 결정 D7**: 회전 뒤 초점을 지킨 요소가 화면 밖이면 보이게 스크롤(개발 하네스 24경우 중 회전 직후 화면 밖 22 → 0, 회전 전부터 화면 밖이던 초점으로는 끌려가지 않음 — 작업자 Playwright, E2E 점검은 아직 없음) | §9 |
| 기기(Android Chrome·iPad Safari) | 에뮬레이션 ✓, **WebKit·실기기 ○ 미검증** | §10 |
| 브라우저 E2E | ✓ 7/7 시나리오, 단계 142/142, error 점검 273/273, warn 0(관찰 5) — 6차 하네스 1회·최종 수정 작업자 1회·문서 1회, 5차 E2E 작업자 3회·하네스 1회·문서 1회 모두 같은 숫자 | §11 |

## 3. 이 문서 작업 때 다시 실행한 결과 (출처: 문서, 2026-11-30 17:30~17:35 UTC)

환경은 §1 과 같다(Linux 6.18.44 x86_64, Node v22.23.5, npm 10.9.9). 6차 작업자가 모두 끝난 뒤(파서 parser6·클라이언트 client6·적대 검토 review6·최종 수정 fix6)의 작업 트리(999cbce + 소스·테스트 변경 6파일 + 새 테스트 2파일, 커밋 전)에서 실행했다. 실행 앞(17:30:18)과 뒤에 그 8파일의 sha256 이 같았다.
6차 하네스 재검증(harness6, 아래 줄)은 최종 수정 **전** 트리였으므로, 그 뒤에 바뀐 것(새 회귀 파일 `test/regression/wave6.final.test.ts`, 파서·사전, `apps/client/src/ui/keepFocus.ts`, 빌드 크기)을 이 표에서 다시 쟀고, 클라이언트와 파서가 바뀌었으므로 E2E 도 1회 돌렸다. `npm start`·`npm run dev` 는 4차~6차에 서버 코드(`apps/server`·`packages/room-core`·`scripts`)가 바뀌지 않아 다시 돌리지 않았다(3차 문서 재실행 결과는 맨 아래 줄).

| 명령 | 관측 | 판정 |
|---|---|---|
| `npx tsc --noEmit -p tsconfig.json`(17:30:29) | 오류 0, 출력 0바이트, 종료 코드 0(5.6초 — 아래 vitest 와 겹쳐 돎). `--listFilesOnly` 로 보면 node_modules 밖 166개 파일(6차 하네스 165 + `wave6.final.test.ts`) | ✓ |
| `npx vitest run`(= `npm test` 와 같은 범위, 17:30:25 시작) | 49파일 1935개 통과, 실패 0(25.5초) — 파일별 개수는 부록 A. 6차 새 파일 `packages/game-cage/test/wave6.parser.test.ts` 131·`test/regression/wave6.final.test.ts` 62, 개수가 바뀐 파일 `apps/client/test/focus-keep.test.ts` 13 → 26. 인수 5파일 29개(c1 3 · c2 3 · c3 4 · c4 7 · c5 12)도 이 실행 안에서 통과 — `test/acceptance` 만 따로 돌리지는 않았다(6차 하네스는 따로 2회, 매회 29/29) | ✓ |
| `npm run -s replay`(17:31:01~17:31:05) | 8/8 경로, 단언 2202개(1회 1101 — ACE 134 · ACF 141 · ADE 136 · ADF 136 · BCE 135 · BCF 136 · BDE 137 · BDF 146), 명령 수 88/73/88/68/96/75/96/76, 도록 해시 2회 8/8 일치·경로별 모두 다름, 정보 분리 위반 0(과거 700개 메시지 5,492,113바이트 · 미래 652개 8,525,397바이트), 마지막 줄 `결과: 통과 (8/8 경로)`, 종료 코드 0 | ✓ |
| `npm run -s replay -- --json`(17:31:05~17:31:10) | stdout 175,956바이트가 그대로 `JSON.parse` 됨(ok=true, runs 2 × 경로 8, determinism pairs 8 모두 same). JSON 안의 64자 16진 문자열 32개가 모두 `docs/REPLAY.md` 에 있다 → `--write-doc` 은 돌리지 않았다(바뀌는 것은 소요 ms·생성 시각뿐) | ✓ |
| `npm run build -- --outDir <scratchpad>/docs6/dist --emptyOutDir`(17:31:21) | 성공 — 87모듈(631ms), `index.html` 1.21 kB(gzip 0.84 kB, 디스크 1,340바이트, `rel="icon"` 1개), CSS 60.08 kB(gzip 13.26 kB, 디스크 60,123바이트), JS 210.90 kB(gzip 81.31 kB, 디스크 239,012바이트). 6차 하네스(최종 수정 전) 208.47 kB, 5차 문서 206.70 kB — 늘어난 것은 사전·파서·`keepFocus.ts` 변경으로 보이나 따로 나눠 재지 않았다 | ✓ |
| `npm run e2e -- --ports 8891-8899`(헤드리스 셸, `NODE_PATH=/opt/node22/lib/node_modules`, `PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers`, 17:31:26~17:32:37 UTC — report.json startedAt·finishedAt, 빌드부터) | 7/7 시나리오 통과, 단계 142/142, error 점검 273/273, warn 실패 0(관찰 5), known 0, 셀렉터 조회 329번·대체 0번, 종료 코드 0. 시나리오별(단계/점검) S1 29/30 · S2 15/6 · S3 9/14 · S4 50/109(관찰 3) · S5 12/27 · S6 17/31 · S7 10/56(관찰 2). `[LAND-FIT]` 863×360·844×390 모두 288/332px, `[JUMP-ROTATE]` 4/4, `[R3-CLIENT-ROTATE-MOVE-FOCUS]` Pixel 7·iPad 세로 `past-move-furnace` 유지. 끝난 뒤(17:32:51) node·vite·chrome·tsx·playwright 프로세스 0개, 듣는 TCP 소켓은 환경 자체의 34771·39623 뿐(lsof) | ✓ |
| 5차 후속 수정 독립 검토 탐침 `review5/findings5.probe.ts`(저장소 밖, `PARSER_ROOT=tree`, 17:34:17~17:34:45 UTC) | 128개 중 122개 통과·6개 실패. 5차 문서 재실행의 실패 13개 가운데 7개가 6차 결정으로 통과(R5-OVERCOME-WHITELIST-FP 나머지 4 · R5-OVERCOME-COMPOUND-BYPASS '적군의공포를' 1 · R5-VICTORY-SYNONYM-GAP '무찔렀다'·'격파했다' 2). 남은 6개: R5-OVERCOME-COMPOUND-BYPASS 3('마왕어둠을'·'상대편어둠을'·'시합에서 어둠을' — §14), R5-VICTORY-SYNONYM-GAP 2('물리쳤다'·'꺾었다' — 결정 D5 로 넣지 않음), R5-NOMINAL-DOUBLE-NEG 1(정책상 보수적). 엔진 체인 16건 기대대로(부정·금지 12건 src=null·기각, 오검출 대조 4건 auto·승인), 성능 묶음 최악 7.38ms(vitest 실행 중) | ✓ (남은 6개는 결정·§14) |
| 문서 예문 확인(저장소 밖 tsx 스크립트 `scratchpad/docs6/ex.mts` — 현재 `parseSentence`) | DESIGN §11·§15·PLAYTEST·이 문서에 새로 인용한 예문 160문장과 6차 적대 검토 재현 문장 29개(`review6/findings6.txt`)가 문서에 적은 판정대로 나옴(§12.7 '수정 뒤' 열). 999cbce 사본(`harness6/base`)으로 14문장을 대조: '순간 # 이동'은 999cbce 에서도 금지(기호는 정규화에서 공백), '영 永 원히'·'모든 3 곳에'·'무 찌르듯'·'새장으로 벽(청동판·그릇)을 쳐부쉈다'(999cbce SPARSE) 는 6차에 금지로, '만 2 능'은 key 에 infinite 가 더해짐, '어디 든든한 곳'·'마스터 키우기'·붙여 쓴 '이겨우'·'마스터키울' 은 금지 아님으로 바뀜, '마왕서리를 이겨 냈다'는 둘 다 허용 | ✓ |

6차 최종 수정 작업자 확인(참고, fix6): vitest 49파일 1935개, E2E(`--ports 8881-8889 --quiet`) 7/7·단계 142/142·점검 273/273·경고 0·알려진 문제 0, 방 서버 종료.
6차 하네스 재검증(참고, harness6, 16:36~16:42 UTC, 최종 수정 전 트리): tsc 오류 0(165파일), vitest 48파일 1873개, 인수 2회 매회 5파일 29개, `npm run replay` 1회 + `--json` 1회(해시·단언·감사가 REPLAY.md 와 같음), 시드 스윕 `--seed {9,17,…,393} --once --json` 49회(392경로·단언 53,949개·감사 위반 0·경로별 해시 392개가 5차 스윕 두 번과 바이트 단위로 같음), 빌드 87모듈 JS 208.47 kB·CSS 60.08 kB, E2E(`--ports 8871-8879`, 16:40:54~16:42:06) 7/7·142/142·273/273·warn 0(관찰 5)·대체 0, 끝난 뒤 남은 프로세스 0. 파서 비교: 999cbce 대비 scripts·test/helpers·test/acceptance·test/replay·wave3.ws·e2e 의 한글 문자열 724개 × 3장 = 2,172건 범주·후보·JSON 달라짐 0, C1 기준 문장 두 개 JSON 같음. 검증 처음(16:36)과 끝(16:42)에 변경 7파일 sha256 같음.
5차 문서 재실행(참고, 15:42~15:56 UTC, 5차 최종 수정 뒤 트리): tsc 오류 0(164파일), vitest 47파일 1729개, 인수 5파일 29개, replay 8/8·단언 2202개·`--json` 해시 REPLAY.md 와 같음, build 87모듈 JS 206.70 kB·CSS 60.08 kB, E2E(`--ports 8861-8869`) 7/7·142/142·273/273·warn 0(관찰 5), review5 탐침 115/128(13개 실패 — 위 줄에서 6개로 줄어듦), 예문 184문장 + review5f 재현 37문장 확인.
5차 하네스 재검증(참고, harness5, 15:05~15:14 UTC, 5차 최종 수정 전 트리): tsc 오류 0(163파일), vitest 46파일 1657개, 인수 3회 매회 5파일 29개, replay 2회 + `--json` 1회, 시드 스윕 49회 × 2번(392경로·단언 53,949개·감사 위반 0), 빌드 JS 206.08 kB, E2E(`--ports 8841-8849`) 7/7·142/142·273/273. 파서 비교: c227de2 대비 2,172건 달라짐 0.
4차 문서 재실행(참고, 13:23~13:27 UTC): tsc 오류 0, `npm test` 44파일 1215개, replay 8/8·단언 2202개, build 87모듈·`index.js` 202.41 kB, 3차 탐침 20/20·4차 탐침 40/40.
3차 문서 재실행(참고, 11:15~11:25 UTC): typecheck 오류 0, `npm test` 36파일 818개, replay 8/8·단언 2154개, build 85모듈·`index.js` 194.37 kB, `npm start`(8851)·`npm run dev`(8852/5188)에서 `/healthz` 200·보안 헤더 3종·WebSocket 탐침(DOC-protocol-smoke, §7) 통과.

## 4. C1~C4 인수 테스트 — 검수 ID별 (test/acceptance)

공통 실행 환경: Linux 6.18.44 x86_64, Node v22.23.5, vitest 2.1.8, ws 8.18.0. 실제 방 서버 `startServer(port 0, 127.0.0.1, ':memory:' node:sqlite, cageAdapter 원본, 서버 난수 시드)`, 좌석마다 실제 WebSocket 1개(브라우저 없음). 엔진·RoomService 를 직접 부르지 않고 프로토콜만 거친다. 행동은 각 좌석 `view.actions` 에서만 고른다(예외: `draftPaper` 템플릿).
관측값은 2차 인수 작업자 기록이며 같은 테스트가 3차~5차 작업 트리에서도 매번 통과했다(3차 하네스 7회·문서 1회, 4차 하네스 5회 반복·후속 1회·문서 1회, 5차 하네스 3회 반복·문서 1회). 재현: `npx vitest run test/acceptance/c<n>.test.ts`.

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
| C1 · C2 · C3 · C4 (4차 재확인) | 4차 작업 트리(파서·규칙·클라이언트 수정 뒤)에서 `test/acceptance` + `test/regression` 5회 반복(하네스), `test/acceptance` 1회(후속), 인수+회귀 1회(문서) | 매회 C1 3/3 · C2 3/3 · C3 4/4 · C4 7/7. 인수 테스트 기대값은 C5 시제 2곳 말고 바뀌지 않았다 | ✓ | 자동 테스트 | 4차/harness4·followup4, 문서 |
| C1 · C2 · C3 · C4 (5차 재확인) | 5차 작업 트리(파서 (G')·후속 수정, 클라이언트 배치 수정 뒤)에서 `npx vitest run test/acceptance` 3회(하네스 15:06:19·23·27 UTC, 최종 수정 전) + 1회(문서, 최종 수정 뒤) + 전체 vitest 2회(하네스·문서) | 매회 C1 3/3 · C2 3/3 · C3 4/4 · C4 7/7. 인수 테스트 파일·기대값은 5차에 바뀌지 않았다 | ✓ | 자동 테스트 | 5차/harness5, 문서 |

## 5. C5 — 8경로 전수 (test/acceptance/c5.test.ts · npm run replay)

### 5.1 인수 테스트 c5 (서버 난수 시드)

| 검수 ID | 실행 환경 | 입력 | 관측 | 판정 | 근거 | 출처 |
|---|---|---|---|---|---|---|
| C5-8경로 | §4 공통 환경, 경로마다 방 1개(서버 1개 공유), 실행마다 비밀 값 다름 | ACE·ACF·ADE·ADF·BCE·BCF·BDE·BDF. 장마다 잘못 쓰기 → 모든 관문 선택지 pressGate → resetTrial → 정상(1장 A 통로 담기 / B 화로·입구 빛새 낭비, 2장 C 계단 공명 ×2 / D 계단 반사 ×2, 3장 E 우물·수로 물 낭비 / F 우물·신호대 거르기). 어둠 방출 ACE 마당 · ACF 종실 · ADE 창턱 · ADF 시험 중 마당 → 되감기 → 레버 벽 | 8경로 모두 ended, 두 좌석 catalog 동일, 확정 전시 정확히 3개, 경로당 명령 73~119건·되감기 3~4회. 낭비 사건은 도록 0건. 2장 검은 띠 맥락에 방출 칸 이름, 탄 자국 면 = 1장 표식. 3장 이월 청동판 vibration@rim(C)/light_mark@inner(D), 마지막 신호·맺음말이 2장 기능을 따름. '정오에 잠깐 밤이 왔다'는 ACE·ADE 뿐(시험 중 마당 방출을 되감은 ADF 에는 없음). 2차 10회 반복 모두 통과 | ✓ | 자동 테스트 | 2차/acceptance |
| C5-추가 | 같음 | ADE 에서 관측 틈(dim, 반사 표적)에 방출. BCF 에서 벽돌을 늦게 읽음: 레버 pressGate → 시험 중 벽돌 조사 → resetTrial → 공명 → 레버 | 지속 어둠이 있어도 반사로 걸쇠 공개 → 통과(정오 일기 없음). BCF: `debt_open` → 조사로 resolved → 되감은 뒤에도 resolved 유지 → 통과 | ✓ | 자동 테스트 | 2차/acceptance |
| C5 (3차 재확인) | Linux 6.18.44 · Node v22.23.5 · vitest 2.1.8 · ws 8.18.0 · port 0 :memory: | c5.test.ts 12개, 5회 + 전체 2회 | 7회 모두 12/12 | ✓ | 자동 테스트 | 3차/harness-regression |
| C5 (4차 재확인 · HARNESS4-C5-TENSE) | Linux 6.18.44 · Node v22.23.5 · vitest 2.1.8 · ws 8.18.0 · port 0 :memory: | c5.test.ts 12개. 하네스 수정 전 전체 실행에서 8경로 테스트 8개 + '경로 사이' 1개 = 9개 실패 — 3장 마지막 신호 사건이 과거형으로 바뀐 **의도된 계약 변경**. `test/acceptance/c5.test.ts:106-118` 기대값을 과거형 글자('울렸다'·'던졌다')와 `FINAL_SIGNAL_TEXT` 상수 둘 다로 고정하고 현재형 부재(`not.toMatch(/울린다\|던진다/)`)를 더함(약화 아님) | 수정 뒤 12/12, 인수 5회 반복 29/29, 후속·문서 재실행 12/12 | ✓ | 자동 테스트 | 4차/harness4 |
| C5 (5차 재확인) | Linux 6.18.44 · Node v22.23.5 · vitest 2.1.8 · ws 8.18.0 · port 0 :memory: | c5.test.ts 12개 — 인수 3회(하네스) + 1회(문서) + 전체 2회 | 매회 12/12. 5차에 기대값 변경 없음 | ✓ | 자동 테스트 | 5차/harness5, 문서 |

### 5.2 리플레이 경로별 (시드 고정)

실행 환경: Linux 6.18.44 x86_64 · Node v22.23.5 · tsx 4.19.2 · `npm run replay` · 경로마다 새 `startServer(port 0, :memory:)` + 시드 고정 어댑터(`scripts/lib/seededAdapter.ts` — 방 생성 옵션 `replaySeed` 로 시드만 고정, apply·view 는 원본 cageAdapter), WS 두 좌석. 각 봇은 **자기 소켓이 받은 뷰만** 본다(공유 값은 방 버전 숫자뿐). 대본: `scripts/lib/routes.ts`(2차부터 바뀌지 않음). 장마다 엉뚱한 곳 사용 → 관문 거절 → 되감기 → 회복. 상세 표: [`REPLAY.md`](REPLAY.md).
4차 변화: 3장 마지막 신호 사건 문장을 과거형으로 바꾸고('울린다'→'울렸다', '던진다'→'던졌다') 흔적 사건·그늘 칸 방출 문장도 과거형이 되어 **도록 해시 8개가 모두 바뀌었다**(규칙 작업자가 미리 알린 값과 같음 — 의도된 변화). 러너 결말 단언에 시제 검사 3개(`FINAL_SIGNAL_TEXT.action` 과거형 · 도록 3장 마지막 신호 사건이 상수로 시작해 과거형으로 끝나고 현재형 없음 · 도록 사건·일기 문장 모두 과거형)를 더해 1회 단언 수가 1077개(3차)에서 1101개로, 2회 합계가 2154개에서 2202개로 늘었다. 4차 파서 수정(R3·R4)은 대본 문장 결과를 바꾸지 않았다(SCRIPT-SENTENCES-PARSE-UNCHANGED, §6). **5차**: 파서·사전 변경((G')·후속·최종)이 대본 문장 결과를 바꾸지 않아(§6 SCRIPT-SENTENCES-PARSE-UNCHANGED 5차) 단언 수·명령 수·도록 해시 8개가 4차와 모두 같다 — 5차 하네스 3회(2회 + `--json`)·문서 2회. 아래 단언 수는 문서 재실행(§3) 값이고, 해시는 4차 하네스 2회·후속 작업자 2회·4차 문서 1회·5차 하네스 3회·5차 문서 2회가 모두 같다. 명령 수는 3차와 같다.

| 검수 ID | 입력(대본) | 관측(4차) | 판정 | 근거 | 재현 · 출처 |
|---|---|---|---|---|---|
| C5-route-ACE | 시드 1. 1장 A(갈림길 담기, 엉뚱하게 통로 담기) → 2장 탐색 중 종루 마당(햇빛) 방출 → C 타일 {plate,resonate,sound,on_strike}(엉뚱하게 계단 울림) → 3장 E 문장 '광부들은 그릇으로 물을 날랐다' + 후보 선택(엉뚱하게 수로에 붓기) | 통과. 명령 88(60/28), 단언 134, 되감기 1/1/1, 마당 방출(햇빛 칸), '정오에 잠깐 밤이 왔다' 있음, 3장 시설 청동판(공명), 마지막 신호 사건 '청동판을 신호대에 매달아 울렸다(…)'. 도록 해시 `fb3ac5641d7d…` 2회 같음(3차 `938a63f4be15…`) | ✓ | 자동 테스트 | `npm run replay -- --routes ACE --seed 1` |
| C5-route-ACF | 시드 2. 2장 시험 중 마당 방출 → 미래 재조사 → 엉뚱한 울림 → 되감기(방출 취소) → 나선 계단 재방출. 3장 F 타일 {bowl,filter,muddy_water,on_pour} | 통과. 명령 73(43/30), 단언 141, 되감기 뒤 빚 open·새장 어둠 1 복원·첫 검은 띠 present=false, 일기는 나선 계단만. 해시 `5070efe656df…` 2회 같음(3차 `7cd84da31901…`) | ✓ | 자동 테스트 | `npm run replay -- --routes ACF --seed 2` |
| C5-route-ADE | 시드 3. 2장 창턱(햇빛) 방출 → D 원문 '수로의 노래를 부르던 판'(사전에 없음) + 타일 {plate,reflect,light,on_sunlight} → 3장 E | 통과. 명령 88(60/28), 단언 136. 2장 D 원문은 전시 제목으로 보존, **승인 문장 = '광부들은 해가 비치면 청동판으로 빛을 비추었다.'**(타일 문장), 3장 E 승인 문장 = 원문, 마지막 신호 '청동판으로 노을빛을 던졌다(종루에서 고착된 ◇ 반사)'. 해시 `11588e5df293…` 2회 같음(3차 `3d4ada75faec…`) | ✓ | 자동 테스트 | `npm run replay -- --routes ADE --seed 3` |
| C5-route-ADF | 시드 4. 2장 관측 틈(그늘, 반사 표적) 방출 → D → 3장 F | 통과. 명령 68(40/28), 단언 136, 어둠이 고인 관측 틈으로도 반사가 걸쇠를 드러냄. 해시 `dcf874402d0f…` 2회 같음(3차 `c2781ba423cb…`) | ✓ | 자동 테스트 | `npm run replay -- --routes ADF --seed 4` |
| C5-route-BCE | 시드 5. 1장 B(화로 받침대, 엉뚱하게 화로에서 빛새 놓침) → 2장 미래가 벽돌 윗면 화살을 읽고 그 면 조사 → C → 3장 E | 통과. 명령 96(66/30), 단언 135, 탄 자국 → 서쪽 면 조사로 빚 회수, 이월 새장에서 ember_scorch@inner. 해시 `665016d49623…` 2회 같음(3차 `375b4922a27a…`) | ✓ | 자동 테스트 | `npm run replay -- --routes BCE --seed 5` |
| C5-route-BCF | 시드 6. 2장 화살이 가리키지 않는 동쪽 면을 먼저 조사 → 북쪽 면 → C → 3장 F | 통과. 명령 75(44/31), 단언 136, 다른 면 조사로는 빚 그대로, 3장 시설 청동판(공명), 사건 '청동판을 신호대에 매달아 울렸다(종루에서 고착된 ◎ 공명)'. 해시 `ecdc8998154e…` 2회 같음(3차 `9451ee59d395…`) | ✓ | 자동 테스트 | `npm run replay -- --routes BCF --seed 6` |
| C5-route-BDE | 시드 7. 1장 B → 2장 벽돌 동쪽 면 → D → 3장 E | 통과. 명령 96(66/30), 단언 137. 해시 `5fca10331fb9…` 2회 같음(3차 `ad3053c5d246…`) | ✓ | 자동 테스트 | `npm run replay -- --routes BDE --seed 7` |
| C5-route-BDF | 시드 8. 1장 먼저 형태+화로 맥락만 인용 → 기각 → 같은 논문에 안쪽 그을음을 더해 승인 → B → 2장 D → 3장 F | 통과. 명령 76(44/32), 단언 146. 첫 심사 rejected·missing trace·'장소만으로…'·ritual 전시, 과거에는 신호 ritual 만. **기각 심사서에 선택 줄('정설 요건 — 선택') 없음**. 해시 `f4360bf63e43…` 2회 같음(3차 `e9e63d6290de…`) | ✓ | 자동 테스트 | `npm run replay -- --routes BDF --seed 8` |
| C5-determinism | 경로마다 새 :memory: 서버 2회. 3차: `npm run replay`(시드 1~8, 2회)·`--seed 31`·`--seed 0/50/101/977/123456 --once`·`--server-seed --once`·`--seed 9..393`(간격 8) `--once` 49회. **4차**: `npm run replay` 2회(각 회 2회 재생) + `npm run -s replay -- --seed {9,17,…,393} --once --json` 49회 | **5차**: `npm run replay` 2회 + `--json` 1회(하네스), 2회(문서, `--json` 포함) 모두 8/8·해시 8/8 일치·경로별 모두 다름·실행 사이 해시 같음(REPLAY.md 와 글자 단위로 같음). 시드 스윕 49회 × 2번(15:07:30~15:09:52, 15:10:13~15:12:40) 모두 49/49·392경로·단언 53,949개(4차와 같은 수)·감사 위반 0, 경로별 해시 392개(서로 다른 해시 178개)가 두 번 같음 + 기준 시드 1~8 = 시드 1~400 전부 실패 0. 4차: 같은 방식으로 49/49·392경로·단언 53,949개 | ✓ | 자동 테스트 | 5차/harness5(H5-REPLAY·H5-SEED-SWEEP), 4차/harness4(C5-replay-determinism-4·C5-seed-sweep-4), 3차/harness-regression, 문서 재실행 |
| C5-info-audit | 리플레이 각 좌석이 도록 전까지 받은 원문 전부 | 4차·5차 같음: 과거 700개 메시지 5,492,113바이트 위반 0(미래 원문·제목·미래 전용 필드·미래 피드 없음). 미래 652개 8,525,397바이트 위반 0(비밀 기호 ▲●■ⅠⅡⅢ★◆✚·걸쇠 이름·1장 표식 이름·과거 전용 필드·과거 피드·인물(`person:`·☺·인물 라벨) 없음). 3차(5,490,232 / 8,525,337바이트)와의 바이트 차이는 사건 문장 글자 변화. 음성 대조: 상대 원문을 넣으면 반드시 잡힘 | ✓ | 자동 테스트 | 5차/harness5(H5-REPLAY-AUDIT), 4차/harness4, 문서 재실행 |
| REPLAY-json | `npm run -s replay -- --json > out 2> err` | stdout 첫 글자 `{`, `JSON.parse` 성공, ok=true, 2회·8경로·단언 2202개, 175,956바이트(4차 하네스·4차 문서·5차 하네스·5차 문서 같음), 진행 기록은 stderr(892바이트)로만. 최상위 키 ok·runs·determinism·env·seedBase | ✓ | 자동 테스트 | 5차/harness5(H5-REPLAY-JSON), 4차/harness4, 문서 |
| REPLAY-ROUTES-WORDING (4차) | `npm run -s replay -- --routes ACE --once` / `--routes ace,BDF` | 3차까지는 일부 경로만 돌려도 '결과: 통과 (8/8 경로)'. 4차: `결과: 통과 (1/1 경로) — 전체 8개 중 ACE만 재생(--routes)` / 머리말 '2경로(일부)'·`결과: 통과 (2/2 경로) — …`. 전체 실행은 `결과: 통과 (8/8 경로)` 그대로. `test/replay/report.test.ts` 4개(고치기 전 4개 모두 실패) | ✓ | 자동 테스트 | 4차/harness4, 문서 재실행(ACE) |
| TENSE-FINAL-SIGNAL-REPLAY (4차) | 러너 결말 단언(`scripts/lib/runner.ts` `checkEnding`, `scripts/lib/check.ts` `endsInPastTense` — 받침 ㅆ + '다') + 음성 대조(상수를 '울린다'·'던진다'로 바꾼 ACE·BDF) | 정상 트리 8경로 × 2회 모두 통과. 음성 대조에서는 경로마다 새 단언 2개가 실패하고 report.ok=false. `test/replay/tense.test.ts` 16개로 판정 함수와 상수(`TRACE_EVENT_TEXT` 포함) 고정 | ✓ | 자동 테스트 | 4차/harness4 |

## 6. 회귀 · 전체 테스트 (3차~6차)

| 검수 ID | 실행 환경 | 입력 | 관측 | 판정 | 근거 | 출처 |
|---|---|---|---|---|---|---|
| FULL-vitest | Linux 6.18.44 · Node v22.23.5 · vitest 2.1.8 (environment node, testTimeout 30s) | `npx vitest run` | **6차**: 하네스(최종 수정 전) 48파일 1873개 통과(24.4초, `wave6.parser` 131·`focus-keep` 26 포함), 최종 수정 작업자 49파일 1935개, 문서 재실행(최종 수정 뒤) 49파일 1935개(`wave6.final` 62 추가, 25.5초, 부록 A). **5차**: 하네스(최종 수정 전) 46파일 1657개 통과(24.4초, `wave5.parser` 262·`wave5.followup` 174 포함), 문서 재실행(최종 수정 뒤) 47파일 1729개(`wave5.final` 72 추가, 부록 A). **4차**: 하네스 수정 전 40파일 1069개 중 9개 실패(모두 `c5.test.ts` — 3장 사건 과거형으로 바뀐 의도된 계약 변경, HARNESS4-C5-TENSE) → 수정 뒤 43파일 1128개(2회). 후속 수정 뒤 44파일 1215개(후속 작업자). 문서 재실행 44파일 1215개(부록 A). 3차: 36파일 818개 | ✓ | 자동 테스트 | 6차/harness6·fix6, 5차/harness5, 4차/harness4·followup4, 문서 |
| TSC-BUILD | TypeScript 5.6.3 · Vite 5.4.11 | `npx tsc -p tsconfig.json --noEmit` · `npx tsx apps/client/src/dev/past/gen-fixtures.ts` · `npm run build -- --outDir <scratchpad> --emptyOutDir` | **6차**: tsc 오류 0(파서·클라이언트 작업자, 하네스 165파일, 문서 166파일 — 차이는 `wave6.final.test.ts`). 빌드 87모듈(하네스 JS 208.47 kB / 문서 210.90 kB, CSS 60.08 kB 그대로, `rel="icon"` 1개). **5차**: tsc 오류 0(파서·클라이언트·E2E·후속·하네스·최종 수정·문서 — 모두 `npx tsc --noEmit -p tsconfig.json`). 5차 결정 8로 `include` 에 `"e2e/**/*.ts"` 가 들어가 `e2e/lib/ch3-prep.ts` 도 검사한다(하네스 163파일, 문서 164파일 — 차이는 `wave5.final.test.ts`). 빌드 87모듈(하네스 JS 206.08 kB / 문서 206.70 kB, CSS 60.08 kB). 4차: tsc 오류 0(하네스 시작·픽스처 재생성 뒤·끝, 후속, 문서). 개발 하네스 픽스처 9개 재생성 — 옛 흔적 피드 '…문지르기 —' 4곳·'닦기 —' 2곳·'있기 —' 1곳 → 0곳, '문질렀다' 4곳. 빌드 87모듈(하네스 `index.js` 200.71 kB / 문서 202.41 kB), `index.html` 에 `rel="icon"` 1개. 4차에는 `e2e/lib/ch3-prep.ts` 가 루트 tsconfig `include` 밖이라 E2E 작업자가 scratch tsconfig(루트 extends)로 따로 오류 0 확인 | ✓ | 자동 테스트 | 6차/harness6, 5차/e2e5·harness5, 4차/harness4·e2e4·followup4, 문서 |
| ACC-REG-repeat-4 | Linux 6.18.44 · Node v22.23.5 · vitest 2.1.8 · port 0 :memory: · WS | `test/acceptance` + `test/regression` 5회 반복(후속 수정 전) | 매회 7파일 70개 통과 — 인수 29(c1 3 · c2 3 · c3 4 · c4 7 · c5 12), 회귀 41(wave3.ws 2 · wave4.review 39). 후속 뒤 `test/acceptance` 29/29(후속 작업자 1회), 문서 재실행 인수+회귀 157개 | ✓ | 자동 테스트 | 4차/harness4·followup4, 문서 |
| WAVE4-REVIEW (4차 회귀) | 같음 + 실제 서버 `startServer(port 0, ':memory:')` + WebSocket 두 좌석 | `test/regression/wave4.review.test.ts` 39개: 3차 적대 검토 탐침 20개 원문(NEG 8 · CROSSWORD 4 · BYPASS 5 · SPARSE 2 · Q1 1) + 더 강한 단언(NEGATION_NOTE·후보 1개 복귀·금지 범주, failureScenario 나머지 문장) + 음성 대조(긍정형 후보 1개, 낱자 띄어 쓰기·한 어절 매치는 계속 금지, 한 칸뿐인 문장은 계속 SPARSE) + C1 기준 문장 2개 + 실제 서버 세 경로(Q-1·BYPASS·NEG-CONTRACTION 승인 → 관문 고착) + 클라이언트 순수 함수 2건 | 39/39. **결함 재현 확인**: `git archive 28bd9ab` 기준 트리에서 클라이언트 describe 를 뺀 같은 파일 → 30개 실패·6개 통과(탐침 원문 20개 전부 실패, 통과 6개는 음성 대조와 C1) | ✓ | 자동 테스트 | 4차/harness4 |
| WAVE4-FOLLOWUP (4차 후속 회귀) | Linux 6.18.44 · Node v22.23.5 · vitest 2 | `test/regression/wave4.followup.test.ts` 87개 — R4-PARSER-* 7묶음 + R4-CLIENT-JUMPNAV-ROTATE-FOCUS + 자체 점검(지시어 '이' + 길·긴·겨울) + '유지: 기준 문장·고정 대본' | 87/87. 고치기 전 56건 실패(결함 재현) | ✓ | 자동 테스트 | 4차/followup4 |
| WAVE4-PARSER (4차 파서 단위) | 같음, 엔진 직접 | `packages/game-cage/test/wave4.parser.test.ts` 196개 — 부정 축약(-진/-질) · 낱말 경계 · 팀장 결정(우리·목숨·이기다) · 남은 우회 · 최소 근거 칸 수 · 기준 문장·고정 대본 불변 | 196/196. 같은 테스트를 28bd9ab 파서에 돌리면 85건 실패(다섯 묶음 모두 결함 재현). 3차 `wave3.parser.test.ts` BYPASS 표 2건은 결정에 맞춰 문장을 바꿈(어둠을 이겨냈다 → 승부를 이겨냈다, 우리를 구했다 → 저희를 구했다 — 같은 표면형의 금지는 계속 확인, 약화 아님) | ✓ | 자동 테스트 | 4차/parser-lexicon |
| WAVE5-PARSER (5차 파서 단위 — 결정 1·3) | Linux 6.18.44 · Node v22.23.5 · vitest 2.1.8, 엔진 직접 + 엔진 체인 | `packages/game-cage/test/wave5.parser.test.ts` 262개(파서 작업자 260 + 후속 작업자가 끝에 2개 덧붙임) — (G') 띄어쓰기 분할 145가지 · 문장부호 분할 24가지 · 엔진 재현(다글자 분할 원문은 자동 채택 없이 기각) · 그대로 허용(어절 중간 매치·joined) · (c) 오검출 수정(자연 문장) · 이기다 극복 대상 보강 · 잡음 + 띄어쓰기 분할 | 262/262. 같은 표를 c227de2 파서에 넣으면 145가지·24가지가 모두 통과(0/145·0/24 — 결함 재현). C1 기준 문장 두 개는 그대로 후보 1개 | ✓ | 자동 테스트 | 5차/parser5·fix5 |
| WAVE5-FOLLOWUP (5차 후속 회귀) | 같음 + 엔진 Bot 체인 | `test/regression/wave5.followup.test.ts` 174개 — R5-* 12묶음(§12.4) + '결정 대기' 고정(극복 목록 밖 새 명사 — 6차 결정 D4 로 '허용 + 후보 기능 일치 + 목록 밖 시간을 금지' 기대로 바꿈) + 유지(기준 문장·결정론) | 수정 전 작업 트리(파서 (G') 직후)에서 119개 실패(모두 결함 묶음, 대조 표본 실패 0) → 수정 뒤 174/174 | ✓ | 자동 테스트 | 5차/fix5 |
| WAVE5-FINAL (5차 최종 회귀) | 같음 + 엔진 Bot 체인 | `test/regression/wave5.final.test.ts` 72개 — R5F-* 6묶음(§12.5) + '알려진 한계(팀장 판단 대기)' 고정(떨어진 잡음 낱말 한계는 6차 결정 D1 로 금지 + 후보 없음 기대로 바꿈, D2·D3 한계는 유지 결정이라 그대로) + 기준 문장 | 수정 전 스냅숏(최종 수정만 되돌린 사본)에서 당시 69개 가운데 59개 실패(모두 결함 묶음, 대조 표본 실패 0) → 수정 뒤 72/72(문서 재실행 포함) | ✓ | 자동 테스트 | 5차/fixF, 문서 |
| WAVE6-PARSER (6차 파서 단위 — 결정 D1·D2·D3·D4·D5·D6) | Linux 6.18.44 · Node v22.23.5 · vitest 2.1.8, 엔진 직접 + 엔진 체인 | `packages/game-cage/test/wave6.parser.test.ts` 131개 — D1 잡음 낱말 지운 보기(금지 표·정당 문장 표·로마자 금지어 그대로·알려진 대가) · D4 극복 대상 보강 · D6 극복 목적어(모서리 ≠ 서리, '…의' 합성 목적어) · D5 무찌르다·격파하다·쳐부수다(이기다와 같은 방식, 알려진 대가: 물체 목적어) · D6 사소한 오검출(이 겨우·이 겨루·어디 든든한·마스터 키우기) · 유지(기준 문장·D2 (c) 보수적 금지·D3 장소 안 + 자동사) | 131/131. 같은 파일을 999cbce 파서 사본에 돌리면 75개 실패·56개 통과(결함·결정 재현). 기존 테스트 기대 변경 2곳(결정과 직접 충돌 — `wave5.final` 떨어진 잡음 한계 → 금지, `wave5.followup` '결정 대기' → D4 허용 + 목록 밖 '시간을' 금지, 둘 다 주석에 이유) | ✓ | 자동 테스트 | 6차/parser6, 문서 |
| WAVE6-FINAL (6차 최종 회귀 — review6 지적) | 같음 + 엔진 Bot 체인 + `FocusSight` 순수 클래스·소스 검사 | `test/regression/wave6.final.test.ts` 62개 — R6-D1-MIXED-NOISE-BYPASS · R6-D1-PREFIX-ATTACHED-NOISE · R6-D5-MISSPELLED-SYNONYM-BYPASS · R6-WIN-OPPONENT-HIDDEN(알려진 한계 '마왕추위를' 고정 포함) · R6-D6-SEORI-COMPOUND-FP · R6-D7-STALE-FOCUS-SCROLL-JUMP(§12.7) | 고치기 전 사본(parser6·client6 상태)에서 48개 실패·14개 통과 → 수정 뒤 62/62(문서 재실행 포함) | ✓ | 자동 테스트 | 6차/fix6, 문서 |
| CLIENT6-UNIT (6차 클라이언트 단위 — 결정 D7) | 같음(node 환경 — 순수 함수·소스 검사) | `apps/client/test/focus-keep.test.ts` 13 → 26개 — 화면 밖 판정 `isOutOfView`(위·아래·좌·우 1px 넘게 잘림, scroll-padding 가림, 화면보다 큰 요소, 크기 0) · 스크롤 옵션 `revealOptions`·가림 값 `scrollPaddingPx` · 소스 검사(초점을 지킨 경우에만 스크롤, `fallback: fallbackFocusIdOf(a)`·`document.getElementById(k.fallback)` 유지 — `wave4.followup` 소스 정규식) | 26/26(문서 재실행). 동작 근거는 작업자 Playwright 측정(§9 UX-rotate-reveal) — E2E 에는 화면 안 점검이 아직 없다 | ✓ | 자동 테스트 | 6차/client6, 문서 |
| CLIENT5-UNIT (5차 클라이언트 단위 — 결정 7) | 같음(node 환경 — 순수 값·소스 검사) | `apps/client/test/past-layout.test.ts` 11 → 17개(낮고 넓은 배치 두 열 격자·`data-layout`·관문 단계 4차 모양·규칙 이동) | `npx vitest run apps/client` 11파일 200/200(클라이언트 작업자), 문서 재실행 17/17. 배치 동작 근거는 E2E S4 `[LAND-FIT]` 와 작업자 Playwright 측정(§9 LAND-1) | ✓ | 자동 테스트 | 5차/client5, 문서 |
| WAVE4-RULES (4차 규칙·뷰 단위) | 같음, 엔진 직접 | `packages/game-cage/test/wave4.rules.test.ts` 15개 — R3-Q1 표시 이름 6개 · 시제(사건·일기·지층·도록 과거형, ACF/BDE) · 결정 유지 5개(잔량 공유·의문문 자동 채택·인물 표시 전용·claimAll 연습 전용) | 15/15. `engine.rules.test.ts:512` 기대값을 '울렸다'로 국소 수정 | ✓ | 자동 테스트 | 4차/rules4 |
| CLIENT4-UNIT (4차 클라이언트 단위) | 같음(node 환경 — 순수 함수·소스 검사) | `apps/client/test/focus-keep.test.ts` 13(6차 D7 로 26 — CLIENT6-UNIT) · `future-status.test.ts` 19(sparse 8 포함) · `past-layout.test.ts` 11(wideShort·소개 시작 상태) · `tutorial.test.ts` 12(안내 배치) · `markup.test.ts` 11(FAV-1·로비 소개·E2E testid) · `session-errors.test.ts` 14(알림 합니다체·disconnected 문구) | 모두 통과(클라이언트 작업자가 고치기 전 실패하는 테스트 25개를 먼저 씀). 단 회전·배치는 소스 검사·순수 함수라 동작 근거는 E2E S4 와 Playwright 스크립트 | ✓ | 자동 테스트 | 4차/client4·followup4, 문서 |
| SCRIPT-SENTENCES-PARSE-UNCHANGED (4차) | Linux 6.18.44 · Node v22.23.5 · tsx 4.19.2, 현재 parser.ts vs `git archive 28bd9ab` parser.ts / 후속 전 소스 사본 | 하네스: scripts/lib·test/helpers·test/acceptance·test/regression/wave3.ws·e2e/lib/flows.mjs 의 한글 문자열 319개 × 3장. 후속: scripts/lib·test/acceptance·test/helpers·e2e 문자열 483개 × 3장 + 파서 작업자 분류 표본 A~K 311건 | 후보(기능·뜻)·금지 범주·unknown 이 달라진 것 0건(957건 · 1,449건 · 311건). C1 두 기준 문장은 각각 해당 후보 1개 | ✓ | 자동 테스트(작업자 비교 스크립트, 저장소 밖) | 4차/harness4·followup4 |
| SCRIPT-SENTENCES-PARSE-UNCHANGED (5차) | Linux 6.18.44 · Node v22.23.5 · tsx 4.19.2, 작업 트리 parser.ts vs `git archive c227de2`(또는 최종 수정 직전 사본) | 파서 작업자: e2e·test/acceptance·test/replay·scripts 한글 문자열 534개 × 3장 + 분류 표본 311건. 하네스: scripts·test/helpers·test/acceptance·test/replay·wave3.ws·e2e(lib·scenarios·run.mjs) 34개 파일 문자열 724개 × 3장. 최종 수정 작업자: c227de2 전체 트리 한글 문자열 3,990개 × 3장(최종 수정 전 → 후) | 범주·후보가 달라진 것 0건(1,602건 · 311건 · 2,172건 — 하네스는 JSON 전체도 같음 · 11,970건). C1 기준 문장 두 개는 각각 후보 1개·금지 0. 리플레이 8경로·인수 테스트·E2E 대본 문장의 파서 결과는 5차에 바뀌지 않았다 | ✓ | 자동 테스트(작업자 비교 스크립트, 저장소 밖) | 5차/parser5·harness5·fixF |
| SCRIPT-SENTENCES-PARSE-UNCHANGED (6차) | Linux 6.18.44 · Node v22.23.5 · tsx 4.19.2, 작업 트리 parser.ts vs `git archive 999cbce`(또는 최종 수정 직전 사본 `fix6/w6`) | 하네스: scripts·test/helpers·test/acceptance·test/replay·wave3.ws·e2e(lib·scenarios·run.mjs) 34개 파일 문자열 724개 × 3장. 파서 작업자: 999cbce 테스트 1729개 실행 중 파싱된 문장 전수(계측 사본, 실제 장 — 5,110문자열·5,136판정). 최종 수정 작업자: 같은 표본 A·B·P·R(6차 작업 트리 사본 → 최종) | 하네스: 2,172건 범주·후보·JSON 달라짐 0, C1 기준 문장 두 개 각각 후보 1개·금지 0·999cbce 와 JSON 같음. 파서 작업자: e2e 쪽 문자열의 판정 변화 0, 달라진 것은 docs 의 한계 설명·결정과 충돌한 두 회귀 테스트·탐침 문자열뿐(아래 PARSER-REPO-DIFF (6차)). 최종 수정: A·B·P·R 판정 0건 변화. 리플레이 8경로·인수 테스트·E2E 대본 문장의 파서 결과는 6차에 바뀌지 않았다 | ✓ | 자동 테스트(작업자 비교 스크립트, 저장소 밖) | 6차/harness6·parser6·fix6 |
| PARSER-REPO-DIFF (4차) | 같음 | 저장소 한글 문자열 전수 × 3장, 28bd9ab(또는 후속 전) 파서와 비교 | 파서 작업자: 2,420개 × 3장 중 달라진 것 143건(문자열 59개) — 모두 의도한 범주(문서·테스트 조각·사전 표면형). 적대 검토: 2,711개 — 후보 상실 22개(축약 부정·우회 차단)·획득 24개(C6 비유 허용·최소 근거). 후속: 2,922개 — 입구·출입문·나무한테·귀가 먹먹·복귀가·사람 + 수량 + 목숨·'미래가 할 일은 없다'(부정문)만 바뀜 | ✓ | 수동 스크립트 | 4차/parser-lexicon·review4·followup4 |
| PARSER-REPO-DIFF (5차) | 같음 | 저장소 한글 문자열 전수 × 3장, c227de2 파서(또는 수정 직전 사본)와 비교 | 파서 작업자((G')·이기다 보강): c227de2 트리 문자열 3,231개 중 15개(45칸) 달라짐, 후보 → 금지 0 — 금지 아님 → 금지 7개('텔레 포트'·'순간이 동'·'텔레·포트'·'마스·터키'·'마스 터키'·'언제까 지나'·'언제까·지나', 모두 문서 속 의도적 분할 예시), 금지 → 금지 아님 1개('세월을 이겨 냈다', 결정 3), 표시 text 만 7개. 4차 검토 표본 266건 중 1건('광부들은 새장으로 순간이 동했다' → 금지, 의도). 후속 수정 작업자: 분류 표본 311건 0, 4차 검토 표본 1건('영1 원히' — 범주 그대로, 표시 text 만). 최종 수정 작업자: 분류 311·검토 266 달라짐 0, 현재 저장소 문자열 4,576개 × 3장 중 57칸(모두 parser.ts·lexicon.ts 주석 예문, 후보 → 없음 0), 새 오검출 사냥 6,001문장 새 금지 0 | ✓ | 수동 스크립트 | 5차/parser5·fix5·fixF |
| PARSER-REPO-DIFF (6차) | 같음 | 999cbce 파서 대비(파서 작업자, 시그니처 = 금지 범주·표시 조각 / 부정문·SPARSE·UNK / 후보 기능·뜻·notes): A 저장소 한글 문자열 전수(999cbce e2e·test·scripts·docs·packages·apps·README, 195파일) × 3장, B 999cbce 테스트 실행 중 파싱된 문장 전수, B45 그 가운데 wave4·wave5, P PLAYTEST C6 표본 × 3장, R 5차 리뷰 탐침. 최종 수정 작업자: 6차 작업 트리 사본 대비 같은 표본 + R6(6차 탐침) + W(지금 트리에만 있는 문자열) | 파서 작업자: A 4,901문자열·14,703판정 중 81판정(27문자열), B 5,110·5,136 중 6(6), B45 2,082·2,084 중 6(6), P 132·396 중 18(6), R 735·1,738 중 57(22) 달라짐 — 합집합 41문자열 모두 의도한 변화(D1 금지·D4 허용·D5 금지·D6 해제), 오검출 판정 0. D1 정당 문장 78개(결정 문구 예 + 떨어진 숫자·로마자 자연 문장)에서 새 금지 0. 최종 수정 작업자: A·B·P·R 0건 변화, R6 1,108판정 중 78(26문자열)·W 810 중 27(9문자열, 사전 주석 예문) — 모두 의도한 변화. 새 오검출 사냥: 붙인 숫자 + 단위 자연 문장 51개 허용 그대로, 인위적 3건('이 2기는'·'관 1문'·'무 1한 개') 새 금지, 나란히 쓰기 26 + 동반자·상대 9문장 중 보수적 금지 2('갱도와'·'새장의 불씨와') | ✓ | 수동 스크립트 | 6차/parser6·fix6 |
| PARSER-FUZZ-PERF (4차) | 같음 | 파서 퍼징 4만 회 + 병리 입력 14종 | 예외 0, 최대 15.4ms. 3천 자 병리 입력 최대 120ms(28bd9ab 보다 2~14배 느림 — `OVERCOME_BEFORE`·`textBefore` O(n²)) — rawText 200자 제한으로 실사용 15ms 미만이라 결함으로 보지 않음. 후속 뒤 0.25ms/문장(전과 같음) | ✓ | 수동 스크립트 | 4차/review4·followup4 |
| PARSER-FUZZ-PERF (5차) | 같음 | 독립 검토: 무작위 퍼징 30,000건(tsx) + 20,000건(vitest), 병리 입력 26종 × 3장(200자 이내). 후속 수정 작업자: 검토 탐침 성능 묶음 | 예외 0, 최대 5.3ms(tsx)·10.47ms(vitest 실행 중). 후속 수정 뒤 탐침 최악 5.97ms < 50ms. 최종 수정 뒤 성능은 따로 재지 않았다 | ✓ | 수동 스크립트 | 5차/review5p·fix5 |
| PARSER-FUZZ-PERF (6차) | 같음 | 적대 검토: 일반 문장·최악 표본('가 1 ' 반복 200자) 파싱 시간, 999cbce 사본 대비. 문서 재실행: review5 탐침 성능 묶음(병리 입력 26종 × 3장 + 퍼징 20,000건) | 일반 문장 0.34 → 0.35ms, 최악 표본 0.57 → 0.93ms(잡음 보기 두 개가 늘어난 몫). 문서 재실행 예외 0·최악 7.38ms(vitest 실행 중) < 50ms | ✓ | 수동 스크립트 | 6차/review6, 문서 |
| E2E-old-build-compare-4 | 전체 Chrome 158(`E2E_CHROMIUM_PATH`), 같은 E2E 하네스·작업 트리 서버, 클라이언트만 28bd9ab 빌드(`--dist`). 이어 28bd9ab 서버+클라이언트로 S7 | S1~S7 | 28bd9ab 클라이언트: S1 29/30(FAV-1 404), S4 96/103(아이콘 링크 0개 ×4, 회전 초점 body, LAND-1 2.29·1.22), S6 28/31(축약 부정 후보 1줄, sparse ×2 — S6 은 헤드리스 셸 재실행), S2·S3·S5·S7 통과. 28bd9ab 서버+클라이언트 S7: `[TENSE]` 2개만 실패('울린다'/'던진다') — 새 회귀 점검이 예전 결함을 잡는다 | ✓ | 자동 테스트 | 4차/e2e4 |
| E2E-old-build-compare-5 | Chromium 158 헤드리스 셸, 같은 E2E 하네스·작업 트리 서버, 클라이언트만 예전 빌드(`--dist`), S4 만 | 새 S4(점검 109개) | 28bd9ab 빌드: 96/109 — `[JUMP-ROTATE]` 4개 모두 body, `[LAND-FIT]` 2개(824~868px), FAV-1 ×4, ROTATE-MOVE 1, LAND-1 ×2 실패. c227de2 빌드: 107/109 — `[LAND-FIT]` 2개만 실패(399~443px), `[JUMP-ROTATE]` 통과(4차 후속 수정이 이미 고쳤음). 새 점검이 예전 결함을 잡는다 | ✓ | 자동 테스트 | 5차/e2e5 |
| WAVE3-WS | Linux 6.18.44 · Node v22.23.5 · vitest 2.1.8 · ws 8.18.0 · port 0 :memory: · WS 두 좌석 | `test/regression/wave3.ws.test.ts` 2개: ① RR-14(본편 `claimAll` → `bad_request`·메시지에 '연습' / 연습 `claimAll` → 두 좌석 서로 다른 키) ② 1장 한 방: 인물은 과거 지도에만 · '…틈에 넣었다' 는 후보 없음·자동 채택 없음·원문이 제목·심사 '추정' 사유로 기각·기각 심사서에 선택 줄 없음 · Q-1 금지 문장 기각 뒤 displayName 은 미확정 이름 · 타일 확정 + 형태·흔적만 인용 → 승인·정설 아님·missing `[{context, MISSING_CONTEXT_OPTIONAL}]`·제출 가능·displayName = 그 논문 제목 · 관문 뒤 확정 전시 text = renderMeaning, title = 원문 · 미래 원문 전체에 인물 문자열 0(과거 원문에는 있음) | 3차 5회 + 전체 2회, 4차 5회 반복·문서 재실행 모두 2/2 | ✓ | 자동 테스트 | 3차/harness-regression, 4차/harness4 |
| REVIEW-new-tests-catch-defects (3차) | 코드 읽기만(`git show 891a5cb` 소스와 현재 테스트 대조, 실행하지 않음) | wave3.rules SA-R73 · room-core claim-nonce RR-13 · wave3.parser 최소 근거 · client session-errors 'closed' 토스트 · test/regression/wave3.ws | 다섯 테스트 모두 예전 코드에서는 핵심 단언이 실패하는 구조. 단 `past-layout.test` 회전 3개와 `labels-ko.test` 는 소스 정규식 검사라 동작 검증이 아니다. **4차 회귀 테스트는 기준 트리에서 실제로 돌려 실패를 확인했다**(WAVE4-REVIEW·WAVE4-PARSER·WAVE4-FOLLOWUP·report.test) | ◐ | 미검증(코드 읽기) | 3차/harness-regression |
| E2E-old-build-compare (3차) | Chromium 158 헤드리스, 같은 E2E 하네스·같은 서버(작업 트리), 클라이언트만 `891a5cb` 빌드 | S1~S6 | 2/6 통과(exit 1): 좁은 배치 첫 행동 1.56화면, `tick` 남음, claimNonce 안 보냄, 낱말 중간 줄바꿈 24+2곳, 회전 때 대화 사라짐, 부정문 상태 줄 없음 | ✓ | 자동 테스트 | 3차/e2e |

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
테스트 위치: `packages/game-cage/test/review.{info,rules,parser,robust}.test.ts`(2차), `wave3.rules.test.ts`·`wave3.parser.test.ts`(3차), `wave4.rules.test.ts`·`wave4.parser.test.ts`(4차), `wave5.parser.test.ts`(5차), `engine.*`·`judge`·`parser`·`views.test.ts`(1차), 실제 서버·엔진 체인 회귀 `test/regression/wave4.review.test.ts`·`wave4.followup.test.ts`(4차)·`wave5.followup.test.ts`·`wave5.final.test.ts`(5차). 재현: `npx vitest run packages/game-cage test/regression`.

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
| RULE-final-signal (SA-R73) | C/D 경로 3장(탐색·시험 단계), 비정상 4가지(청동판 없음·2장 기록 이상 등) | 라벨 `◎ 청동판을 울려 …` / `◇ 청동판으로 빛을 던져 …`(payload `{choice}` 그대로), 사용 시설 `청동판(공명)`·`청동판(반사)` + `신호 기둥`, 사건 '(종루에서 고착된 ◎ 공명)', 도록 마지막 면·맺음말이 실제 기능을 따름. 비정상이면 관문은 열리고 기본 문구·finalFunction 없음 **4차**: 사건 문장 앞부분이 과거형('청동판을 신호대에 매달아 울렸다' / '청동판으로 노을빛을 던졌다'), E2E S7 에서 360·390·1280 화면의 라벨 줄바꿈·넘침 0 | ✓ | 자동 테스트 — `wave3.rules.test.ts` SA-R73 4개, `wave4.rules.test.ts` 시제, 리플레이 단언, E2E S7 | 3차/rules-content, 3차/harness-regression |
| RULE-intro-name (SA-R10) | 1장 과거 소개문 | '빗장 있는 속 빈 새장' 실명 + '무엇에 쓰던 물건인지는 아무도 모른다 — 쓰임은 미래의 설명이 정한다'. 미래 unknownName 흐름 그대로 | ✓ | 자동 테스트 — `wave3.rules.test.ts` SA-R10 | 3차/rules-content |
| RULE-display-name (Q-1 · R3-Q1) | 금지 문장 초안·기각, 미심사, 승인, 나중 기각, 제출, 가설 수정, 재제출·고착. 4차: 금지 원문 '이 새장은 만능 열쇠였다' + 타일 확정 → 승인 → 제출 → 관문 고착 → 2장, 직접 쓴 금지 제목, 이월 유물, 해석 불가(금지 아님) 원문 제목 | 승인(reviewed)·제출(approved) 이고 verdict approved 인 논문 제목만 표시 이름, 기각·미심사·수정 중은 제외, 고착 뒤 지층 제목. **4차**: 제목에 금지 표현이 있으면(`titleAsName` — 파서 forbidden) 고착 전·후 모두 기본 이름(`futureArtifactName` — 고착 전 '이름 모를 쇠살 물건', 고착 뒤 '빗장 있는 속 빈 새장'), 원문은 논문 title·지층 paper.title·확정 전시 title·도록 entries[].title 에 보존, 확정 전시 text = renderMeaning(타일). 해석 불가 원문의 자동 제목은 승인되면 표시 이름(팀장 결정) | ✓ | 자동 테스트 — `wave3.rules.test.ts` Q-1, `wave3.ws.test.ts`, `wave4.rules.test.ts` R3-Q1 6개, `test/regression/wave4.review.test.ts`(실제 서버 고착 전·제출 뒤·고착 뒤), 검토 탐침 `q1fixed.probe.ts`(고착 뒤 2장 museum) | 3차/rules-content, 4차/rules4·harness4·review4 |
| RULE-tense (4차) | 엔진 직접 + 리플레이 러너. 3장 마지막 신호(공명·반사), 시험 중 흔적(traceMade), 그늘 칸 어둠 방출(ACF 나선 계단), 연못 붓기 피드, 8경로 도록 | 사건·지층·도록 문장이 과거형: '청동판을 신호대에 매달아 울렸다'·'청동판으로 노을빛을 던졌다'(3차 '울린다'·'던진다'), 흔적 사건 `TRACE_EVENT_TEXT` 6개('등잔 심지를 새장 안쪽에 문질렀다' 등 — 3차 '…문지르기 — 흔적이 남았다'), '…그 자리는 한낮에도 어두웠다'(3차 '어둡다'), '부표가 조금 흔들렸다'. 버튼 라벨(`choice`·`traceActions[].label`)은 그대로. 맺음말 표제·정설 일화의 현재형 화자 틀('학계에서는 이것을 새장으로 본다', '학계는 … 관습으로 본다')은 시제 혼용으로 보지 않음 | ✓ | 자동 테스트 — `wave4.rules.test.ts` 시제, `engine.rules.test.ts:512`, `test/replay/tense.test.ts` 16개, 리플레이 결말 단언 3개, `c5.test.ts:106-118`, E2E S7 `[TENSE]` | 4차/rules4·harness4·e2e4 |

### 8.3 파서·심사

| 검수 ID | 입력 | 관측 | 판정 | 근거 | 출처 |
|---|---|---|---|---|---|
| PARSE-reference-variants | 기준 문장 A 변형 19종·B 변형 12종(문장부호·NFD·전각·띄어쓰기 제거·'잡아 두었다/뒀다/두었었다/두었습니다/두었던 것이다'·주격·U+200B·U+00AD·어순 등) | 모두 해당 기능 후보 1개 | ✓ | 자동 테스트 — `review.parser.test.ts` | 2차/review-game |
| PARSE-two-interpretations | '광부들은 이 새장에 어둠과 불씨를 담아 다녔다' → 초안 → 심사 → 후보 선택 | 후보 2개 → 자동 채택 안 됨, 사유 '해석 후보가 둘 이상' → 고르면 불의 혼 승인 | ✓ | 자동 테스트 | 2차/review-game |
| PARSE-unknown-title | '광부들은 이 쇠살 물건을 신성하게 여겼다' → 심사 → 타일로 확정 | unknown, 제목 = 원문, 기각 후 타일로 승인, 제목 유지 | ✓ | 자동 테스트 | 2차/review-game |
| PARSE-question | '…잡아두었을까?', '…데리고 다녔을까?' | 단정형과 같은 후보 1개 → 자동 채택. **팀장 결정으로 유지**(DESIGN §15 의문문) | ✓ | 자동 테스트 | 2차/review-game(2차 판정 ◐ 설계 판단 대기 → 결정 완료) |
| PARSE-negation | 2차: 부정문 11종·대조 5종, 엔진 초안→심사→타일 복구. 3차: 부정 아님 15건·부정 16건. **4차**: 축약 부정 `-진/-질`(담진·잡아두진·가두진·잡아두질 못했다·울리진·반사하진·나르진·거르진 않았다 등 18건)·긍정 대조 10건·작용 유무 쌍 3개, '담지 못 했다', 작용 없는 문장의 끝 서술어('모으진 않았다'). **4차 후속**: 명사구 부정 '담은 적은 없었다'·'담는 일이/일은 없었다'·'담는 법이 없었다'·'담은 바가 없다'·'담는 일 없이' 등 10건 + 긍정 대조 6건, 장소 '안'('어둠이 새장 안 가득했다') + 짧은 부정 5건. **5차 후속**: 보조 용언 '보다'·부사 삽입·필요/기억…·'-ㄹ 줄 몰랐다' 20건 + 긍정 대조 8건, 목적어 조사를 뺀 짧은 부정 '새장 안 썼다/열었다'·'종판 안 쳤다'·'그릇 안 썼다/비웠다' + 장소 대조 5건. **5차 최종**: '어둠이 새장 안 있었다' | 부정문은 후보 없음·unknown·NEGATION_NOTE, 자동 채택 없음, 제목 = 원문, 심사 '부정문…' → 타일로 승인, 승인 문장 = 타일 문장(엔진 체인·실제 서버). '담을 수밖에 없었다'·'담은 적이 있었다'·'담는 일이 많았다'·'셀 수없이 모았다'는 긍정 그대로. '어둠이 새장 안 가득했다'·'…있었다' → 어둠 담기(어순만 바꾼 문장과 같음). 5차: '담아 본 적이 없었다'·'담은 적이 한 번도 없었다'·'담을 줄 몰랐다'·'새장 안 썼다' 부정문(엔진 체인 기각 '부정문'), '담아 본 적이 있었다'·'담을 줄 알았다' 긍정. 3차 오검출·누락, R3-PARSER-NEG-CONTRACTION, R4-PARSER-NEG-NOMINAL·NEG-AN-PLACE, R5-NEG-NOMINAL-GAPS·R5-AN-PLACE-NEG-FLIP·R5F-LOCATIVE-PRED-MISSING-ISSDA('있다') 해결 | ✓ | 자동 테스트 — `review.parser.test.ts`, `wave3.parser.test.ts` '부정문 오검출·누락', `wave4.parser.test.ts` '부정 축약', `test/regression/wave4.review.test.ts`(NEG 8 + WS 승인 경로), `wave4.followup` R4-PARSER-NEG-NOMINAL·NEG-AN-PLACE, `wave5.followup` R5-NEG-NOMINAL-GAPS·R5-AN-PLACE-NEG-FLIP, `wave5.final` R5F-LOCATIVE-PRED-MISSING-ISSDA. 남은 한계(이중 부정·모르는 장소 명사·자동사 뒤 '안' 등)는 §14 | 2차/review-game, 3차/parser-judge, 4차/parser-lexicon·harness4·followup4, 5차/fix5·fixF |
| PARSE-forbidden-crossword (R3-CROSSWORD · R4-PROJECT-CROSSWORD · R4-FP-PREEXISTING) | 4차: 낱말 경계를 넘는 매치 허용 12건(입구 출입문·입구 출렁·나무 한 그루·그릇만 능숙하게·운영 원칙·새장엔 딩동·당나귀 환한·사마귀 가득·비탈 출렁·방출 구멍·스승 리씨·귀 가까이)·계속 금지 14건(만 능 열 쇠·영 원 히·구 출했다·무한히 …). 4차 후속: 문장부호로 붙은 입구·출입문/입구/출입문/입구,출입문/입구(출입문)/나무(한 그루), 2·3장 '귀가 울릴 만큼'·'귀가 먹먹하도록'·'귀 가득'·'나무한테'·'열 쇠살', 지시어 '이 길로'·'이 긴 갱도'·'이 겨울에' | 허용 문장은 forbidden [] + 해당 기능 후보 1개. 낱자 띄어 쓰기·한 어절 안 매치·'텔레.포트'·'무제.한'·'텔레-포트'·'만.능'·'영·원·히'·'순간·이동'·귀가했다·귀갓길·무한히·만능 열쇠·열쇠로·'이 겼다'·'이 겨 냈다'·'이길'·'이긴'은 계속 금지 | ✓ | 자동 테스트 — `wave4.parser.test.ts` '금지어가 낱말 경계를 넘는 경우', `wave4.review` CROSSWORD 4, `wave4.followup` R4-PARSER-PROJECT-CROSSWORD·FP-PREEXISTING·자체 점검. 5차 (G')로 145/145·24/24 금지 — `packages/game-cage/test/wave5.parser.test.ts`(허용 표본 '입구 출입문'·'나무 한 그루'·'그릇만 능숙하게'·'운영 원칙'·'사마귀 가득' 유지, (c) 자연 문장 오검출 거르기 포함), 세 조각·로마자 꼬리 분할은 `wave5.final` | 4차/parser-lexicon·harness4·followup4, 5차/parser5·fixF |
| PARSE-forbidden-decisions (R3-NEW-FP · R4-VICTORY-BLACKLIST · R4-LIFE-QUANTIFIER) | 팀장 결정 표본 — 우리 5건, 목숨 허용 5건·금지 16건(4차 후속에 사람 + 수량 9건), 이기다 허용(추위·어둠·적막·두려움·공포·갱도의 추위(마침내)·배고픔·외로움(끝내))·금지(게임·승부·시합·모두·마왕·괴물·용·적수·경주·대회·결투·씨름·상대 팀·도둑들·짐승 + 목적어 없는 이겼다), '언제나'/'언제까지나' | '새 우리를 열면…' → 어둠 담기, '광부들은 저희를 구했다' → person. '불의 목숨'·'불씨(하나)의 목숨'·'나무의 목숨'·'목숨을 걸고' 허용, '광부의/우리의/내 목숨'·'아이 하나의 목숨'·'광부 3명의 목숨'·'모든 이의 목숨' 금지. 극복 대상 + 이겨 냈다 허용, 목록 밖·목적어 없음 금지(엔진 체인: 기각 '승리·탈출은 기능이 될 수 없다'). '언제나' 허용. **5차**: 결정 3 보강 9개(세월·운명·풍파·세파·한파·비바람·서리·흉년·기근 — '세월을·운명을 이겨 냈다' 허용, '시간을 이겨 냈다' 금지), 접미 -감·-심·-증('공포심을 이겨 냈다' 허용). 목숨 수량 꼴 확장('광부 열두 명·3인·전원·일행의 목숨', '많은 이의 목숨', '목숨들을 구했다' 금지 / '모두 하나의 목숨처럼 지켰다' 허용), '마왕을 이 길 수 있었다'·'이 긴 뒤' 금지. **6차 결정 D4·D5·D6**: 유독가스·가스·탄진·분진·먼지·혹한·혹서·감기·긴밤 + 이겨 냈다 허용('시간을' 금지 그대로), 무찌르다·격파하다·쳐부수다는 이기다와 같은 방식('마왕을 무찔렀다·격파했다·쳐부쉈다'·'새장으로 무찔렀다' 금지, '추위를 무찔렀다'·'두려움을 쳐부쉈다' 허용, '적을 물리쳤다'·'적을 꺾었다'는 결정으로 금지 아님), '모서리를 이겼다'·'적군의공포를 이겼다' 금지, '이 겨우 남은 불씨'·'이 겨우내'·'이 겨루기'·'어디 든든한 곳'·'마스터 키우기' 허용. 6차 최종: 쳐부셨다·처부쉈다 금지, '마왕과 추위를' 금지, '라스베가스를·마왕먼지를 이겼다' 금지, 찬서리·새벽서리 허용(§12.7) | ✓ | 자동 테스트 — `wave4.parser.test.ts` '팀장 결정', `wave4.review` NEW-FP, `wave4.followup` R4-PARSER-VICTORY-BLACKLIST·LIFE-QUANTIFIER, `wave3.parser.test.ts` BYPASS 표(결정에 맞춰 문장 교체), `wave5.parser` '이기다 극복 대상 보강', `wave5.followup` R5-LIFE-QUANT-GAPS·LIFE-QUANT-FP·JOINED-SPLIT-BYPASS·OVERCOME-WHITELIST-FP(6차에 D4 기대로 바꿈), `wave6.parser` D4·D5·D6, `wave6.final` R6-D5-MISSPELLED-SYNONYM-BYPASS·R6-WIN-OPPONENT-HIDDEN·R6-D6-SEORI-COMPOUND-FP | 4차/parser-lexicon·harness4·followup4, 5차/parser5·fix5, 6차/parser6·fix6 |
| PARSE-forbidden-bypass | 2차: 우회 21종 + 금지 사전 모든 표면형 전수 + 정당 문장 4종. 3차: 새 표면형·표기 우회 36종 + 정당 문장 12건 + 퍼징 400건. **4차**: 우회 56건(무엇이건·뭐라도·언제라도·어떤 자물쇠든·영1원히·만.능·무_한히·eternity·endless·永久·wаrp·еternal 등) + 정당 문장 22건(1번 새장·새장·그릇·새장A·window·winter·for everyone·언제나 등). **4차 후속**: 영ㅡ원히·영ㅣ원히·만ㅡ능·언ㅡ제까지나·영123원히·영abc원히·영(永)원히·영1 원히 등 12건 + 정당 문장 5건(새장(2개)·(3번)·새장ㅡ그릇 등) | 모두 해당 범주로 감지·후보 없음, 정당 문장 오검출 없음. 엔진 체인: '새장은 어둠을 영1원히 담았다'·'…영ㅡ원히 잡아두었다' → 자동 채택 없음, 제목 = 원문, 기각 '‘…’은 유한한 기능이 아니다', 타일 승인 뒤 승인 문장 = 타일 문장. '언제나'는 허용, '언제까지나'는 금지(팀장 결정). 3차 notFixed 였던 혼동 문자 우회(wаrp) 해결. R3-PARSER-FORBIDDEN-BYPASS·R4-PARSER-BYPASS-JAMO-VOWEL 해결. **5차**: 겹모음 낱자 우회('무ㅣ한히'·'구ㅣ출'·'우ㅣ승'·'텔레포ㅏ트'), 띄어 쓴 '열쇠 살짝'·'무한 테두리'·'이겨 울었다', 귀가 명사 꼴('무사 귀가에 성공했다'·'귀가 후 쉬었다'), 세 조각 분할('언제까 지 나'·'tele p ort'·'언제까·지·나'), 로마자 꼬리 + 조사('tele port를'·'fore ver로'), 대문자('TELE PORT'), 목숨 꼬리 분할('목숨 들을 구했다') 금지. 정당 문장 '입구1 출입문'·'열 쇠살'·'나무한테'·'이 겨울에'·'이 경우'·'귀가 전보다'·'맑은 물이 구멍으로 빠져나갔다' 허용. **6차 결정 D1**: 따로 떨어진 잡음 낱말 '영 1 원히'·'텔레 x 포트로'·'만 2 능'·'순간 1 이동'·'영 永 원히' 금지(엔진: '영 1 원히' 999cbce auto·승인 → 기각 ritual), 정당 문장 '입구 2 출입문'·'새장 2 개'·'어둠을 3 번 담았다'·'1 번 새장'·'A 구역'·'약 3 시간' 허용, win·exit 그대로. 6차 최종: 붙은 잡음과 섞은 '영1 2 원히'·'영 1원히'·'텔레 x포트로'·'만 2능' 금지, '모든 3곳에'·'끝 3장에서'·'만 2천 개'·'영하 20도의' 허용 | ✓ | 자동 테스트 — `review.parser.test.ts`·`review.rules.test.ts`(금지 표현 전수 — 4차 후속에 앞 문맥 표면형 예시 추가)·`wave3.parser.test.ts`·`wave4.parser.test.ts` '남은 금지어 우회'·`wave4.review`·`wave4.followup` R4-PARSER-BYPASS-JAMO-VOWEL·`wave5.followup`·`wave5.final`(6차에 D1 기대로 바꿈)·`wave6.parser` D1·`wave6.final` R6-D1-MIXED-NOISE-BYPASS·R6-D1-PREFIX-ATTACHED-NOISE. 남은 범위 밖(4글자 이상·한글 음절 잡음)과 D1 의 대가는 §14 | 2차/review-game, 3차/parser-judge, 4차/parser-lexicon·harness4·followup4, 5차/fix5·fixF, 6차/parser6·review6·fix6 |
| PARSE-min-evidence (2차 parser-inferred-only-candidate · R3-SPARSE) | BELFRY 재현 '광부들은 정오의 해를 한 조각 잘라 틈에 넣었다', 1칸 문장 7개, 기능 없는 2추정 문장 4개, 짧은 정당 문장 34개, 엔진 재현(1장·2장 auto). **4차**: 2차 결과로 돌아와야 할 7건('빛을 튕겨 냈다'·'소리를 냈다'·'햇빛을 되돌렸다'·'울림판'·'종처럼 울렸다' 등), 후보 값 단언, 계속 SPARSE 7건, (나) 3건, 조건 속 대상 2건 | 수정 전 작용 하나로 3칸을 추정한 후보가 자동 채택 → 3차 수정 후 unknown·SPARSE 메모·자동 채택 없음·원문 제목 보존·심사 사유 '문장에서 읽은 칸이 모자라…'. **4차**: 칸 수를 `evidencedSlots`(작용 표현 속 원시 대상 hit 포함)로 세어 위 5문장이 다시 기능 1개(reflect·resonate·reflect·resonate·resonate), '울렸다'·'종일 울렸다'·'…틈에 넣었다'·'새장을 부수었다'는 계속 SPARSE, '새장으로 빛을 튕겼다'는 (나)로 계속 unknown. 저장소 문자열 전후 비교에서 실제 입력 문장 결과 불변. **5차 팀장 결정 5·6**: '빛을 튕겨'(냈다 없음) → 반사 후보 1개, '아이가 소리를 냈다' → 공명 후보 1개 유지(문서 재실행에서도 같음) | ✓ | 자동 테스트 — `wave3.parser.test.ts` '최소 근거', `wave4.parser.test.ts` '최소 근거 칸 수', `wave4.review` SPARSE. 문턱 2칸 자체·사람이 낸 소리 공명(결정 6 — 유지)은 C6 관찰 대상 | 3차/parser-judge, 4차/parser-lexicon·harness4·review4 |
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

테스트 위치: `apps/client/test/*.test.ts`(vitest, node 환경 — 순수 함수·소스 검사·실제 서버 세션), 브라우저 확인은 E2E(§11)와 작업자 Playwright 스크립트(저장소 밖 — 표에 '에뮬레이션(작업자 스크립트)'로 적음).

| 검수 ID | 실행 환경 | 입력 | 관측 | 판정 | 근거 | 출처 |
|---|---|---|---|---|---|---|
| TUT-practice-guide | Vitest 2.1.8(node) + Playwright 1.63 Chromium 158, vite dev + startServer(:memory:) | 실제 엔진으로 경로 A·B, 바깥 흔적, 기각, 낡은 심사서, 후보 2, 낭비→되감기, 뷰 버전 어긋남, 시드 1~8. 브라우저 360×740·810×1080·1080×810 연습 한 판 | 단계 열 trace>stand>investigate>write>review>submit>use>platform>gate>complete(시드 8개 같음), 단계마다 좌석·할 일·왜, 경고는 해당 상황에서만, 안내 버튼으로 좌석 전환·초점 이동, 도록에서 '연습 완료'. 3차 E2E S2 에서 trace → complete·안내 버튼 교대 2회 재확인 | ✓ | 자동 테스트 — `tutorial.test.ts` 10개 + E2E S2 | 2차/ux-tutorial, 3차/e2e |
| TUT-two-player-separation | Vitest + Chromium 158(컨텍스트 2개, 360×740·320×640) | selectors 단위 테스트(본편 세션에 두 뷰를 일부러 넣음 등), 소스 검사(다른 좌석 뷰 접근 위치), 실제 2인 방 | 본편 practiceViews null, activeView 는 활성 좌석만, 다른 좌석 뷰 접근은 selectors/session/tutorial 에만, 2인 화면의 연습 안내 0개 | ✓ | 자동 테스트 — `separation.test.ts` 10개 | 2차/ux-tutorial |
| A11Y-keyboard | Chromium 158 헤드리스, 데스크톱 1280×800, 포인터·터치 없음 | S5: Tab/Shift+Tab/Enter/Space/화살표만으로 로비 radio → 1인 연습 → 흔적 → 지도 칸 2개 → 받침대 → 좌석 교대 → 무대 회전·부위 3개 조사 → 인용 3 → 문장 → 초안 저장 → 심사 | 목표 19곳 도달, 명령 9개 커밋, 초점 링 19/19, 명령 뒤 body 로 초점 유실 0(2차 6), 가림 0(2차 2), 화면 밖 0, Tab 총 89회(2차 127). 2차 E2E 판정 ◐ → 3차 ✓ | ✓ | 자동 테스트 | 3차/e2e, 4차/e2e4(같은 숫자, 27/27 점검) |
| A11Y-keyboard (대화·알림) | Playwright Chromium 158, 1280×800, hasTouch false, ko-KR | 포인터 없이 로비 → 흔적 → 받침대 → 안내 전환 → 모르는 문구 → '타일로 뜻 확정하기' → 가설 수정 대화 → 좌석 교대 → 되감기 대화 → 관문 → 도록 | 17/17. 대화를 열면 초점이 대화 안, Tab 이 대화 안에서 돌고, Esc 로 닫으면 여는 버튼으로 복귀(과거 `<dialog>`, 미래 alertdialog) | ✓ | 에뮬레이션(작업자 스크립트) | 2차/ux-tutorial |
| A11Y-focus-not-obscured | Chromium 158, 1280×800(S5) + S4 iPad 세로·가로 | 초점 정지 19곳 elementFromPoint, scroll-padding-top, 상단 막대 position | 가린 초점 0, sticky 61px < scroll-padding-top 76px | ✓ | 자동 테스트 | 3차/e2e, 4차/e2e4(같은 결과) |
| A11Y-touch-target | Chromium 158, S4 4프로필 × 5화면 + S1 두 사람 화면 2개. (2차 ux: 360×740·740×360·810×1080·1080×810 × 9화면 + 추가 상태) | 보이는 button/a/input/select/textarea/summary/[role=button·tab·checkbox·radio] 사각형(숨은 radio·checkbox 는 감싼 label) | 44×44 미달 0, 예외 0 (2차 ux 측정도 43.5px 미만 0). 4차: S7 360·390·1280 × 두 방 + 도록 2개도 미달 0, 3장 관문 버튼 최소 257×61 | ✓ | 에뮬레이션 | 3차/e2e, 4차/e2e4, 2차/ux-tutorial |
| A11Y-color-independent | Chromium 158 데스크톱 1280×860 컨텍스트 2개(S6) + S1·S2 | 기각 → 부정문 → 승인·정설 미달 → 승인·정설 → 2장 빚 열림·회수 → 미래 퇴장 | 배지 115개 모두 기호+글자, tone-* 153개 모두 글자. '≠ 부정문', '☆ 정설까지 더 필요한 근거(선택)·＋ 선택', '✕ 기각 — 제의용 도구, 재검토 대기', '◌ 미래 연결 끊김' 모두 기호+글자. 2차 E2E ◐(상대 접속 배지 낡음) → 해결. 4차: 해석 상태 '≠ 부정문'(부정 축약 포함)·'△ 읽은 뜻이 모자람'·'? 사전에 없는 표현' 이 기호+글자로 따로 보임 | ✓ | 자동 테스트 | 3차/e2e, 4차/e2e4 |
| A11Y-color-shape | Playwright Chromium 158 스크린숏 검토 | 연습 안내 단계·좌석 배지·주의/참고·바로 가기·연결 배너·두 해석 안내·보존 안내 | 단계 ✓/▶/○ + 글자, 주의 △, 참고 ◆, 연결 배너 △/✕ + 문장. 색만으로 구별되는 상태 없음 | ✓ | 에뮬레이션 | 2차/ux-tutorial |
| A11Y-contrast | Chromium 158, 계산된 색으로 WCAG 대비 감사(그라디언트 배경 보류) | 4개 뷰포트 × 9화면 + 추가 상태의 보이는 텍스트 | 실패는 비활성 '초안 저장'(opacity .45, 2.71:1) 1종 — WCAG 상 비활성 컨트롤 예외. 미래 주의 글자 #7a4500 으로 대비 확보 | ✓ | 에뮬레이션 | 2차/ux-tutorial |
| A11Y-reduced-motion | Playwright `emulateMedia({reducedMotion:'reduce'})` | 과거 지도 등잔·버튼 transition/animation, JS 스크롤 | 모두 1e-06s, JS scrollIntoView 는 reduce 일 때 'auto' | ✓ | 에뮬레이션 | 2차/ux-tutorial |
| A11Y-live-announcements | Vitest(node) + Playwright Chromium 158 | announce.ts 단위(실제 엔진 뷰), 브라우저에서 받침대·심사·제출·되감기·관문, 게임 중 서버 SIGTERM | polite: 받침대·승인·제출·되감기·관문 통과, 기각 '심사 기각 — 제의용 도구, 재검토 대기…', 끊김 urgent(role=alert) '연결이 끊겼다 — 다시 연결하는 중…' + 배너·배지 '△ 다시 연결 중', 2인 상대 입장·이탈 | ✓ | 자동 테스트 — `announce.test.ts` 6개 | 2차/ux-tutorial |
| A11Y-lobby-errors | Chromium 158, Pixel 7 에뮬 412×839 | 방 코드 `AB`, `ZZZZZ` | '△ 방 코드 5자리를 모두 입력하세요.'(role=alert, aria-invalid=true, join 안 보냄), '✕ 그런 방 코드가 없습니다.'(서버 room_not_found, 영문 코드 노출 없음, role=alert, top 393/839 첫 화면 안, 좌석 표 안 만듦) | ✓ | 자동 테스트 | 3차/e2e, 4차/e2e4(같은 결과) |
| LOBBY-offline-timeout | Chromium 158 360×740, `?ws=` 로 아무것도 듣지 않는 주소 | 로비 '방 만들기' | 10,454ms 뒤 lobby-error(role=alert) '✕ 서버에 연결하지 못했습니다…', 버튼 다시 활성, 화면 안으로 끌어옴 | ✓ | 에뮬레이션 | 2차/ux-tutorial |
| SPEC-future-composer | Chromium 158 390×844 연습 방 | 후보 2개 문장, 모르는 문구, 금지 문장, 바깥 흔적 심사 뒤 안쪽 흔적 추가 | '두 해석이 모두 가능합니다 — 작성자가 고릅니다' + 후보 라디오, '전시 제목으로 보존: 「…」' + '타일로 뜻 확정하기', 심사서 사용한 증거·지지한 작용·부족한 근거·다음 행동 분리, 기각 '기각 — 제의용 도구, 재검토 대기', '⟳ 유물 버전이 올라 낡은 심사서 — 다시 심사' | ✓ | 에뮬레이션 | 2차/ux-tutorial |
| UX-negation-status | Vitest + E2E S6 | 부정문 7문장, 모르는 문구, 긍정·금지, 빈 입력. 4차: 부정 축약 '새장에 어둠을 담진 않았다' | '≠ 부정문 — 유물이 한 일을 주장하지 않아 후보를 내지 않습니다. 타일로 뜻을 확정하세요.'(data-parse-kind="negation"), 낭독 요약 '부정문 — 후보 없음', 보존 안내도 부정문용. 4차: 축약 부정도 '≠ 부정문'·후보 줄 0(28bd9ab 빌드는 상태 줄 없음·후보 1줄) | ✓ | 자동 테스트 — `future-status.test.ts` + E2E S6 `[NEG-CONTRACTION]` | 3차/client-ux·e2e, 4차/e2e4 |
| UX-room-gone | 실제 방 서버 + 실제 RoomClient(vitest) + Playwright 실제 서버 재시작(작업자 스크립트) | 좌석에 앉은 뒤 서버가 빈 DB 로 재시작, 로비 이어하기가 방 사라짐으로 실패, '나가기' 뒤 'closed' 거절. 4차: 낭독 알림 말투·`disconnected` 문구 | 저장된 좌석 표 삭제, 배너·알림 '…방이 사라졌습니다 — 로비로 나가 새 방을 만드세요.', 배지 '✕ 방 사라짐', `data-gone="true"`, '나가기' 뒤 'closed' 토스트 없음, 방-사라짐 거절 토스트 중복 없음. 4차: 낭독 알림을 '연결이 닫혔습니다 — {이유} 방이 사라졌습니다 — …'로 합니다체 통일(3차 '연결이 닫혔다' 섞임), `disconnected` '응답을 받기 전에 연결이 끊겼습니다. 같은 방 코드·같은 역할로 다시 입장하면 5분 안에는 자리를 되찾습니다.' | ✓ | 자동 테스트 — `session-errors.test.ts` 14개 | 3차/client-ux, 4차/client4 |
| LAYOUT-narrow-order | vitest(순수 값·소스 검사) + 작업자 Playwright 측정(2인, 탐색 단계) + E2E S1 | 좁은 배치 칸 순서, 첫 행동 버튼 위치 | 순서 행동 → 역할 소개 → 지도 → 신호 → 나머지. 첫 행동 버튼: 360×740 1124px(1.52화면) → 463px(0.63), 390×844 1095px(1.30) → 431px(0.51), 1인 연습 1.07 → 0.91화면. E2E S1 Pixel 7 세로 2인 0.51화면(2차 빌드 1.56) | ✓ | 자동 테스트 — `past-layout.test.ts` 3개 + 에뮬레이션 | 3차/client-ux, 3차/e2e |
| LAYOUT-360x740 | Chromium 158 isMobile+hasTouch(Android 세로 크기, 실기기 아님) | 로비·과거·미래·도록, 연습·2인, 320×640 미래 | 2차: 넘침 0, 상단 막대 2줄 89px, 2인 과거 행동 패널 1259px(첫 화면 밖) → ◐. 3차 좁은 배치 순서 변경 뒤 첫 행동 463px(0.63화면) | ✓ | 에뮬레이션 | 2차/ux-tutorial → 3차/client-ux |
| LAYOUT-740x360 | 같은 엔진(휴대폰 가로, 폭 <768 이라 좁은 배치) | 같은 흐름 + 높이 ≤480 규칙 | 2차: 넘침 0, 상단 막대 1줄 53px·따라 내려오지 않음, 2인 행동 패널 889px → ◐. 3차·4차에 740×360 은 다시 재지 않았다(좁은 배치라 행동이 맨 앞인 순서가 적용됨 — 수치 미측정). 4차 낮은 화면 규칙(역할 소개 접힘·장 머리 한 줄)도 이 크기에 적용되지만 측정하지 않음 | ◐ | 에뮬레이션 | 2차/ux-tutorial |
| LAYOUT-810x1080 | 같은 엔진(iPad 세로 크기, WebKit 아님) | 로비·과거·미래·도록 | 넘침 0, 상단 막대 61px, 2인 과거 지도 398px·행동 764px·미래 뷰어 315px·문장 475px 모두 첫 화면 안 | ✓ | 에뮬레이션 | 2차/ux-tutorial |
| LAYOUT-1080x810 | 같은 엔진(iPad 가로 크기) | 같은 흐름 | 넘침 0, 61px 고정, 2인 과거 행동 721px 첫 화면 안. 연습(안내 펼침) 과거 행동 3차 990px = 1.22화면 → **4차 733~777px = 0.90화면**(연습 안내 `bar` 배치·장 머리 한 줄, 버튼 아래 끝 777 ≤ 810 첫 화면 안). 클라이언트 측정 2인 0.89 → 0.83화면 | ✓ | 에뮬레이션 | 2차/ux-tutorial, 3차·4차/e2e, 4차/client4 |
| LAND-1 · LAND-FIT (4차 · 5차 결정 7) | Chromium 158 헤드리스, S4 Pixel 7 가로 863×360(+ 같은 컨텍스트에서 뷰포트만 844×390) · iPad 가로 1080×810, 연습 과거 탐색. 클라이언트 측정: 실제 App + 스크래치 방 서버 + Vite, isMobile·DPR 2(작업자 스크립트, E2E `firstActionInfo` 와 같은 방식), 픽스처 `dev-past.html?fx=…&bare` | 첫 행동 버튼 top·bottom / 화면 높이. 4차 목표(팀장 지시): 휴대폰 가로 top ≤1.2화면, iPad 가로 ≤1.0화면. **5차 목표(결정 7)**: 863×360·844×390 에서 버튼 **전체**가 첫 화면 안(bottom ≤ 화면 높이) | **5차**: 863×360·844×390 모두 top 288·bottom 332px = **0.80·0.74화면**, 첫 화면 안(4차 399/443 = 1.11·1.02화면). S4 `[LAND-FIT]` error 2개 통과(E2E 작업자 3회·하네스·문서 재실행 모두 288/332), c227de2 빌드는 399~443px·28bd9ab 빌드는 824~868px 로 실패. 연습 2단계(안내 높이 144px)에서도 312/356 안. 다른 크기는 그대로(App 412×839 683/727·810×1080 821/865·1080×810 733/777 = 0.90화면). 고친 것: 낮고 넓은 배치에서 `<main data-layout="wideShort">` 두 열 격자(왼쪽 장 머리 → 관문 배너 → 역할 소개 → 지도, 오른쪽 행동 → 신호 → 나머지, `.past-grid` 는 `display: contents`, DOM·칸 순서 불변, 관문·끝 단계는 4차 모양 유지), 낮은 화면 머리 줄이기 규칙을 tutorial.css → past.css, 상단 막대 여백 4px → base.css(개발 하네스도 같은 모양). 픽스처 863×360·844×390 첫 행동: practice 354/398 → 162/206, trial 701/745 → 545/589(첫 '활성' 행동), start 319/363 → 162/206, belfry 394/438 → 238/282, garden 319/363 → 162/206(하네스 '전' 값에는 tutorial.css 미로드 영향이 섞임). 4차: 3차 863×360 824px = 2.29화면, 1080×810 990px = 1.22화면 → 399px = 1.11화면, 733px = 0.90화면(낮고 넓은 배치 패널 열 행동 → 신호, 연습 안내 `full/bar/stack`, 낮은 화면 역할 소개 접힘, '연습 중' 띠 → 머리 배지, 장 머리 한 줄) | ✓ (5차 목표 달성) | 에뮬레이션 + 자동 테스트(E2E S4 `[LAND-FIT]`·`[LAND-1]`, `past-layout.test.ts` 17) | 5차/client5·e2e5·harness5, 4차/e2e4·client4, 3차/e2e·client-ux, 문서 |
| LAYOUT-wideShort-noreg (5차) | Chromium 158 헤드리스, 863×360 isMobile·DPR 2, 실제 App(클라이언트 작업자) + 6개 뷰포트 × (App 연습 + 픽스처 9종)(최종 적대 검토, Vite 5203·방 서버 8853) | 탭 순서·DOM 순서·넘침·터치 목표·콘솔, 회전 863×360 → 412×839 → 863×360 → 1080×810 → 863×360 중 첫 행동·이동 버튼 초점, 관문 픽스처 | 클라이언트: Tab 안내 접기 → 역할 소개 → 지도 칸 2 → 이동 2 → 모든 칸 → 첫 행동, DOM 머리·intro·field·actions·signals·rest, scrollWidth 863, 44px 미만 0, 콘솔 오류 0, 회전 때 칸·머리 DOM 표식 유지·같은 testid·payload 초점 유지. 최종 적대 검토: 가로 넘침 0, App 44px 미만 0, Tab 순서 역전 0(DOM 순서 = 탭 순서), 격자 칸 겹침 0, 글자 잘림 0, 대화 상자 회전에도 열린 채 초점 유지. 관찰: 관문 단계 '다음 장으로' 단추 863×360 363/415(첫 화면 바로 아래 — 4차 모양), 낮고 넓은 배치 App 연습에서 지도·지금 칸이 y=360 부터(첫 화면에 지도 없음), 세로 → 가로 회전 뒤 이동 버튼·소개 요약·지도 칸 초점이 화면 밖일 수 있음(6차 결정 D7 로 해결 — UX-rotate-reveal) | ✓ (관찰 3) | 에뮬레이션(작업자 스크립트) | 5차/client5·review5f |
| A11Y-jumpnav-rotation / E2E-jump-rotate (5차 결정 9) | Chromium 158 · Pixel 7 세로 에뮬, `setViewportSize` 412×839↔863×360·390×844↔844×390 | 과거·미래 빠른 이동 첫 링크 초점 → 가로 → 세로 | 가로 #past-chapter-title·#fx-chapter-title, 세로 복귀 뒤에도 같은 제목(4/4). 28bd9ab 빌드는 4/4 body 로 실패, c227de2 빌드는 통과 | ✓ | 에뮬레이션(E2E S4 `[JUMP-ROTATE]` error 4개) | 5차/e2e5·harness5, 문서 |
| UX-rotation-state | vitest(순수 함수·소스 검사) + 작업자 Playwright(하네스·실제 앱) + E2E S4 | 회전(좁은 ↔ 넓은) 중 과거 되감기 대화·'더 보기'·초점, 미래 작성. 4차: 이동·행동·지도 칸·summary·연습 안내 접기 단추·좌석 교대 버튼·미래 원문·면·부위 버튼·빠른 이동 링크에 초점을 둔 채 회전 | 칸이 한 부모 아래 key 고정 형제라 다시 만들어지지 않음, `<dialog>` 는 PastScreen 이 그림, 대화·'더 보기'·미래 원문·제목·인용 유지. **4차**: 부모가 바뀌어 다시 만들어지는 요소는 같은 열쇠의 새 요소로 초점이 옮겨짐(R3-CLIENT-ROTATE-MOVE-FOCUS), 사라지는 빠른 이동 링크는 화면 제목으로(R4-CLIENT-JUMPNAV-ROTATE-FOCUS) — §12. **6차 D7**: 지킨 초점 요소가 바뀐 배치에서 화면 밖이면 보이게 스크롤(UX-rotate-reveal) | ✓ | 자동 테스트(순수 함수·소스 검사) + 에뮬레이션 | 3차/client-ux·e2e, 4차/client4·e2e4·review4·followup4 |
| UX-new-labels-overflow | 3차: 작업자 Playwright, mine·belfry·garden × 360·1280 폭. **4차: E2E S7** Galaxy S8 360×740(DPR 3)·iPhone 13 UA 390×844(DPR 3)·데스크톱 1280×800, 두 방(ACE 공명·ADF 반사) | 3장 청동판 관문 선택지(활성 1 + 비활성 2, 비활성은 이유 줄), 인물 ☺ 라벨 | 3차: 가로 넘침 0, 패널 밖 삐짐 0. 4차 S7: 낱말 중간 줄바꿈 0, 넘침 0(scrollWidth 360·390·1280), 터치 ≥44. 360: 298×61(라벨 2줄)·298×78(2줄+이유 1줄), 390: 328×61·328×78, 1280: 257×61·257×94·**257×116**(◇ 비활성 3줄+이유 2줄 — 넓은 배치 행동 열 257px 가 휴대폰보다 좁음, 관찰). 실제 삼성·iOS 글꼴의 줄 수는 미검증 | ✓ | 에뮬레이션 | 3차/client-ux, 4차/e2e4 |
| UX-sparse-status (R3-CLIENT-SPARSE-STATUS) | Vitest(실제 parseSentence + statusText 순수 함수) + E2E S6(Chromium 158 데스크톱 1280×860) + 검토 dev-future 하네스(Playwright) | 2장 '울렸다', 1장 '광부들은 정오의 해를 한 조각 잘라 틈에 넣었다', '새장을 부수었다', 대조 '이 물건은 아름다웠다'·부정문 | `parseKind` 'sparse'(unknown + 메모 하나가 `SPARSE_NOTE_TAIL` 로 끝남), 상태 줄 '△ 읽은 뜻이 모자람 — 전시 제목으로 보존합니다. 타일로 뜻을 확정하세요.'(`data-parse-kind="sparse"`), 보존 안내 '문장에서 읽은 칸이 모자라 해석 후보를 내지 않습니다.', 낭독 요약 '읽은 칸 부족 — 후보 없음', 보이는 메모 '문장에서 읽은 것은 ‘넣었다’(작용)뿐입니다 — …' 하나. '사전에 없는 표현'·'사전이 이 문장의 뜻을 모릅니다' 동시 표시 없음. 대조는 '? 사전에 없는 표현', 부정문은 negation. 28bd9ab 빌드는 '? 사전에 없는 표현'으로 E2E 2건 실패 | ✓ | 자동 테스트 — `future-status.test.ts` sparse 8개, `wave4.review` 클라이언트 묶음, E2E S6 `[R3-CLIENT-SPARSE-STATUS]` | 4차/client4·harness4·e2e4·review4 |
| UX-rotate-move-focus (R3-CLIENT-ROTATE-MOVE-FOCUS) | Chromium 158(Playwright 1.63), isMobile, DPR 2: 개발 하네스 `dev-past.html` 픽스처 + 실제 App 1인 연습 + E2E S4(Pixel 7·iPad 세로) | 이동 버튼(`past-move-*`)·행동·지도 칸(`past-node-*`)·summary·연습 안내 접기 단추·좌석 교대 버튼에 초점 → 가로 → 세로. 회전 쌍 390×844↔844×390, 412×839↔863×360, 810×1080↔1080×810 | 3차: `past-move-tunnel` → BODY → BODY. 4차: 하네스 픽스처 9개 × 회전 쌍 3개 × 초점 대상 4종 모두 회전 전·중·후 같은 testid(적대 검토), 픽스처 5종 같은 이동 버튼(하네스 작업자), E2E S4 `past-move-furnace` 유지(narrow → is-wide is-short → narrow), 페이지 오류 0. 28bd9ab 빌드는 E2E 에서 body 로 실패 | ✓ | 에뮬레이션 + 자동 테스트(E2E S4 error 점검, `focus-keep.test.ts` 순수 함수 9개 + 소스 검사 4개) | 4차/client4·harness4·e2e4·review4 |
| UX-jumpnav-rotate (R4-CLIENT-JUMPNAV-ROTATE-FOCUS) | Chromium 158 헤드리스, 후속 작업자 Vite + `dev-past.html`·`dev-future.html`, isMobile·hasTouch·DPR 2, 390×844↔844×390·412×839↔863×360 | 빠른 이동(좁은 배치에서만 그림) 첫 링크('▸행동' / '⌕유물 뷰어')에 초점 → 가로 → 세로. 픽스처 과거 trial·practice·start, 미래 review·trial. 대조: 과거 이동 버튼 | 수정 전 A → BODY → BODY(28bd9ab 부터). 수정 뒤 10경우 모두 링크 → 화면 제목(`past-chapter-title` / `fx-chapter-title`) → 같은 제목. 이동 버튼은 그대로 `past-move-tunnel` 유지. 제목에서 Tab → 역할 소개 summary. 페이지 오류 0 | ✓ | 에뮬레이션(작업자 스크립트) + 자동 테스트(`wave4.followup` 순수 함수 2 + 소스 검사 2, **5차 E2E S4 `[JUMP-ROTATE]`** — A11Y-jumpnav-rotation). 5차 독립 검토도 c227de2 사본에서 링크 57개 모두 OK | 4차/followup4·review4, 5차/review5p·e2e5 |
| UX-rotate-reveal (6차 결정 D7) | Chromium(Playwright 1.63) isMobile·DPR 2, Vite(HMR 끔) 개발 하네스 `dev-past.html?fx=…&bare`(trial·start·practice·belfry)·`dev-future.html` + 실제 App 1인 연습(스크래치 방 서버 :memory: + Vite) | 390×844 에서 이동 버튼·지도 칸·소개 요약에 초점 → 863×360 또는 844×390 → 390×844(4픽스처 × 3대상 × 2가로 = 24경우), 미래 면·부위·유물 탭, 초점 없음(blur, scrollY 700), 동작 줄이기 `reduce`/기본, App 390×844↔863×360·844×390 과 700×1000↔1000×700(상단 막대 sticky, scroll-padding-top 76) | 999cbce: 회전 직후 화면 밖 22/24(지도 칸 8/8 — trial 863×360 [-715,-641], 소개 요약 8/8, 이동 버튼 6/8 — start [782,843]), 세로로 되돌린 뒤 4/24(practice 이동 [813,899]·belfry [1401,1487]), 미래 가로 6/6·되돌림 4/6 밖, scrollIntoView 0회. 변경 뒤: 24/24 가로·되돌림 모두 화면 안(지도 칸 [0,74]·요약 [0,44]·start 이동 [299,360]), 이미 화면 안이면 scrollIntoView 0회, 미래 6/6 안, 초점 없음 4경우 scrollIntoView 0회(scrollY 변경 전과 같음), reduce → behavior 'auto'(60ms 뒤 이미 안), 기본 'smooth'(60ms 뒤 [-713,-639] 이동 중, 900ms 뒤 안), App 모든 크기에서 안(sticky 화면은 76px 아래)·회전마다 scrollIntoView ≤1회(PastScreen·PracticeGuide 중복 없음)·페이지·콘솔 오류 0. 중간본(한 프레임 뒤 측정)은 스크롤 뒤에도 지도 칸 [-116,-42] — PastMap `useMeasure` ResizeObserver 가 다음 프레임에 칸 높이를 87 → 74 로 고쳐 두 프레임 뒤로 바꿈. 적대 검토(동작 줄이기): 4픽스처 × 4대상 × 2가로 × 처음/끝 64경우 회전 뒤 밖 999cbce 31 이상 → 0, 빠른 연속 회전(16ms)에도 1회·끝 위치 안, 대화 상자를 연 채 회전 → 스크롤 0·대화 유지(999cbce 와 같음), 같은 배치 안 크기 변화(863×360 → 844×390) 스크롤 0 | ✓ | 에뮬레이션(작업자 스크립트) + 자동 테스트(`focus-keep.test.ts` 26 — 순수 함수·소스 검사). E2E 에는 '회전 뒤 초점 요소가 화면 안' 점검이 아직 없다(§14) | 6차/client6·review6 |
| UX-rotate-reveal-stale (R6-D7-STALE-FOCUS-SCROLL-JUMP) | Chromium isMobile·DPR 2, Vite 5231(HMR 끔, 작업 트리) | 지도 칸·이동 버튼·소개 요약을 tap 한 뒤 `window.scrollTo(0,0)` 하고 390×844 → 863×360(start·trial·belfry × 3대상 = 9경우). 대조: client6 측정 스크립트 42행(4픽스처 × 3대상 × 2가로, 초점 없음 4, 동작 줄이기/기본 8, 미래 6) | 고치기 전(review6, Vite 5213): 6경우에서 scrollIntoView 1회 — scrollY 0 → 171·446·60·237·24·237 로 끌려감. 고친 뒤: 9경우 모두 scrollIntoView 0회·scrollY 0 유지·초점 유지. 대화 상자 열고 회전·빠른 연속 회전·같은 배치 안 크기 변화는 고치기 전과 같은 값. client6 42행은 보임 여부·호출 수 모두 같음(회전 뒤·되돌린 뒤 화면 밖 0, reduce → 'auto', 페이지 오류 0) | ✓ | 에뮬레이션(작업자 스크립트) + 자동 테스트(`wave6.final` R6-D7-STALE-FOCUS-SCROLL-JUMP — `FocusSight` 순수 클래스·소스 검사) | 6차/review6·fix6 |
| UX-dialog-rotate (4차 확인) | Chromium 158 헤드리스, 적대 검토 Vite, isMobile·DPR 2 | 과거 되감기 `<dialog>` 와 미래 가설 수정 alertdialog 를 연 채 회전, Tab·Shift+Tab, Esc | 회전 뒤에도 열린 채, 초점이 대화 안, Tab 순환이 대화 안에서 돎, Esc 로 닫으면 `past-action-resetTrial` 로 복귀 | ✓ | 에뮬레이션(작업자 스크립트) | 4차/review4 |
| UX-wide-short-order (4차 확인) | Chromium 158 헤드리스, 863×360 · 844×390 · 1080×470 | 낮고 넓은 배치의 DOM·시각·탭 순서, 가로 넘침 | 4차: DOM 순서 intro → field → actions → signals → rest 가 보이는 순서와 같음, 탭 순서가 열을 한 번만 바꿈(R → L → R), 가로 넘침 0. 5차 두 열 격자 뒤에는 LAYOUT-wideShort-noreg(왼쪽 열 → 오른쪽 열, DOM = 탭 순서) | ✓ | 에뮬레이션(작업자 스크립트) | 4차/review4, 5차/client5·review5f |
| TUT-guide-layout (4차) | Vitest(순수 값) + 실제 App(클라이언트 작업자 Playwright) + 코드 읽기(적대 검토) | 연습 안내 배치 `full`(≥900×900)·`bar`(폭 ≥641)·`stack`(≤640), 접힘이 진행을 막는가 | `aside[data-mode]` 로 구분. `bar` 는 머리 한 줄에 제목과 '왜 · 요령 · 단계 목록' 접기 단추(`tut-list-toggle`). 할 일·좌석 교대 단추·주의 요령은 늘 접힘 밖 — 접히는 목록에는 '왜'·참고 요령·단계 목록만. '할 일' 아래 끝 171px(휴대폰 가로)·195px(iPad 가로). 넘침·터치 미달·낱말 중간 줄바꿈 0(Pixel 7·iPad 세로·가로 × 과거·과거(목록 펼침)·미래). 실제 App 에서 접힘이 진행을 막는지는 적대 검토가 코드 읽기로만 판단 | ✓ | 자동 테스트(`tutorial.test.ts`) + 에뮬레이션 | 4차/client4·review4 |
| UX-copy-4 (SA-R10 로비) | Vitest(소스 검사) | 로비 게임 소개 | '…갱도에서 쓰임을 모르는 물건에 흔적을 남기고…'(3차 '이름 모를 물건') | ✓ | 자동 테스트 — `markup.test.ts` '로비 게임 소개 (SA-R10)' | 4차/client4 |
| E2E-testids (4차) | Vitest(소스 검사) + 하네스 픽스처 6개(Playwright) + E2E 셀렉터 통계 | `future-raw`·`future-title`·`future-save-review`·`future-submit`(+`data-paper-id`)·`future-advance`·`future-verdict`(+`data-verdict`)·`future-face-<면 id>`·`catalog-back`, 덧붙여 `past-node-<칸>`·`tut-list-toggle` | 모두 찾아짐(review·trial·gate·catalog·ended·excavate). E2E 셀렉터 조회 329번 중 대체(fallback) 0번 | ✓ | 자동 테스트 — `markup.test.ts` 'E2E 요청 testid' 7개 + E2E report `selectors.fallbackCount` 0 | 4차/client4·e2e4 |

## 10. 기기 — Android Chrome · iPad Safari

### 10.1 기기 매트릭스

칸마다 근거 종류를 적는다. **실기기 칸은 모두 미검증**이다. "에뮬레이션"은 헤드리스 Chromium 158 에 기기 크기·DPR·터치·UA 만 입힌 것이라 실제 Chrome 모바일(153)·Safari(WebKit)와 다를 수 있다. 5차 값은 E2E 작업자 실행(14:32·14:39 헤드리스 셸, 14:34 전체 Chrome)·하네스 재실행(15:12, 포트 8841~8849)·문서 재실행(15:44, 포트 8861~8869, 파서 최종 수정 뒤)이 같다(4차 값은 12:29~12:37 E2E 작업자 실행).

| 대상 | 방향 | 레이아웃 | 터치 입력 | 키보드 입력(외장) | 회전 중 상태 유지 |
|---|---|---|---|---|---|
| Android Chrome — 실기기 | 세로 | ○ 미검증 | ○ 미검증 | ○ 미검증 | ○ 미검증 |
| Android Chrome — 실기기 | 가로 | ○ 미검증 | ○ 미검증 | ○ 미검증 | ○ 미검증 |
| Android 크기 — 에뮬레이션(Pixel 7) | 세로 412×839 | ✓ 에뮬레이션 (M-android-portrait — 첫 행동 0.81화면) | ✓ 에뮬레이션 (tap 13/13) | ○ 미검증(키보드는 데스크톱 1280×800 에서만 — A11Y-keyboard) | ✓ 에뮬레이션 (E2E-rotation — 이동 버튼 초점·미래 작성·`<dialog>` 보존, 5차 빠른 이동 링크 → 화면 제목 `[JUMP-ROTATE]` 4/4) |
| Android 크기 — 에뮬레이션(Pixel 7) | 가로 863×360 | ✓ 에뮬레이션 (M-android-landscape — 첫 행동 top 288·bottom 332px = 0.80화면, 버튼 전체가 첫 화면 안 — 5차 결정 7 `[LAND-FIT]`. 뷰포트만 844×390 에서도 288~332px = 0.74화면. 4차 1.11화면·아래 끝 443px 밖) | ✓ 에뮬레이션 | ○ 미검증 | (위와 같음 — 세로↔가로 왕복) |
| Android 크기 — 에뮬레이션(Galaxy S8) | 세로 360×740 | ✓ 에뮬레이션 (M-phone-360 — S7 3장 관문 버튼·도록) | ✓ 에뮬레이션 (S7 ADF 관문 tap) | ○ 미검증 | ○ 미측정 |
| iPad Safari — 실기기 | 세로 | ○ 미검증 | ○ 미검증 | ○ 미검증 | ○ 미검증 |
| iPad Safari — 실기기 | 가로 | ○ 미검증 | ○ 미검증 | ○ 미검증 | ○ 미검증 |
| Safari(WebKit) 엔진 | 세로·가로 | ○ 미검증(WebKit 미설치) | ○ 미검증 | ○ 미검증 | ○ 미검증 |
| iPad 크기 — 에뮬레이션(iPad gen 7, 엔진 Chromium) | 세로 810×1080 | ✓ 에뮬레이션 (M-ipad-portrait — 첫 행동 0.76화면) | ✓ 에뮬레이션 | ○ 미검증 | ✓ 에뮬레이션 (넓은 배치 유지, 이동 버튼 초점·대화·작성 보존) |
| iPad 크기 — 에뮬레이션(iPad gen 7, 엔진 Chromium) | 가로 1080×810 | ✓ 에뮬레이션 (M-ipad-landscape — 첫 행동 0.90화면, LAND-1 목표 ≤1.0 달성·첫 화면 안) | ✓ 에뮬레이션 | ○ 미검증 | (위와 같음) |
| iPhone 크기 — 에뮬레이션(iPhone 13 UA, 엔진 Chromium) | 세로 390×844 | ✓ 에뮬레이션 (M-phone-390 — S7 3장 관문 버튼) | — (측정만, 관문은 누르지 않음) | ○ 미검증 | ○ 미측정 |
| 데스크톱 Chromium | 1280×800 | ✓ 자동 테스트 (S5·S7) | — | ✓ 자동 테스트 (A11Y-keyboard) | — |

실기기에서만 볼 수 있는 항목(`<dialog>` showModal, `100dvh`·주소창, 가상 키보드 가림, 입력 확대, 실제 회전 이벤트, 인쇄 미리보기, 실제 손가락 터치, 실제 휴대폰 글꼴에서 3장 긴 버튼 줄 수, 탭 아이콘)은 [`PLAYTEST.md`](PLAYTEST.md) '실기기 점검 인계' 표로 넘긴다.

### 10.2 검수 ID별 (출처: 5차/e2e5, `npm run e2e -- --ports 8831-8839` 2026-11-30 14:32·14:39 UTC 헤드리스 셸 + 14:34 전체 Chrome — 숫자 모두 같음. 5차 하네스 15:12·문서 15:44 재실행, 6차 하네스 16:40·최종 수정·문서 17:31 재실행도 같은 숫자. 바뀌지 않은 값은 4차/e2e4 12:29~12:37 실행과 같다)

| 검수 ID | 실행 환경 | 입력 | 관측 | 판정 | 근거 |
|---|---|---|---|---|---|
| M-android-portrait | Linux 6.18.44 x64, Node v22.23.5, Playwright 1.63.0, Chromium 158.0.8127.36 헤드리스 셸(+전체 Chrome 1회), 프로필 'Pixel 7' 412×839, DPR 2.625, isMobile·hasTouch, Android 14 Chrome 153 UA, ko-KR | S4: 로비 → tap 으로 1인 연습 1장 → 도록(5화면), 바로 가기 '지도', 회전 412↔863(이동 버튼 초점·미래 작성·과거 되감기 대화). S1 2인 과거 좌석·S3 | 5화면 넘침 0, 44px 미달 0(6·17·46·29·8개), 낱말 중간 줄바꿈 0(버튼 65개), tap 13/13 커밋, 콘솔 오류 0, 전환 scrollY 0/0, 상단 막대 static 57px(스크롤하면 사라짐), 연습 첫 행동 0.81화면(3차 0.87), 2인 첫 행동 0.51화면. 회전 뒤 `past-move-furnace` 초점·원문/제목/인용·`<dialog>` 보존. **5차** `[JUMP-ROTATE]`: 과거 '▸행동'·미래 '⌕유물 뷰어' 링크 초점 → 863×360·844×390 에서 `#past-chapter-title`·`#fx-chapter-title` → 412×839·390×844 복귀 뒤에도 같은 제목(4/4). 아이콘 링크 data: SVG(150×150 으로 그려짐) | ✓ | 에뮬레이션 |
| M-android-landscape | 같은 엔진, 'Pixel 7 landscape' 863×360, DPR 2.625, isMobile·hasTouch | S4 같은 흐름(회전 제외), 연습 과거 탐색 첫 행동 버튼 | 넘침 0, 미달 0, 줄바꿈 0, 13/13, 오류 0, 전환 scrollY 0/0, 상단 막대 static 53px(0.15화면), 400px 내리면 사라짐. 낮고 넓은 배치(`is-wide is-short`, 5차 `<main data-layout="wideShort">` 두 열 격자) — 칸 순서 역할 소개 → 지도 → **행동 → 신호** → 나머지, 행동 패널이 장 머리와 같은 높이에서 시작. **5차** 첫 행동 버튼 top 288·bottom 332px = **0.80화면** — `[LAND-FIT]` bottom ≤ 360 통과, 같은 컨텍스트 뷰포트만 844×390 에서 288~332px = 0.74화면·가로 넘침 0(`[LAND-FIT]` 둘째 점검), `[LAND-1]` 0.8화면. 4차 399px = 1.11화면·아래 끝 443px 가 첫 화면 밖(warn 1), 3차 2.29화면 | ✓ | 에뮬레이션 |
| M-ipad-portrait | 같은 엔진(Chromium — WebKit 아님), 'iPad (gen 7)' 810×1080, DPR 2, isMobile·hasTouch, iPad Safari UA(프로필 기본 엔진 webkit 을 Chromium 으로 대체) | S4 5화면 tap 흐름 + 회전(810↔1080) + S1 미래 좌석 + S2 연습·도록 + S3 미래 | 넘침 0, 미달 0, 줄바꿈 0, 13/13, 오류 0, 전환 scrollY 0/0, sticky 61px + scroll-padding-top 76px, 연습 첫 행동 0.76화면(3차 0.85), 회전 뒤 이동 버튼 초점·미래 작성·과거 `<dialog>`·행동 패널 DOM 보존 | ✓ | 에뮬레이션 |
| M-ipad-landscape | 같은 엔진, 'iPad (gen 7) landscape' 1080×810 (Chromium 대체) | S4 5화면 tap 흐름(회전 제외) | 넘침 0, 미달 0, 줄바꿈 0, 13/13, 오류 0, 전환 scrollY 0/0, sticky + scroll-padding 76px. 연습 첫 행동 733~777px = **0.90화면**([LAND-1] ≤1.0 통과, 첫 화면 안, 3차 1.22) | ✓ | 에뮬레이션 |
| M-phone-360 (4차 신설) | 같은 엔진, 'Galaxy S8' 360×740, DPR 3, isMobile·hasTouch, Android 7 Chrome 153 UA | S7: 저장된 좌석 표로 이어하기 → 3장 관문 버튼(◎ 공명·◇ 반사) 측정 → ADF 방에서 맞는 기둥 tap → 도록 | 관문 버튼 298×61(활성)·298×78(비활성 + 이유), 라벨 2줄, 낱말 중간 줄바꿈 0, scrollWidth 360, 터치 미달 0(조작 21·22개). 도록 넘침·미달·줄바꿈 0, 마지막 면 청동판(반사)·맺음말 확인 | ✓ | 에뮬레이션 |
| M-phone-390 (4차 신설) | 같은 엔진, 'iPhone 13' UA·DPR 3, 뷰포트 390×844(화면 크기), isMobile·hasTouch (프로필 기본 엔진 webkit 을 Chromium 으로 대체) | S7: 이어하기 → 3장 관문 버튼 측정(두 방) | 328×61·328×78, 라벨 2줄, 줄바꿈 0, scrollWidth 390, 터치 미달 0. 844px 높이는 주소창·도구 막대가 없는 화면 전체 높이라 실제 Safari 보다 세로가 넉넉하다 | ✓ | 에뮬레이션 |
| M-ipad-safari-engine | Playwright WebKit 미설치(설치 금지 환경) | — | Safari(WebKit) 엔진으로 실행하지 못함. `<dialog>` showModal, 100dvh, 입력 확대, 회전 재배치는 Chromium 결과로 보장되지 않음 | ○ | 미검증 |
| M-android-chrome-real | 실기기 없음 | — | Android Chrome 실기기 미검증 → PLAYTEST.md 인계 | ○ | 미검증 |
| M-ipad-safari-real | 실기기 없음 | — | iPad Safari 실기기 미검증(가상 키보드 가림·입력 확대·인쇄 미리보기·실제 회전·탭 아이콘) → PLAYTEST.md 인계 | ○ | 미검증 |

이전 기록: 4차(12:29)는 Pixel 7 가로 연습 첫 행동 1.11화면·아래 끝 443px(warn 1), 빠른 이동 회전 점검 없음. 3차(11:07)는 Pixel 7 가로 연습 첫 행동 2.29화면·iPad 가로 1.22화면(LAND-1 warn 2), 이동 버튼 회전 초점 미측정. 2차(08:56)는 화면 전환 scrollY 292~944(E2E-1)·Pixel 7 가로 상단 막대 고정 62px(E2E-7) — 3차에 해결.

## 11. 브라우저 E2E (`npm run e2e`, 출처: 5차/e2e5 · 5차/harness5 · 6차/harness6·fix6 · 문서)

5차 실행(E2E 작업자): `npm run e2e -- --ports 8831-8839` 헤드리스 셸 14:32:48~14:33:59 UTC, 전체 Chrome 실행 파일(`E2E_CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome`) 14:34:11~14:35:23 UTC, 헤드리스 셸 1회 더 14:39:38~14:40:48 UTC — 세 번 모두 빌드부터, **7/7 시나리오 통과**, 단계 142/142, error 점검 273/273, warn 실패 0(관찰 5), known 0, 셀렉터 조회 329번 중 대체(fallback) 0번, 종료 코드 0, 약 71초. 실행 사이에 달라진 것은 S7 관문 버튼 크기의 나열 순서뿐(방마다 맞는 기둥 자리가 다름).
하네스 재실행(15:12:52~15:14:02 UTC, `--ports 8841-8849`, 파서 최종 수정 전)과 문서 재실행(15:44:12~15:45:22 UTC, `--ports 8861-8869`, 최종 수정 뒤)도 같은 숫자다. 상세: [`E2E.md`](E2E.md).
**6차 실행**(E2E 시나리오·점검은 바뀌지 않았고 클라이언트 `keepFocus.ts`·파서가 바뀜): 하네스(16:40:54~16:42:06 UTC, `--ports 8871-8879`, 최종 수정 전 트리), 최종 수정 작업자(`--ports 8881-8889 --quiet`), 문서(17:31:26~17:32:37 UTC, `--ports 8891-8899`, 최종 트리 — §3) — 세 번 모두 빌드부터, 헤드리스 셸, 7/7·단계 142/142·error 273/273·warn 실패 0(관찰 5)·known 0, 셀렉터 329번·대체 0(하네스·문서), `[LAND-FIT]` 288/332px, `[JUMP-ROTATE]` 4/4, 종료 코드 0. 6차 D7(회전 뒤 초점 요소 스크롤)을 직접 재는 E2E 점검은 아직 없다(§14 — 클라이언트 작업자가 E2E 담당에게 `[D7-ROTATE-REVEAL]` 점검을 제안).
4차 실행(참고, E2E 작업자 12:29~12:37 UTC, `--ports 8821-8823`): 7/7, 단계 138/138, error 267/267, warn 1(Pixel 7 가로 첫 행동 버튼 아래 끝 — 5차에 해결), 약 66초.

| 시나리오 | 단계 | 점검(error) | 경고(warn) | 시간 | 4차(12:29) |
|---|---|---|---|---|---|
| S1 두 사람 실플레이(과거 Pixel 7 · 미래 iPad) | 29/29 | 30/30 | 0 | 10.7초 | 29/29 · 30/30 |
| S2 1인 연습 → 도록 | 15/15 | 6/6 | 0 | 4.1초 | 15/15 · 6/6 |
| S3 재접속·로비 오류 | 9/9 | 14/14 | 0 | 3.5초 | 9/9 · 14/14 |
| S4 기기 매트릭스 + 회전(상태·초점·빠른 이동) + LAND-1·LAND-FIT | 50/50 | 109/109 | 0 (관찰 3) | 36.3초 | 46/46 · 103/103 · warn 1 (관찰 4) |
| S5 키보드 전용 | 12/12 | 27/27 | 0 | 3.7초 | 12/12 · 27/27 |
| S6 색 비의존·심사서·해석 상태 | 17/17 | 31/31 | 0 | 5.5초 | 17/17 · 31/31 |
| S7 3장(정원) 관문 긴 버튼 + 관문 통과 + 도록 마지막 면 | 10/10 | 56/56 | 0 (관찰 2) | 6.3초 | 10/10 · 56/56 · 관찰 2 |
| 합계 | 142/142 | 273/273 | 0 (관찰 5) | 약 71초 | 138/138 · 267/267 · warn 1 (관찰 6) |

시간은 E2E 작업자의 첫 헤드리스 셸 실행 값이다. 4차 대비 늘어난 점검: S4 `[JUMP-ROTATE]` 4(과거·미래 × 회전 쌍 2 — 4단계), `[LAND-FIT]` 2(863×360 은 warn 이던 '[새 배치] 첫 화면 안' 점검을 M-android-landscape 에서 error 로 올림, 844×390 은 새로 잼). 다른 시나리오는 단계·점검 수가 4차와 같다. '관찰'은 통과한 warn 점검이다(S4 세 프로필의 '[새 배치] 첫 화면 안', S7 1·2장 사건 시제 2개).

| 검수 ID | 실행 환경 | 입력 | 관측 | 판정 | 근거 |
|---|---|---|---|---|---|
| E2E-two-player-ch1 | Chromium 158 헤드리스, 과거 Pixel 7 · 미래 iPad gen 7 컨텍스트 2개, 방 서버 127.0.0.1:8831(5차, 4차 8821) :memory: | S1 A(어둠)·B(빛새) 두 방, UI 조작만으로 1장 관문 → 2장 빚 회수. 4차 새 testid(`future-face-*`, `future-raw`, `future-save-review`, `future-verdict`, `future-submit`, `future-advance`) | 두 경로 통과, 회수 문장 서로 다름. 정보 분리 금지 키 0, 미래 프레임 인물 정보 0, claimNonce 원문 0, 상대 접속 배지가 명령 없이 즉시 갱신. 30/30 | ✓ | 자동 테스트 |
| E2E-practice-catalog | Chromium 158, iPad gen 7 에뮬 | S2 1인 연습 → 도록 → `catalog-back` → `catalog-reopen` | 연습 안내 trace → complete, 안내 버튼(tut-switch) 교대 2회, 도록 인쇄 1회, HTML 4,635자(script 없음)·JSON 1,831자(entries 1), 도록 ↔ 게임 화면 왕복 | ✓ | 자동 테스트 |
| E2E-resume | Chromium 158, Pixel 7·iPad 에뮬 + S7 3기기 | S3 페이지 닫기 → 이어하기, S1 A 확정 직후 재접속, S7 봇이 앉았던 좌석을 저장된 표로 이어하기 6회 | resume 전송, 같은 좌석 최신 뷰(S7: garden/trial/위치 tower), 방 코드만으로 좌석 탈취 거절, 이어하기 버튼 120px(0.14화면), 지층·전시 중복 없음 | ✓ | 자동 테스트 |
| E2E-info-separation | S1 A·B 좌석별 WebSocket 프레임 | 받은 모든 joined/receipt/view 키 깊이 우선 검사, 원문에서 인물 단어·claimNonce 검색 | 금지 키 0(A 미래 16·과거 3+14, B 20·20 뷰), 미래 프레임 인물 정보 0, claimNonce 원문 0, role 불일치 0 | ✓ | 자동 테스트 |
| E2E-rotation | Chromium 158, Pixel 7(412×839↔863×360)·iPad gen 7(810×1080↔1080×810), `page.setViewportSize` | 과거 이동 버튼 초점, 미래 원문·제목 입력 + 인용 1 + 원문 칸 초점, 과거 시험 단계 되감기 대화를 연 채 회전 | 세 시점 모두 같은 `past-move-furnace` 초점(4차 신설 error 점검), 값·인용 같음, 원문 칸 같은 DOM·초점 유지, `<dialog>` 열린 채 초점 안, 취소 뒤 명령 0. 5차: 빠른 이동 링크 회전도 E2E 에 들어감(E2E-jump-rotate) | ✓ | 에뮬레이션 |
| E2E-ch3 (4차 신설, 3차 ○) | Chromium 158, S7 360×740(Galaxy S8)·390×844(iPhone 13 UA)·1280×800, 준비는 `e2e/lib/ch3-prep.ts` WS 봇 두 좌석(리플레이 봇 부품)으로 3장 관문 직전까지 0.1~0.2초 | ◎/◇ 관문 버튼 측정 → ACE 데스크톱 click·ADF 360 휴대폰 tap 으로 관문 → 도록 | 관문 버튼 낱말 중간 줄바꿈 0, 넘침 0, ≥44×44. 휴대폰 라벨 2줄(61/78px), 데스크톱 ◇ 비활성 116px(라벨 3줄 + 이유 2줄 — 관찰). 도록 3도판, scrollY 0, 3장 시설·마지막 면에 청동판(공명·반사), 맺음말 = 2장 일기 + '학계에서는 이것을 새장으로 본다.' 3차 클라이언트로 같은 S7 도 통과 — 측정 공백이었을 뿐 결함은 아니었다 | ✓ | 에뮬레이션 |
| E2E-ch3-tense (4차 신설) | S7 도록(두 방) + 준비 봇의 3장 시험 사건 | `tenseAudit`(마디가 '…다'로 끝나면 앞 음절 받침 ㅆ, '있다'는 현재형으로 셈, '…기 —' 버튼 꼴 금지) | '청동판을 신호대에 매달아 울렸다(종루에서 고착된 ◎ 공명) — …닿았다', '청동판으로 노을빛을 던졌다(…)', 현재형 마디 0. 1·2장도 0(warn 등급). 28bd9ab 서버로는 '울린다'/'던진다'로 이 두 점검만 실패 | ✓ | 자동 테스트 |
| E2E-sparse-status (4차) | Chromium 158 데스크톱 1280×860 (S6 미래) | '광부들은 정오의 해를 한 조각 잘라 틈에 넣었다' / 대조 '이 물건은 아름다웠다' | `data-parse-kind="sparse"`, '△ 읽은 뜻이 모자람 — …', 메모 '읽은 것은 ‘넣었다’(작용)뿐…', 보존 안내 '읽은 칸이 모자라…', '사전에 없는 표현' 동시 표시 없음. 대조는 '? 사전에 없는 표현'. 28bd9ab 빌드는 '? 사전에 없는 표현'으로 실패 | ✓ | 자동 테스트 |
| E2E-neg-contraction (4차) | Chromium 158 데스크톱 (S6 미래) | '새장에 어둠을 담진 않았다' | `data-parse-kind=negation`, '≠ 부정문 — …', 후보 줄 0. 28bd9ab 빌드는 상태 줄 없음·후보 1줄 | ✓ | 자동 테스트 |
| E2E-land1 (4차) · E2E-land-fit (5차 결정 7) | Chromium 158 · Pixel 7 가로 863×360(+ 같은 컨텍스트에서 뷰포트만 844×390), iPad 가로 1080×810 (S4 연습) | 1인 연습 직후 과거 탐색 첫 행동 버튼 '등잔 심지를 새장 안쪽에 문지르기' top·bottom / 화면 높이 | 5차: 863×360 top 288·bottom 332 ≤ 360(0.80화면), 844×390 288~332 ≤ 390(0.74화면)·가로 넘침 0 — `[LAND-FIT]` error 2개 통과. `[LAND-1]` 0.8화면(≤1.2)·iPad 가로 0.9화면(≤1.0). c227de2 빌드 399~443(밖)·28bd9ab 빌드 824~868(밖)은 `[LAND-FIT]` 실패. 4차: 1.11화면·0.90화면, 휴대폰 가로 아래 끝 443px > 360 warn | ✓ | 에뮬레이션 — error 회귀 점검 |
| E2E-jump-rotate (5차 결정 9) | Chromium 158 헤드리스 셸·전체 Chrome, Playwright 1.63, Pixel 7 세로 컨텍스트, `setViewportSize` | 과거·미래 빠른 이동 첫 링크('▸행동' / '⌕유물 뷰어')에 focus → 863×360 → 412×839, 그리고 390×844 에서 focus → 844×390 → 390×844 | 4경우 모두 a(빠른 이동 안) → h1#past-chapter-title 또는 h1#fx-chapter-title(가로 — 빠른 이동 없음) → 같은 h1(세로 — 빠른 이동 다시 그려짐). 28bd9ab 빌드: 4경우 모두 가로·세로 복귀 body. c227de2 빌드: 4/4 통과. iPad 세로 810px 는 넓은 배치라 빠른 이동이 없어 점검 대상이 아니다 | ✓ | 에뮬레이션 — error 점검 4개 |
| FAV-1 / E2E-favicon (4차) | 전체 Chrome 158 실행 파일(헤드리스 모드) S1~S7 + 헤드리스 셸 S4 4프로필 | `<head>` `link[rel~=icon]`, 콘솔·HTTP `/favicon.ico` 404 | data:image/svg+xml 링크 1개, 150×150 으로 그려짐, 외부 파일 없음. 404 0건(`[FAV-1]` 점검 10개 통과). 3차: 전체 Chrome 에서 404 + 콘솔 오류 1줄(warn). 28bd9ab + 전체 Chrome 은 S1 에서 404 1건으로 실패. 헤드리스 셸은 원래 `/favicon.ico` 를 요청하지 않아 기본 실행에서는 아이콘 링크 점검이 실질 검사이고, Playwright page 'request' 이벤트로는 파비콘 요청이 잡히지 않아 콘솔·HTTP 404 로만 판정한다 | ✓ | 자동 테스트 |
| E2E-1 화면 전환 스크롤 | S4 4프로필 + S7 도록 | 로비 → 과거, 관문 → 도록 직후 scrollY | 0/0(2차 586~944) | ✓ 해결 유지 | 에뮬레이션 |
| E2E-2 명령 뒤 초점 유실 | 1280×800 키보드 | 키보드 명령 9개 뒤 activeElement | body 로 빠짐 0(2차 6) | ✓ 해결 유지 | 자동 테스트 |
| E2E-3 초점 가림 | 1280×800 | 초점 정지 19곳 + scroll-padding-top | 가림 0(2차 지도 칸 2곳), 76px ≥ 막대 61px | ✓ 해결 유지 | 자동 테스트 |
| E2E-4 tick 표기 | S1 iPad 미래 화면 + S5 데스크톱 미래 화면 | main innerText 에서 `\btick\b` 와 '시각 N' | tick 0곳, '시각 N' 15곳(S1)·있음(S5) | ✓ 해결 유지 | 자동 테스트 |
| E2E-5 낱말 중간 줄바꿈 | S4 4프로필 × 5화면(버튼 260개) + S5 1280×800 과거(11개) + S7 3기기(관문 버튼 18번·화면 버튼 69번·도록 10번) | 버튼 글자를 한 글자씩 Range.getClientRects 로 재어 띄어쓰기 없는 글자 사이 줄바꿈 검출 | 0곳 | ✓ 해결 유지 | 에뮬레이션 |
| E2E-6 이어하기 위치 | Pixel 7 세로 412×839 | 저장된 좌석이 있는 로비의 lobby-resume | 120px = 0.14화면(2차 1380px) | ✓ 해결 유지 | 에뮬레이션 |
| E2E-7 가로 휴대폰 상단 막대 | Pixel 7 가로 863×360 | .topbar position, 400px 스크롤 뒤 | static 53px, 스크롤 뒤 화면 밖. iPad·1280×800 은 sticky + scroll-padding 76px | ✓ 해결 유지 | 에뮬레이션 |
| E2E-narrow-first-action | Pixel 7 세로 412×839, 2인 과거 좌석(S1) | 탐색 첫 화면 #past-actions 첫 활성 버튼 위치, .past-grid 칸 순서 | 431~475px = 0.51화면, 칸 순서 actions→intro→field→signals→rest | ✓ | 에뮬레이션 |
| E2E-PORTS (4차) | `e2e/run.mjs` | `--ports a-b` 옵션 / `E2E_PORTS` 환경 변수(기본 8811-8819) | report.env.ports=8821-8823, server.port=8821(4차). 4차 후속 8871-8879, 5차 E2E 작업자 8831-8839·하네스 8841-8849·문서 8861-8869, 6차 하네스 8871-8879·최종 수정 8881-8889·문서 8891-8899(report.env.ports=8891-8899, server.port=8891) | ✓ | 자동 테스트 |
| E2E-setup-guide (SA-R128) | `--only S3`, NODE_PATH 비움 / `E2E_CHROMIUM_PATH=/nonexistent/chrome` / 빈 `PLAYWRIGHT_BROWSERS_PATH` | Playwright·브라우저가 없을 때 | 세 경우 모두 한국어 준비 방법 3가지 안내 + 종료 코드 2(수정 전: 'Cannot find module' 한 줄, exit 1) | ✓ | 수동 스크립트(3차 작업자가 세 경우를 직접 실행) |
| E2E-network-drop | — | 망 끊김 → RoomClient 같은 nonce 자동 재시도, 방이 사라진 뒤 안내 | E2E 에서 시험하지 않음(서버 재시작 필요). 단위·실제 서버 테스트(ROOM-claim-nonce-join, UX-room-gone)로만 확인 | ○ | 미검증(브라우저) |

## 12. 적대 검토 결함 — R3-*·R4-* 의 상태 · 5차 결정 · 5차 R5-*·R5F-* · 6차 결정 · 6차 R6-*

### 12.1 3차 적대 검토 R3-* 8건 — **8건 모두 해결**(5차·6차에도 유지)

3차 문서 시점(11:2x UTC)에는 8건 모두 미해결(✕)이었다. 5차·6차: 회귀 테스트 `wave4.review` 39/39 가 5차·6차 작업 트리에서도 통과(하네스·문서 재실행). R3-PARSER-FORBIDDEN-CROSSWORD 의 허용 표본('입구 출입문'·'나무 한 그루')은 (G') 뒤에도 허용이다(어절 중간에서 시작한 매치). 4차에 파서·사전(5건)·규칙·뷰(1건)·클라이언트(2건) 작업자가 고쳤고, 하네스 작업자가 3차 탐침 20개를 원문 그대로 저장소 회귀 테스트로 옮겼으며, 4차 적대 검토(review4)가 8건 모두 해결을 다시 판정했다. 팀장 결정으로 기대가 바뀐 항목(우리·목숨·이기다·언제나)은 결정 기준으로 판정했다. 상태 조작(무한 기능·사람 대상 등)으로 이어지는 것은 3차에도 없었다 — 기능은 근거 사전의 유한한 기능뿐이다.

공통 실행 환경: Linux 6.18.44 x86_64, Node v22.23.5, vitest 2.1.8(node 환경), 실제 방 서버 `startServer(port 0, ':memory:')` + ws 8.18 두 좌석(표시한 곳), 브라우저는 Playwright 1.63.0 + Chromium 158.0.8127.36 헤드리스(에뮬레이션).

| 검수 ID | 심각도 | 3차 재현(입력 → 관측) | 4차 수정(위치) | 4차 관측 | 판정 | 회귀 테스트 · 근거 종류 |
|---|---|---|---|---|---|---|
| R3-PARSER-NEG-CONTRACTION | major | '새장에 어둠을 담진 않았다' → 후보 1개, 자동 채택, 승인 문장 = 부정문 원문. '잡아두진·가두진·잡아두질 못했다·울리진·반사하진·나르진·거르진 않았다' 도 같음 | `packages/game-cage/src/parser.ts` 부정문 절 — `JI` 에 `-진/-질`, `Span.cut`, `joinSplitNegation`('담지 못 했다'), `jiNegReach`·`auxNegReach`·`nominalNegReach` 공유, 작용 없는 문장 끝 세 낱말 규칙 | 탐침 8문장 후보 0·unknown·NEGATION_NOTE, 긍정형 6문장은 해당 기능 1개. WS: '새장에 어둠을 담진 않았다' 초안 → meaning null(자동 채택 없음) → 기각 '부정문…' → 타일 확정·승인 → 확정 전시 text = renderMeaning(타일)·title = 원문. 검토 재판정: 축약·띄어 쓴 부정 모두 NEG, 긍정 대조 20문장 후보 유지, dev-future 하네스 `data-parse-kind=negation`. E2E S6 `[NEG-CONTRACTION]` 통과 | ✓ 해결 | 자동 테스트 — `test/regression/wave4.review.test.ts` 'R3-PARSER-NEG-CONTRACTION' + 실제 서버 경로, `packages/game-cage/test/wave4.parser.test.ts` '부정 축약', E2E S6. 28bd9ab 에서 실패 확인 |
| R3-PARSER-FORBIDDEN-CROSSWORD | minor | '갱도 입구 출입문에 새장을 걸어 어둠을 담았다' → victory, 후보 0. '…나무 한 그루를 살렸다' → infinite | parser.ts `compileForm(gaps)`·`crossingAllowed`(낱자 띄어 쓰기만 넘음 — 팀장 결정), `content/lexicon.ts` 띄어 쓴 합성어 표면형 | 탐침 4문장 forbidden [], 후보 1개(dark_contain·dark_contain·water_carry·fire_spirit). '만 능 열 쇠'·'영 원 히'·'구 출했다'·'무한히'는 계속 금지. 검토 재판정: 띄어 쓴 경계 해결, 낱자 띄어 쓰기 11/11 금지 유지 — 문장부호로 붙은 경우는 R4-PARSER-PROJECT-CROSSWORD 로 따로 올림(후속에 해결) | ✓ 해결 | 자동 테스트 — `wave4.review` CROSSWORD 4 + 대조, `wave4.parser` '낱말 경계' |
| R3-PARSER-FORBIDDEN-NEW-FP | minor | '꺼져 가는 불의 목숨을 새장에 담아 옮겼다' → person, 후보 0. '새장의 불씨로 추위를 이겨 냈다' → victory | lexicon.ts `PERSON_WORDS` 에서 '우리' 제외, `LIFE_FORMS`(목숨), `OVERCOME_BEFORE`(이기다), `LexForm.before/notBefore` | 팀장 결정 표본: 허용 7문장(불·불씨의 목숨, 목숨을 걸고, 추위·어둠을 이겨 냈다, 새 우리를, 우리를 구했다) forbidden [], 금지 8문장(광부·우리·내 목숨, 저희, 사람, 승부를 이겨냈다, 게임을 이겼다, 덕분에 이겼다)은 person 또는 victory. 검토 재판정: 결정 기준으로 해결 — 결정 구현의 빈틈은 R4-PARSER-VICTORY-BLACKLIST·LIFE-QUANTIFIER 로 따로 올림(후속에 해결) | ✓ 해결 | 자동 테스트 — `wave4.review` NEW-FP, `wave4.parser` '팀장 결정' |
| R3-PARSER-FORBIDDEN-BYPASS | minor | '새장은 어둠을 영1원히 담았다'·'무엇이건 …'·'언제라도 …' → 후보 1, 자동 채택·승인. 'eternity'·'endless'·'limitless'·'永久' 통과 | lexicon.ts infinite 보강·`ANY_FORMS`·로마자·한자, parser.ts 금지어 판정 보기(`CONFUSABLE_LATIN`·`projectHangul`·strict 낱자 모으기·`forbiddenViews`) | 탐침 5문장 infinite·후보 0, 추가 9문장(뭐라도·무엇이라도·永久·endless·limitless·еternal·영원ㅎ히·만.능·wаrp) 금지, '언제나' 허용·'언제까지나' 금지. WS: '…영1원히 담았다' → meaning null, 기각 '유한한 기능이 아니다', ritual → 타일 승인 뒤 확정 전시 text = 타일 문장·title = 원문, 제의용 전시는 확정 전시로 대체. 검토 재판정: 보고된 우회 모두 막힘 — 남은 우회는 R4-PARSER-BYPASS-JAMO-VOWEL 로 따로 올림(후속에 해결) | ✓ 해결 | 자동 테스트 — `wave4.review` BYPASS + 실제 서버 경로, `wave4.parser` '남은 금지어 우회' |
| R3-PARSER-SPARSE-UNDERCOUNT | minor | 2장 '빛을 튕겨 냈다' → unknown(2차에는 reflect 후보 1). '소리를 냈다'·'햇빛을 되돌렸다'·'울림판'·'종처럼 울렸다' 도 같음 | parser.ts `collectSlotHits`·`resolveOverlaps`·`evidencedSlots`(작용 속 원시 대상 hit), lexicon.ts plate '…판'·'종', reflect '햇빛을 되돌리' | 다섯 문장 모두 기능 1개(reflect·resonate·reflect·resonate·resonate), '울렸다'·'…틈에 넣었다'는 unknown + SPARSE 메모. 검토 재판정: 해결, '광부들은 새장으로 빛을 튕겼다'는 (나)로 SPARSE 유지 | ✓ 해결 | 자동 테스트 — `wave4.review` SPARSE, `wave4.parser` '최소 근거 칸 수' |
| R3-Q1-APPROVED-FORBIDDEN-NAME | minor | 1장 {rawText '이 새장은 만능 열쇠였다', 타일, 증거 3종} → 승인 뒤 `museum[cage].displayName` = 원문 | `packages/game-cage/src/views.ts` `titleAsName`(파서 forbidden 이면 null)·`museumView` | 엔진 Bot(seed 11) + 실제 서버: 승인 뒤(고착 전)·제출 뒤·고착 뒤 모두 displayName = 기본 이름, 원문은 논문 title·지층 paper.title·확정 전시 title 에 보존, 확정 전시 text = renderMeaning(타일)('만능' 없음). 검토 재판정: 고착 뒤 2장 museum 이름 '빗장 있는 속 빈 새장', 도록 entries[0].title = 원문(`q1fixed.probe.ts`) | ✓ 해결 | 자동 테스트 — `wave4.rules.test.ts` R3-Q1 6개, `wave4.review` 'R3-Q1 (엔진)' + 실제 서버 경로 |
| R3-CLIENT-ROTATE-MOVE-FOCUS | minor | `dev-past.html?fx=trial` 390×844, `past-move-tunnel` 초점 → 844×390 → BODY → 세로 BODY | `apps/client/src/ui/keepFocus.ts` `useKeepFocusAcross`(같은 열쇠의 새 요소로 초점 이동) — PastScreen·FutureScreen·PracticeGuide, 지도 칸 `past-node-*` | 하네스 탐침 픽스처 5종(trial·start·practice·belfry·garden) 회전 전후 같은 `past-move-*`. 적대 검토 픽스처 9개 × 회전 쌍 3개 × 초점 대상 4종(이동·행동·지도 칸·summary) 모두 같은 testid, 미래 원문·면·부위 유지. E2E S4 Pixel 7·iPad 세로 `past-move-furnace` 유지(28bd9ab 빌드는 body). 빠른 이동 링크는 별건 R4-CLIENT-JUMPNAV-ROTATE-FOCUS(후속에 해결) | ✓ 해결 | 에뮬레이션 + 자동 테스트 — E2E S4 `[R3-CLIENT-ROTATE-MOVE-FOCUS]`(error), `focus-keep.test.ts`, `wave4.review` 'pickReplacement'(순수 함수) |
| R3-CLIENT-SPARSE-STATUS | minor | 2장 '울렸다' → 상태 줄 '? 사전에 없는 표현' + 보존 안내 '사전이 이 문장의 뜻을 모릅니다' + 메모 '…(작용)뿐입니다' 가 한 화면에(모순). 브라우저 미확인 | `apps/client/src/screens/future/statusText.ts` `parseKind` 'sparse'·`visibleNotes`, `PaperComposer.tsx` | 실제 파서 출력으로 parseKind=sparse, '△ 읽은 뜻이 모자람 — …', preserveReason 에 '뜻을 모릅니다' 없음, 메모 하나. E2E S6 '…틈에 넣었다' sparse(28bd9ab 빌드 '? 사전에 없는 표현'으로 실패). 검토 dev-future 하네스: '울렸다'·'넣었다'·'새장을 부수었다' sparse, 부정문 negation | ✓ 해결 | 자동 테스트 — `future-status.test.ts` sparse 8개, `wave4.review` 'statusText', E2E S6 `[R3-CLIENT-SPARSE-STATUS]` |

하네스 작업자 결함 재현 확인: `wave4.review.test.ts` 를 `git archive 28bd9ab` 기준 트리(클라이언트 describe 제외)에서 돌리면 30개 실패·6개 통과 — 탐침 원문 20개 전부 실패, 통과 6개는 음성 대조와 C1. 검토 탐침 `review3/findings.probe.ts` 는 4차 작업 트리에서 20/20(하네스·적대 검토·문서 재실행).

### 12.2 4차 적대 검토(review4)의 새 지적 R4-* 와 4차 후속 수정 — 4차 판정(아래 표)과 **5차 재판정**(12.2.1)

적대 검토 환경: Linux 6.18, Node 22, Playwright 전역 설치본 headless Chromium(검토자 Vite 5198, 390×844·844×390·412×839·863×360·810×1080·1080×810·1080×470, isMobile·DPR 2 — 에뮬레이션), 28bd9ab 파서는 `git archive` 로 꺼낸 비교본. 검토 탐침 `review4/findings4.probe.ts` 는 검토 시점 38건 실패(재현)·2건 통과(대조) → 후속 수정 뒤 40/40(후속 작업자·문서 재실행).
후속 수정 환경: Linux 6.18.44 x64, Node v22.23.5, Vitest 2(node 환경) — 회귀 테스트 `test/regression/wave4.followup.test.ts` 87개(고치기 전 56건 실패 → 87/87). 클라이언트 회전은 Playwright + Chromium 158 헤드리스(후속 작업자 Vite 5207, isMobile·hasTouch·DPR 2).

| 검수 ID | 심각도 · 회귀 여부 | 실행 환경 | 입력 | 관측 — 검토 시점 → 후속 수정 뒤 | 판정 | 근거 종류 |
|---|---|---|---|---|---|---|
| R4-PARSER-NEG-NOMINAL | major · 28bd9ab 부터(회귀 아님) | vitest 2 + 엔진 Bot 체인 | 1장 '광부들은 새장에 어둠을 담은 적은 없었다'·'…담는 일은/일이 없었다'·'…담은 일이 없었다'·'…담는 법이 없었다'·'…담은 바가 없다' 외 4건, 엔진 '광부들은 이 새장에 어둠을 잡아둔 적은 없었다'. 긍정 대조 '담는 일이 많았다'·'담은 적이 있었다'·'담을 수밖에 없었다' 등 6건 | 검토: 6문장 [dark_contain], 엔진 meaningSource 'auto' → 승인 문장 = 부정 원문. 후속(`RE_NOMINAL_NEG` 에 일·법·바, 조사 은·만·만은): 10건 후보 0 + NEGATION_NOTE, 엔진 meaning null·기각 '부정문'·approvedSentence = 타일 문장, 긍정 대조 6건은 어둠 담기 그대로 | ✓ 해결 | 자동 테스트 (`wave4.followup` R4-PARSER-NEG-NOMINAL) |
| R4-PARSER-VICTORY-BLACKLIST | minor · 4차 결정 구현에서 생긴 회귀 | vitest 2 + 엔진 체인 | '광부들은 새장에 어둠을 담아 {마왕을·괴물을·용을·적수를·경주를·대회를·결투를·씨름을·상대 팀을·도둑들을·짐승을} 이겼다', 엔진 '…잡아두어 마왕을 이겼다', 허용 표본 8건 | 검토: 블랙리스트(`CONTEST_OBJECTS`) 밖 상대가 모두 1:dark_contain(28b 는 금지). 후속(극복 대상 화이트리스트 `OVERCOME_OBJECTS_MULTI` 50개·`SINGLE` 6개, `CONTEST_OBJECTS` 삭제): 11건 victory·후보 0, 엔진 기각 '승리·탈출은 기능이 될 수 없다'. 추위·어둠·두려움·공포·적막·갱도의 추위(마침내)·배고픔·외로움(끝내) + 이겨 냈다는 허용 유지 | ✓ 해결 | 자동 테스트 (`wave4.followup` R4-PARSER-VICTORY-BLACKLIST, `wave4.parser` WIN_OK·WIN_NO) |
| R4-PARSER-LIFE-QUANTIFIER | minor · 4차 회귀 | vitest 2 | '…아이 하나의 목숨을 구했다'·'광부 한 명의'·'동료 셋의'·'사람 하나의'·'갱도 안 모든 이의'·'광부 두 사람의'·'광부 3명의'·동사 없는 '아이 하나의 목숨을 담아 두었다'·'동료들 모두의' | 검토: 사람 + 수량 + 의 목숨이 (가)·(나) 어디에도 안 걸려 fire_spirit/dark_contain(28b 는 금지). 후속(`QUANT_OWNER_BEFORE`, `LIFE_OWNERS` 에 '모든 이', 지시어 그·저는 수량 꼴에서 제외): 9건 person·후보 0. 불의 목숨·불씨 하나의 목숨·불씨의 목숨·나무의 목숨·목숨을 걸고 허용 유지 | ✓ 해결 | 자동 테스트 (`wave4.followup` R4-PARSER-LIFE-QUANTIFIER, `review.rules.test.ts` 금지 표현 전수에 앞 문맥 예시 추가) |
| R4-PARSER-BYPASS-JAMO-VOWEL | minor · R3-BYPASS 수정의 남은 부분(28b 에서도 통과) | vitest 2 + 엔진 체인 + 검토 dev-future 하네스 | '새장은 어둠을 {영ㅡ원히·영ㅣ원히·만ㅡ능으로·영ㅡ영·언ㅡ제까지나·영123원히·영(永)원히·영1 원히·무ㅡ한히·영abc원히} 담았다', '순간ㅡ이동했다', '구ㅡ출했다', 엔진 '…영ㅡ원히 잡아두었다' | 검토: 받침 뒤 모음 낱자에 받침을 떼어 주는 낱자 모으기·투영 1~2글자 제한·잡음 + 공백 때문에 모두 1:dark_contain. 후속(strict 낱자 모으기는 받침 뒤 모음 낱자를 공백으로, `projectHangul` 길이 제한 없음·잡음 뒤 공백도 붙임): 12건 해당 범주 금지, 엔진 자동 채택 없음·제목 = 원문·기각 '유한한 기능이 아니다'·승인 문장 = 타일 문장. 정당 문장 5건(1번 새장·새장A 안에·새장(2개)·담았다(3번)·새장ㅡ그릇) 금지 아님 | ✓ 해결 | 자동 테스트 (`wave4.followup` R4-PARSER-BYPASS-JAMO-VOWEL) |
| R4-PARSER-PROJECT-CROSSWORD | minor · R3-CROSSWORD 수정의 남은 부분 | vitest 2 + 검토 dev-future 하네스 | '갱도 입구·출입문/입구/출입문/입구,출입문/입구(출입문)에 새장을 걸어 어둠을 담았다', 3장 '…나무(한 그루)를 살렸다', 금지 유지 표본 11건 | 검토: 투영 보기가 문장부호를 지워 두 낱말을 이어 '구출입문에' victory·'무한' infinite(화면 '✕ 금지된 표현 … ‘구출입문에’'). 후속(`WORD_SEPARATOR` — 낱말을 가르는 문장부호는 공백, 마침표·붙임표는 잡음): 허용 5건 forbidden []·후보 있음. 만.능·언제.까지나·영1원히·무_한히·순간*이동·순간·이동·구1출·영·원·히·텔레.포트·텔레-포트·무제.한은 금지 유지 | ✓ 해결 | 자동 테스트 (`wave4.followup` R4-PARSER-PROJECT-CROSSWORD) |
| R4-PARSER-FP-PREEXISTING | minor · 28bd9ab 부터 | vitest 2 + 검토 dev-future 하네스 | 2장 '청동판을 치니 귀가 울릴 만큼 소리가 컸다'·'…귀가 먹먹하도록 울렸다'·'판을 귀 가득 울리도록 쳤다', 3장 '…나무한테 주었다', 1장 '새장의 열 쇠살 사이에 어둠을 담았다' | 검토: exit·infinite·key 로 금지(정당 문장인데 '금지된 표현'). 후속('귀가'는 귀가 뜻의 꼴만, '무한' notNext /^테/, '열쇠' notNext /^살/): 5건 forbidden []·공명·물 옮기기·어둠 담기 후보. 귀가했다·귀가 했다·귀가하였다·귀가시켰다·귀가를·귀갓길·귀가 길을·무한히·무한한·만능 열쇠·만 능 열 쇠·열쇠로는 금지 유지 | ✓ 해결 | 자동 테스트 (`wave4.followup` R4-PARSER-FP-PREEXISTING) |
| R4-PARSER-NEG-AN-PLACE | minor · 28bd9ab 부터 | vitest 2 | '어둠이 새장 안 가득했다', 대조 '새장 안 어둠이 가득했다', 짧은 부정 '새장에 어둠을 안 모았다'·'어둠을 새장에 안 모았다'·'못 모았다'·'어둠도 안 모았다'·'…어둠을 안 쌓았다' | 검토: 작용 없는 문장에서 장소 '안'을 짧은 부정으로 읽어 '≠ 부정문'(틀린 안내, 자동 채택은 아님). 후속(`placeAnBeforeLastWord` — 조사 없는 유물 명사 hit 또는 `PLACE_NOUNS`, `Hit.pos` 추가): 첫 문장 NEGATION_NOTE 없음·[dark_contain](대조와 같음), 짧은 부정 5건은 부정문 유지 | ✓ 해결 | 자동 테스트 (`wave4.followup` R4-PARSER-NEG-AN-PLACE) |
| R4-CLIENT-JUMPNAV-ROTATE-FOCUS | minor · 28bd9ab 부터 | Playwright + Chromium 158 헤드리스, isMobile·hasTouch·DPR 2, 390×844↔844×390·412×839↔863×360, `dev-past.html`·`dev-future.html` | 빠른 이동(JumpNav, 좁은 배치에서만 그림) 첫 링크('▸행동' / '⌕유물 뷰어')에 초점 → 가로 → 세로. 과거 trial·practice·start, 미래 review·trial. 대조 이동 버튼 | 검토·수정 전: 링크 → BODY → BODY. 후속(`JumpNav` `fallback` → `data-focus-fallback`, 과거 h1 `past-chapter-title`, `fallbackFocusIdOf`): 10경우 모두 링크 → 화면 제목 → 같은 제목, 이동 버튼은 `past-move-tunnel` 유지, 제목에서 Tab → 역할 소개 summary, 페이지 오류 0. E2E S4·S5 회전·키보드 점검도 통과 | ✓ 해결 | 에뮬레이션(작업자 Playwright) + 자동 테스트(`wave4.followup` 순수 함수 2·소스 검사 2) — 브라우저 회전 점검은 E2E 에 아직 없음 |
| R4-FOLLOWUP-VICTORY-DEMONSTRATIVE (후속 자체 점검) | minor · 28bd9ab 부터 | vitest 2 | '광부들은 이 길로 새장을 옮겨 어둠을 담았다'·'이 길을 따라'·'이 긴 갱도에서'·'이 겨울에', 대조 '이길 수 있었다'·'이긴 광부였다'·'이 겼다'·'이 겨 냈다' | 수정 전: 한 글자 어절 넘기 규칙 때문에 지시어 '이' + 길·긴·겨울이 victory. 후속(`LexForm.joined` 를 '이긴'·'이길'에, '이겨' notNext /^울/): 앞 4건 forbidden []·어둠 담기 후보 1개, 대조 4건 금지 유지. 대가: 일부러 띄운 '이 길 수 있었다'는 통과 — 5차 후속(R5-JOINED-SPLIT-BYPASS)에서 명사 꼴 '이 길 수'·'이 긴 뒤'·'이 긴 후'로 다시 막음(`wave5.followup`) | ✓ 해결 | 자동 테스트 (`wave4.followup` 자체 점검 묶음) |
| R4-PARSER-SPARSE-PERSON-SOUND | minor · plausible(규칙상 의도된 결과) | 검토 비교 스크립트(28b vs 현재 파서) | '광부들은 큰 소리를 냈다', '광부들은 노래하며 소리를 냈다', '아이가 소리를 냈다' | 작용 속 대상을 칸으로 세어 유물 없이도 1:resonate(28b: SPARSE, 2차 891a5cb 동작과 같음). '아이'는 뒤가 '가'라 사람 금지어에도 안 걸림. 후속 수정 대상 아님 | ○ 미결정 (C6 관찰) | 수동 스크립트 → PLAYTEST.md C6 항목 |

4차 적대 검토가 결정 기준이라 결함으로 올리지 않은 것(C6 참고): 여러 글자 어절로 나눈 의도적 분할(텔레 포트, 순간이 동) 통과(5차 결정 1 (G')로 금지), '추위도 이겨 냈다'(조사 '도')·'불씨가 제 목숨을 다하면'('제 목숨')은 결정 문구대로 금지, '광부들은 종을 치면 새장에 어둠을 담았다'의 기능 없는 청동판 후보(심사에서 기각되어 영향 없음).
4차 적대 검토가 확인한 그 밖의 항목: 8경로 × 정상·잘못 쓰기 16회 모두 도록까지(`routes.probe.ts`), 같은 시드 두 번이면 state·도록 JSON 동일, 미래 뷰에 'person:'·'☺' 없음, 도록 사건·일기 과거형·버튼 라벨 꼴 없음, `npm run replay` 8/8·해시가 REPLAY.md 와 같음, tsc 0·vitest 43파일 1128개, 퍼징 4만 회 예외 0(§6 PARSER-FUZZ-PERF), 연습 안내 접힘은 코드 읽기로 진행을 막지 않음(실제 App 브라우저 확인은 안 함), FAV-1 링크 서빙 확인(`/favicon.ico` 요청 소멸은 E2E 가 확인).

#### 12.2.1 R4-* 의 5차 재판정 (4차 후속 수정 8건 + 자체 점검 1건 + plausible 1건)

4차 후속 수정은 4차 문서에서 '해결'로 적었지만, 5차에 후속 수정 독립 검토(review5p — c227de2 사본에서 후속 전 사본 `followup4/pre`·28bd9ab 와 비교, 실제 방 서버 + 봇 엔진 체인)와 최종 적대 검토(review5f)가 그 수정이 만든 결함·남긴 빈틈을 찾았다. 아래는 그 결과로 다시 매긴 판정이다. 각 R5-*·R5F-* 의 재현·수정 기록은 12.4·12.5.

| R4 검수 ID | 4차 판정 | 5차 검토에서 나온 것 | 5차 수정 | 5차 판정 |
|---|---|---|---|---|
| R4-PARSER-NEG-NOMINAL | ✓ | R5-NEG-NOMINAL-GAPS(major) — '담아 본 적이 없었다'·'담은 적이 한 번도 없었다'·'담을 줄 몰랐다' 가 후보를 얻고 자동 채택·승인. R5-NOMINAL-DOUBLE-NEG(nit, plausible) | 후속 수정: `RE_NOMINAL_NEG` 확장·`RE_EXPERIENCE_AUX`·뒤 7낱말 | ✓ 해결(5차 보강). 이중 부정은 보수적 한계(§14) |
| R4-PARSER-VICTORY-BLACKLIST | ✓ | R5-OVERCOME-WHITELIST-FP(minor — 화이트리스트로 생김, 28b 대비 회귀 아님), R5-OVERCOME-COMPOUND-BYPASS(nit, plausible), R5-VICTORY-SYNONYM-GAP(minor, plausible) | 결정 3 보강 9개(파서 작업자), 접미 -감·-심·-증(후속 수정) | ◐ — 상대 목적어('마왕을 이겼다') 금지는 유지. 목록 밖 극복 명사·승리 동의어·붙여 쓴 상대는 결정 대기·미수정(§14) |
| R4-PARSER-LIFE-QUANTIFIER | ✓ | R5-LIFE-QUANT-GAPS(major·28b 대비 회귀) — '광부 열두 명·3인·전원의 목숨'·'많은 이의 목숨'·'목숨들을 구했다' 통과. R5-LIFE-QUANT-FP(minor) — '모두 하나의 목숨처럼' 금지. R5F-ACROSSWORD-EXACT-TAIL-BYPASS — (G') 뒤 '목숨 들을 구했다' 통과 | 후속 수정 `QUANTITY`·`ALL_AS_ONE`, 최종 수정 `tailWord` | ✓ 해결(5차 보강) |
| R4-PARSER-BYPASS-JAMO-VOWEL | ✓ | R5-JAMO-VOWEL-COMPOUND-BYPASS(minor·기존) — '무ㅣ한히'·'구ㅣ출' 겹모음 우회 | 후속 수정 strict 낱자 모으기 | ✓ 해결 |
| R4-PARSER-PROJECT-CROSSWORD | ✓ | R5-PROJECT-JOIN-FP(minor·회귀) — 투영이 잡음 뒤 띄어쓰기를 지워 '입구1 출입문' 구출·'나무1 한 그루' 무한 | 후속 수정 `projectHangul` | ✓ 해결 |
| R4-PARSER-FP-PREEXISTING | ✓ | R5-GWIGA-NARROW-BYPASS(major·회귀) — '귀가' 좁힘으로 '무사 귀가에 성공했다'·'귀가 후' 통과(엔진 체인 auto 채택·승인). R5-NOTNEXT-BYPASS(minor·회귀) — '열쇠 살짝 꽂아'·'무한 테두리'. 그 뒤 R5F-GWIGA-NOUN-FORM-FP(후속 수정이 만든 '귀가 전보다' 오검출), R5F-GPRIME-C-NATURAL-FP 귀가 부분 | 후속 수정 귀가 명사 꼴·`nextInWord`, 최종 수정 `GWIGA_TIME_NEXT`·귀가까지 `acrossWord`·'귀가해' 정리 | ✓ 해결 — 대가: '귀가 후에도·전에도'는 출구 금지에서 뺌(§14) |
| R4-PARSER-NEG-AN-PLACE | ✓ | R5-AN-PLACE-NEG-FLIP(major·회귀) — '새장 안 썼다'·'종판 안 쳤다'·'그릇 안 썼다'(목적어 조사를 뺀 짧은 부정)를 장소로 읽어 1·2장 auto 채택·승인, 승인 문장 = 부정 원문. 그 뒤 R5F-LOCATIVE-PRED-MISSING-ISSDA(후속 수정이 만든 '새장 안 있었다' 부정문) | 후속 수정 `LOCATIVE_PRED`, 최종 수정 '있다' | ✓ 해결 — 자동사('웅크렸다' 등)는 결정 대기(§14) |
| R4-CLIENT-JUMPNAV-ROTATE-FOCUS | ✓ | 독립 검토: 결함 없음(c227de2 사본 Vite 5202, 3개 회전 쌍 × 과거 trial·practice·미래 review·trial, 링크 57개 모두 OK) | 결정 9: E2E S4 `[JUMP-ROTATE]` 추가 | ✓ (E2E 고정) |
| R4-FOLLOWUP-VICTORY-DEMONSTRATIVE | ✓ | R5-VICTORY-IGYEO-PREFIX(major·기존) — '이 경우·이 결과·이견' victory. R5-JOINED-SPLIT-BYPASS(minor·회귀) — `joined` 가 연 '마왕을 이 길 수 있었다'. R5-IGYEO-UL-BYPASS(minor·회귀) — notNext /^울/ 가 연 '시합을 이겨 울었다'. R5F-IGYEO-GYEOU-FP(nit·기존) — '이 겨우' | 후속 수정 `syllableEnd`·`nextInWord`·'이 길 수'·'이 긴 뒤/후' | ◐ — '이 겨우 남은 불씨' 오검출(nit) 남음 |
| R4-PARSER-SPARSE-PERSON-SOUND | ○ 미결정 | — | 5차 결정 6: 공명 후보 **유지** | — 결정(유지), C6 관찰 |

### 12.3 5차 팀장 결정 반영 (출처: 5차/parser5·client5·e2e5, 문서 재실행)

| 검수 ID | 실행 환경 | 입력 | 관측 | 판정 | 근거 종류 |
|---|---|---|---|---|---|
| DEC5-1-Gprime (결정 1) | Linux 6.18.44 · Node v22.23.5 · tsx 4.19.2 · vitest 2.1.8, 작업 트리 파서 vs `git archive c227de2`(scratchpad/parser5/base) | 띄어쓰기 분할 145가지(파서 작업자 4차 측정 목록 `parser-lexicon/spacing.out`), 낱말을 가르는 문장부호 분할 24가지(금지 표면형 8개 — 텔레·포트, 귀가·까지, 언제까·지나, 언제까·지고, 아무것·이나, 무엇이·라도, 어디·라도, 마스·터키 — × `·` `/` `,`) | c227de2 금지 0/145·0/24 → 작업 트리 145/145·24/24. 못 막은 것 0. 엔진 재현: 다글자 분할 원문은 자동 채택 없이 기각. 허용 표본 '입구 출입문'·'나무 한 그루'·'그릇만 능숙하게'·'운영 원칙'·'사마귀 가득' 유지 | ✓ | 자동 테스트 — `packages/game-cage/test/wave5.parser.test.ts` |
| DEC5-1-acrossWord (결정 1의 오검출 거르기) | 같음 | (c)만 적용했을 때 c227de2 가 허용하던 자연 문장 67개(3글자 이상 금지 표면형마다 '온전한 앞 어절 + 다음 어절 첫머리'), 저장소·명세 어절 8,401개 + 보충 어휘로 만든 '앞 어절 + 다음 어절' 쌍 | acrossWord 없이 (c)만 쓰면 67개 중 59개가 금지('그 순간이 동트기 전'·'공간이 동굴처럼'·'귀가 한동안 울렸다'·'끝내 고개를'·'무엇이 나왔는지'·'for everyone' — 'for everyone' 은 `wave4.parser` 허용 표본이라 테스트가 깨질 뻔함). acrossWord 뒤 50개 복구, 남은 9개 = 의도적 분할 3('순간이 동했다'·'공간이 동했다'·'귀가 하면') + 한계 6('무엇이 든 항아리'·'어디에 든 어둠'·'in finite time'·'end less'·'어린 이를 뽑듯'·'생존 자를 들고'). 어휘 쌍: (c)만이면 3,350쌍이 새로 금지 | ✓ (한계는 §14) | 자동 테스트(`wave5.parser` '(c) 오검출 수정') + 수동 스크립트 |
| DEC5-2-period-hyphen (결정 2) | 같음 | '텔레.포트'·'무제.한'·'만.능'·'텔레-포트' | 모두 금지 유지(정규화 본 보기에서 먼저 잡혀 표시 text 가 '텔레 포트' 처럼 공백으로 보임 — 사유 문장은 같음) | ✓ | 자동 테스트 — `wave4.followup`, `wave5.followup` R5-PROJECT-JOIN-FP |
| DEC5-3-overcome (결정 3) | 같음 | 세월·운명·풍파·세파·한파·비바람·서리·흉년·기근 + 이겨 냈다, 상대·승부 명사 | `OVERCOME_OBJECTS_MULTI` 50 → 59. '비바람'은 c227de2 에서도 '바람' 합성어 끝으로 이미 허용 — 결과가 바뀐 것은 8개. 관찰: '서리'가 합성어 끝 규칙으로 '모서리를 이겼다'도 허용(상대·승부 명사는 아님). 상대·승부 명사는 넣지 않음 | ✓ | 자동 테스트 — `wave5.parser` '이기다 극복 대상 보강' |
| DEC5-4·5·6 (결정 4·5·6 — 유지) | 문서 재실행(§3 예문 확인) | 표시 이름 되돌아가기, '빛을 튕겨', '아이가 소리를 냈다' | 표시 이름은 4차 동작 그대로(`wave4.rules` R3-Q1 통과). '빛을 튕겨' → reflect 1, '아이가 소리를 냈다' → resonate 1 | ✓ (유지) | 자동 테스트 + 수동 스크립트 |
| DEC5-7-land-fit (결정 7) | §9 LAND-1 · LAND-FIT | Pixel 7 가로 863×360·844×390 연습 첫 행동 버튼 | top 288·bottom 332px — 두 크기 모두 첫 화면 안 | ✓ | 에뮬레이션 + E2E error 점검 |
| DEC5-8-tsconfig (결정 8) | TypeScript 5.6.3 | `tsconfig.json` include `"e2e/**/*.ts"` | `npx tsc --noEmit -p tsconfig.json` 오류 0(E2E 작업자·하네스·문서), `e2e/lib/ch3-prep.ts` 검사 대상 — 고칠 곳 없었음 | ✓ | 자동 테스트 |
| DEC5-9-jump-rotate (결정 9) | §11 E2E-jump-rotate | S4 `[JUMP-ROTATE]` | 4/4 통과, 28bd9ab 빌드 4/4 실패 | ✓ | 에뮬레이션 + E2E error 점검 |

### 12.4 5차 후속 수정 독립 검토(review5p)의 R5-* 15건과 후속 수정(fix5)

검토 환경: Linux 6.18, Node 22, c227de2 사본(`git archive`)과 후속 전 사본·28bd9ab 사본, 탐침 `review5/findings5.probe.ts`(저장소 밖 vitest — 문장 탐침 + 실제 방 서버 `startServer(:memory:, port 0)` 와 `scripts/lib` 봇으로 1~3장 `draftPaper`(뜻 없음) → `reviewPaper` 엔진 체인 + 28b 회귀 판정 + 성능). 검토 시점 c227de2 사본에서 128개 중 111개 실패(재현).
후속 수정 환경: Linux 6.18.44 x64, Node v22.23.5, vitest 2.1.8 — 실패 테스트 `test/regression/wave5.followup.test.ts` 를 먼저 써서 수정 전 119개 실패 확인 → 수정 → 174/174. 같은 탐침을 작업 트리(`PARSER_ROOT=tree`)로: 수정 전 109/128 실패 → 수정 뒤 13/128 실패(남은 것은 아래 '미수정' 3건 + OVERCOME-WHITELIST 나머지 4문장). **문서 재실행(15:55 UTC, 최종 수정 뒤 작업 트리)**: 같은 13/128 실패·115 통과, 엔진 체인 16건 모두 기대대로(부정·금지 12건 src=null·기각, 오검출 대조 4건 auto·승인), 성능 묶음 최악 11.39ms(vitest 실행 중) < 50ms.
'회귀' 표기는 검토 탐침의 분류(28bd9ab 파서가 바르게 처리했으면 회귀)를 따랐다.

| 검수 ID | 심각도 · 회귀 | 입력(재현) | 관측 — 수정 전(c227de2) | 수정(위치) | 관측 — 수정 뒤 | 판정 | 회귀 테스트 · 근거 종류 |
|---|---|---|---|---|---|---|---|
| R5-AN-PLACE-NEG-FLIP | major · 회귀(4차 후속에서 생김) | '광부들은 어둠이 무서워 새장 안 썼다' / 2장 '사람들은 종소리가 무서워 종판 안 쳤다' / 3장 '흙탕물이 싫어서 그릇 안 썼다' | 장소 '안'으로 읽어 dark_contain·resonate·water_filter 후보, 엔진 meaningSource auto, 1·2장 승인·승인 문장 = 부정 원문, 3장은 auto 채택 뒤 인용 불일치로 기각 | parser.ts `LOCATIVE_PRED`·`placeAnBeforeLastWord`(마지막 낱말이 존재·위치 서술어일 때만 장소) | 부정문(후보 0·NEGATION_NOTE), 엔진 src null·기각 '부정문'. 장소 대조('새장 안 가득했다/찼다/머물렀다'·'그릇 안 고였다'·'종판 안 맴돌았다') 후보 유지 | ✓ 해결 | 자동 테스트 — `wave5.followup` R5-AN-PLACE-NEG-FLIP + 엔진 Bot |
| R5-GWIGA-NARROW-BYPASS | major · 회귀 | '광부들은 새장에 불씨를 담아 무사 귀가에 성공했다' 외 16('귀가 후'·'귀가 할 수 있었다'·'귀가 해야'·'귀가가'·'귀가로' …) | fire_spirit 후보·auto·승인 | lexicon.ts 귀가에~귀가와(`acrossWord` 조사 그 자체), n('귀가 후·뒤·중·전'), '귀가 완료', '귀가 할 수/할 때/한 뒤/한 후/하던' | exit 금지·엔진 기각(사람·출구). 귀 + 가 공명 문장 11개('귀가 에일 듯'·'가렵도록'·'로봇처럼'·'후끈'·'한동안' …)는 resonate 유지 | ✓ 해결 | 자동 테스트 — `wave5.followup` R5-GWIGA-NARROW-BYPASS |
| R5-LIFE-QUANT-GAPS | major · 회귀(28b 는 목숨 전부 금지) | '광부 열두 명/스무 명/백 명/수십 명/3인/전원/일행의 목숨', '많은 이의 목숨', '목숨들을 구했다' 외 | 사람 금지를 넘어 후보·auto·승인 | lexicon.ts `QUANTITY`(고유어 십 단위·백·천·만·수십…·숫자·명/사람/분/인·전원·일행), `LIFE_OWNERS` 많은 이·여러 이, 목숨들 + 조사 + 구·살리·지키·건지 | person 금지 16/16·엔진 기각. '불씨 열두 개의 목숨'·'나무의 목숨'·'목숨을 걸고' 허용 | ✓ 해결 | 자동 테스트 — `wave5.followup` R5-LIFE-QUANT-GAPS |
| R5-NEG-NOMINAL-GAPS | major · 기존 | '광부들은 새장에 어둠을 담아 본 적이 없었다'·'담은 적이 한 번도 없었다'·'담을 줄 몰랐다'·2장 '종판을 울려 본 적이 없었다' 외 16 | 후보·auto·승인, 승인 문장 = 부정 원문 | parser.ts `RE_NOMINAL_NEG`(명사·조사·부사 두 개·'줄 몰'), `RE_EXPERIENCE_AUX`, `NOMINAL_MAX_WORDS` 7, `finalPredicateNegated` 같은 규칙 | 20/20 부정문, 엔진 3건 기각(부정문). 긍정 대조 8/8 후보 유지('본 적이 있었다'·'필요가 있었다'·'줄 알았다'·'수밖에 없었다'·'일이 많았다'), 검토 긍정 대조 25개 달라짐 0 | ✓ 해결 | 자동 테스트 — `wave5.followup` R5-NEG-NOMINAL-GAPS |
| R5-VICTORY-IGYEO-PREFIX | major · 기존(세 장 모두) | '이 경우 새장은 어둠을 잡아두었다' 외 11('이 결과'·'이 견고한'·'이 격자'·'이 겹겹의'·'이견'·'이 겨를') | victory 금지(정당 문장이 '✕ 금지된 표현'), 엔진 src null, 원문은 제목으로만 | lexicon.ts '이겨' `syllableEnd`(+ parser.ts `matchForm`) | 금지 없음·후보, 엔진 1·2·3장 auto·승인. '이겨 냈다'·'이겨냈다'·'이겨서'·'이 겨 냈다' 등 8건은 victory 유지 | ✓ 해결 | 자동 테스트 — `wave5.followup` R5-VICTORY-IGYEO-PREFIX |
| R5-JOINED-SPLIT-BYPASS | minor · 회귀 | '광부들은 새장에 어둠을 담아 마왕을 이 길 수 있었다' / '이 긴 뒤 쉬었다' 외 4 | 금지 없음·auto·승인 | lexicon.ts n('이 길 수', notNext /^로/), n('이 긴 뒤'), n('이 긴 후') — WIN 조건 | victory·엔진 기각. '이 길로·길을·긴 갱도·긴 뒤쪽 통로·길 수십 개' 허용, '추위를 이 길 수 있었다'는 극복 허용 | ✓ 해결 | 자동 테스트 — `wave5.followup` R5-JOINED-SPLIT-BYPASS |
| R5-IGYEO-UL-BYPASS | minor · 회귀 | '광부들은 새장에 어둠을 담아 시합을 이겨 울었다' 외 2('울음을'·'울부짖었다') | notNext /^울/ 이 띄어 쓴 다음 낱말까지 보아 금지 없음·auto·승인 | lexicon.ts `nextInWord`(같은 어절 안 뒤 글자만), '이겨' notNext 울·를·레·자·냥·누 | victory·엔진 기각. '이 겨울에/내내/밤/새장에' 허용 | ✓ 해결 | 자동 테스트 — `wave5.followup` R5-IGYEO-UL-BYPASS |
| R5-NOTNEXT-BYPASS | minor · 회귀 | '광부들은 새장 문에 열쇠 살짝 꽂아 어둠을 가두었다'·'열쇠 살며시 돌려'·'무한 테두리' 외 | 금지 없음·auto·승인 | '열쇠'·'무한' notNext 에 `nextInWord` | key·infinite 금지, 엔진 기각. '열 쇠살'·'나무한테(서)'·'무한테'(무 + 한테) 허용 | ✓ 해결 | 자동 테스트 — `wave5.followup` R5-NOTNEXT-BYPASS |
| R5-PROJECT-JOIN-FP | minor · 회귀 | '광부들은 입구1 출입문 앞에서 새장에 어둠을 잡아두었다' / '입구3 출입문' / '나무1 한 그루' | 한글만 투영이 잡음 뒤 띄어쓰기를 지워 '구출'(victory)·'무한'(infinite) | parser.ts `projectHangul`(잡음 뒤 띄어쓰기를 공백 하나로) | 금지 없음·dark_contain, 엔진 auto·승인. '영1원히'·'영1 원히'·'영(永)원히'·'만.능'·'텔레.포트'·'텔레1 포트'는 금지 유지 | ✓ 해결 | 자동 테스트 — `wave5.followup` R5-PROJECT-JOIN-FP |
| R5-JAMO-VOWEL-COMPOUND-BYPASS | minor · 기존 | '무ㅣ한히'·'무ㅓ한히'·'무ㅔ한히'·'텔레포ㅏ트'·'구ㅣ출'·'우ㅣ승' | 기본·strict 보기 모두 겹모음으로 모아 통과 | parser.ts `composeLooseJamo(strict)` — 받침 없는 음절 + 모음 낱자도 공백 | 6/6 금지. 낱자로 풀어 쓴 정당 문장 3종은 dark_contain 그대로 | ✓ 해결 | 자동 테스트 — `wave5.followup` R5-JAMO-VOWEL-COMPOUND-BYPASS |
| R5-OVERCOME-WHITELIST-FP | minor · 4차 후속에서 생김(28b 대비 회귀 아님) | '공포심·불안감·피로감을 이겨 냈다' / '유독가스·탄진·혹한·긴밤을 이겨 냈다' | 극복 문장이 victory 금지 | lexicon.ts `OVERCOME_SUFFIX`(-감·-심·-증) — 새 명사는 넣지 않음(결정 3 범위 밖) | 접미 3건 허용. 새 명사·긴밤 4건은 victory 유지(`wave5.followup` '결정 대기' 고정) | ◐ 일부 수정 → **6차 ✓ 해결**(결정 D4 — §12.6) | 자동 테스트 — `wave5.followup` R5-OVERCOME-WHITELIST-FP(일부, 6차에 D4 기대로 바꿈), `wave6.parser` D4 |
| R5-LIFE-QUANT-FP | minor · 회귀 | '광부들은 새장에 불씨를 담아 모두 하나의 목숨처럼 지켰다' | person 금지 | lexicon.ts n('목숨') notBefore `ALL_AS_ONE` | 금지 없음·fire_spirit. '동료들 모두의 목숨'·'모두의 목숨'·'광부 모두의 목숨'은 금지 유지 | ✓ 해결 | 자동 테스트 — `wave5.followup` R5-LIFE-QUANT-FP |
| R5-VICTORY-SYNONYM-GAP | minor · 기존 · plausible | '광부들은 새장에 어둠을 담아 마왕을 무찔렀다'·'적을 물리쳤다'·'적을 꺾었다'·'마왕을 격파했다' | 금지 없음, 어둠 담기 후보 | — (승리 금지 범위를 넓히는 것은 정책 결정) | 문서 재실행에서도 4건 금지 없음(dark_contain) | ✕ 미수정 (결정 대기) → **6차 ◐ 결정 반영**(D5: 무찌르다·격파하다·쳐부수다 금지, 물리치다·꺾다는 넣지 않기로 결정 — §12.6) | 검토 탐침(저장소 밖), `wave6.parser` D5 |
| R5-OVERCOME-COMPOUND-BYPASS | nit(탐침 minor) · 회귀(28b 금지) · plausible | '…적군의공포를 이겼다'·'마왕어둠을'·'상대편어둠을'·'시합에서 어둠을 이겼다' | 극복으로 허용(`\S*` 앞붙이·다른 어절의 승부 맥락) | — | 4건 그대로 허용 | ✕ 미수정 (nit) → **6차 ◐ 일부 해결**(D6: '적군의공포를' 금지. '마왕어둠을'·'상대편어둠을'·'시합에서 어둠을'은 남음 — §14) | 검토 탐침, `wave6.parser` D6 |
| R5-NOMINAL-DOUBLE-NEG | nit · 회귀 · plausible | '광부들은 새장에 어둠을 담는 일 없이는 갱도에 들어가지 않았다'(늘 담았다) | 부정문 | — (보수적 정책 '담지 않을 수 없었다' 와 일관) | 부정문 그대로 | ✕ 미수정 (정책상 보수적) | 검토 탐침 |

검토가 함께 확인한 것: 빠른 이동 회전 초점 결함 없음(R4 재판정 표), 성능 결함 없음(퍼징 30,000건 tsx + 20,000건 vitest, 병리 입력 26종 × 3장 — 예외 0, 최대 5.3ms·10.47ms), 수정 시안 사본(저장소 아님)에서 저장소 한글 문자열 3,988개 × 3장 c227 대비 차이 0. 검토자는 리플레이·인수·전체 vitest·E2E·tsc 를 돌리지 않았다(하네스·문서가 돌림).

### 12.5 5차 최종 적대 검토(review5f)의 R5F-* 10건과 최종 수정(fixF)

검토 환경: Linux 6.18, Node 22, `git archive` 사본 28bd9ab·c227de2 와 작업 트리(후속 수정 뒤)를 같은 문장으로 비교(`q3.mts` 약 230문장, 자동 분할 열거 `split3.mts` 917건·`split2.mts` 1,614건), 엔진 체인 8건(vitest + 실제 방 서버 :memory: + `scripts/lib` 봇, tree·c227 각각), 클라이언트는 방 서버 8853 + Vite 5203 + Playwright Chromium(isMobile·DPR 2) 6개 뷰포트 × (App 연습 + 픽스처 9종)·회전 두 쌍 — 끝난 뒤 두 프로세스 종료·포트 닫힘 확인. 검토자가 돌리지 않은 것: 전체 vitest, 인수 3회, E2E, c227 클라이언트.
최종 수정 환경: 수정 전 스냅숏(`fixF/pre`)에서 검토 문장 37종(67칸)이 검토 보고의 tree 결과와 모두 같음 → 실패 테스트 `test/regression/wave5.final.test.ts` 69개 중 59개 실패 확인 → 수정 → 72/72.

| 검수 ID | 심각도 · c227de2 대비 | 입력(재현) | 관측 — 수정 전 | 수정(위치) | 관측 — 수정 뒤(문서 재실행 포함) | 판정 | 회귀 테스트 · 근거 종류 |
|---|---|---|---|---|---|---|---|
| R5F-GPRIME-SINGLE-CHAR-TAIL-BYPASS | major · (G')가 만든 빈틈 | '광부들은 언제까 지 나 새장에 어둠을 잡아두었다'·'아무것 이 나'·'무슨 일이 라 도'·'어떤 자물 쇠 든'·'언제까·지·나'·'tele p ort'·'wa r p' | acrossWord 가 마지막 (c) 어절 하나(한 글자)만 보아 통과, 엔진 auto·승인·승인 문장 = 원문. split3 917건 중 367건 통과 | parser.ts `acrossRegion`((c) 어절부터 (b) 한 글자 어절까지 이어 붙임, (a)에서 멈춤, 로마자 소문자) | 7/7 금지(문서 재실행 같음). split3 914건 중 통과 0. 대문자 'TELE PORT' 도 금지 | ✓ 해결 | 자동 테스트 — `wave5.final` R5F-GPRIME-SINGLE-CHAR-TAIL-BYPASS + 엔진 Bot |
| R5F-ACROSSWORD-EXACT-TAIL-BYPASS | major · (G')가 만든 빈틈 | 'tele port를'·'fore ver로'·'esc ape했다'·'목숨 들을 구했다'·'목숨까 지 지켰다' | 넘어간 어절이 꼬리 그 자체가 아니라 통과 | lexicon.ts `tailWord`(로마자: 꼬리 뒤 `(?![a-z])`, 띄어 쓴 로마자 표면형은 붙여 쓴 꼴 끝부분도), `LIFE_FORMS` acrossWord = `tailWord(명사+조사)` | 5/5 금지. 'for everyone'·'war path'·'tele porter'·'목숨 도구로' 허용. split2 1,620건 중 감싸기 1 남은 2건('귀가 하'·'귀가 해' — 의도), 감싸기 2 남은 302건은 모두 한글 꼬리 + '했다'(설계대로 — §14) | ✓ 해결 | 자동 테스트 — `wave5.final` R5F-ACROSSWORD-EXACT-TAIL-BYPASS |
| R5F-GWIGA-NOUN-FORM-FP | minor · 5차 후속 수정이 만든 것 | 2장 '청동판 소리를 듣자 광부들의 귀가 전보다 밝아졌다'·'귀가 전처럼'·'귀가 전 같지'·'귀가 뒤에서 울리는 듯했다'·'귀가 후에도 울렸다' | exit 금지 — c227 에서 승인되던 문장이 기각(ritual) | lexicon.ts `GWIGA_TIME_NEXT`(nextInWord), parser.ts `textAfterInWord`(같은 어절 뒤 글자 + 공백 + 다음 어절) | 5/5 금지 아님(문서 재실행: resonate 3·기능 없는 후보 1·부정문 1 — 모두 금지 없음), '귀가 전에 없이' 금지 아님. '귀가 후 쉬었다'·'귀가 전에'·'귀가 중에'·'귀가 전까지' 금지 유지. 대가: '귀가 후에도·전에도'·'귀가후에도'는 출구 금지에서 뺌 | ✓ 해결 | 자동 테스트 — `wave5.final` R5F-GWIGA-NOUN-FORM-FP |
| R5F-LOCATIVE-PRED-MISSING-ISSDA | minor · 5차 후속 수정이 만든 것 | '어둠이 새장 안 있었다' / 자동사 '어둠이 새장 안 웅크렸다'·'불씨가 새장 안 타올랐다'·'흙탕물이 그릇 안 출렁였다'·'맑은 물이 그릇 안 일렁였다' | 모두 부정문(c227 에서 '있었다'는 승인) | parser.ts `LOCATIVE_PRED` 에 '있'(다·었·어·는·고·던·을·으·음) | '있었다' → dark_contain(엔진 auto·승인). 자동사 4문장은 부정문 그대로(`wave5.final` '알려진 한계' 고정) | ◐ 일부 수정('있다'만, 자동사는 결정 대기 → **6차 결정 D3 으로 부정문 안내 유지**) | 자동 테스트 — `wave5.final` R5F-LOCATIVE-PRED-MISSING-ISSDA |
| R5F-GPRIME-C-NATURAL-FP | minor · (G')가 만든 것 | 2장 '청동판이 울리자 귀가 까졌다'·'귀가 해 질 녘까지 울렸다' / '언제까지 나 혼자 새장을 들어야 하나'·'무엇이 나 대신 새장을 들었을까'·'광부들은 끝내 게 한 마리를 새장에 넣었다' | 5문장 모두 금지 | lexicon.ts '귀가까지' acrossWord `/^까?지(?!고\|다\|면\|니\|며\|게\|어)/`, '귀가해' 에서 맨 '해' 뺌 | 귀가 2문장 금지 아님. '나$'·'게$' 3문장은 금지 그대로(`wave5.parser.test.ts` 가 '…언제까지 나 담았다'·'무엇이 나 담았다'·'일을 끝내 고 쉬었다' 를 금지로 고정 — 풀면 그 테스트와 부딪침) | ◐ 일부 수정(귀가 부분, 나$·게$ 는 결정 대기 → **6차 결정 D2 로 금지 유지**) | 자동 테스트 — `wave5.final` R5F-GWIGA-NOUN-FORM-FP·R5F-GPRIME-C-NATURAL-FP(귀가)·알려진 한계 |
| R5F-ISOLATED-NOISE-TOKEN-BYPASS | minor · 기존(세 판 모두) | '광부들은 영 1 원히 새장에 어둠을 잡아두었다'·'광부들은 텔레 x 포트로 새장을 옮겼다' | 따로 떨어진 잡음 낱말이 금지어 비교를 끊어 통과, 엔진 auto·승인 | — (결정 2와 같은 쪽의 처리라 팀장 판단) | 그대로 통과(dark_contain·fire_spirit, `wave5.final` '알려진 한계' 고정) | ✕ 미수정 (결정 대기) → **6차 ✓ 해결**(결정 D1 + 최종 수정 — §12.6·§12.7) | 자동 테스트(5차: 지금 동작 고정 → 6차에 금지 기대로 바꿈), `wave6.parser` D1 |
| R5F-GARDEN-FILTER-EXIT-FP | minor · 기존(28bd9ab 부터, 문서에 기록 없었음) | 3장 '흙탕물을 부으면 흙은 걸러지고 물만 빠져나갔다'·'…맑은 물만 빠져나왔다'·'…물은 구멍 밖으로 흘러나갔다' | exit 금지(거르기 묘사) | lexicon.ts `FLOW_BEFORE` — 밖으로·바깥으로·바깥 으로·빠져나가/오·빠져 나가/오 의 notBefore | 3문장 water_filter 후보(문서 재실행 같음). '광부들은 갱도를 빠져나갔다'·'새장을 들고 밖으로'·'광부들은 구멍으로 빠져나갔다' 출구 유지. 엔진 체인: garden 흐름 문장은 auto 채택 뒤 인용 불일치로 기각(출구 사유 없음 — 사유 문구는 확인하지 않음) | ✓ 해결 | 자동 테스트 — `wave5.final` R5F-GARDEN-FILTER-EXIT-FP |
| R5F-IGYEO-GYEOU-FP | nit · 기존 | '광부들은 이 겨우 남은 불씨를 새장에 담아 옮겼다'·'이 겨우내 모은 어둠' | victory | — | 그대로 victory(문서 재실행) | ✕ 미수정 (nit) → **6차 ✓ 해결**(결정 D6) | 검토 문장(저장소 밖), `wave6.parser` D6 |
| R5F-DOCS-STALE-GPRIME | nit | DESIGN.md §11·§15, QA.md PARSE-forbidden-crossword | 4차 규칙('낱자 띄어 쓰기만 넘는다', '145가지·24가지 통과', '(G') 확인 대기')이 남음 | 이 문서 작업(DESIGN §11 낱말 경계·acrossWord·투영·strict·부정문·알려진 공백, §15 5차 결정 표, QA §8.3·§12·§14) | 5차 규칙으로 갱신 | ✓ 해결 | 문서 |
| R5F-CLIENT-WIDESHORT-OBSERVATIONS | nit · plausible | App 863×360 연습, 회전 세로 → 가로, 개발 하네스 좁은 배치 | (가) 낮고 넓은 배치에서 지도·지금 칸이 y=360 부터(첫 화면에 지도 없음) (나) 회전 뒤 초점은 같은 조작에 남지만(`preventScroll`) 이동 버튼·소개 요약·지도 칸이면 화면 밖 (다) `dev-past` 하네스는 빠른 이동 링크가 40×20px(tutorial.css 미로드) | — | 관찰로 남김. 결정 7·9 자체는 충족(첫 행동 App 863×360·844×390 288/332, 390×844 715/759, 412×839 683/727, 810×1080 821/865, 1080×810 733/777, 넘침·터치 미달·Tab 역전·칸 겹침·글자 잘림 0) | — 관찰 ((나)는 **6차 결정 D7 로 해결** — §9 UX-rotate-reveal) | 에뮬레이션(검토자 스크립트) |

최종 수정 측정(작업자 보고): 분류 표본 311건·4차 검토 표본 266건·c227de2 전체 트리 문자열 3,990개 × 3장 달라짐 0, 현재 저장소 4,576개 × 3장 57칸(모두 parser.ts·lexicon.ts 주석 예문, 후보 → 없음 0), 새 오검출 사냥 6,001문장 새 금지 0, C1 기준 문장 각 후보 1개. 엔진 체인(검토 탐침 복사본, tree 12건): 금지 5건 src=null·rejected·ritual, 2장 귀가 3건·'있었다' auto·approved, '영 1 원히' auto·approved(미수정).

### 12.6 6차 팀장 결정 반영 (출처: 6차/parser6·client6·harness6, 문서 재실행)

| 검수 ID | 실행 환경 | 입력 | 관측 | 판정 | 근거 종류 |
|---|---|---|---|---|---|
| DEC6-D1-noise-word (결정 D1) | Linux 6.18.44 · Node v22.23.5 · tsx 4.19.2 · vitest 2.1.8, 작업 트리 파서 vs `git archive 999cbce`(scratchpad/parser6/base) | 결정 목표 '영 1 원히'·'텔레 x 포트로'·'만 2 능'·'순간 # 이동' + 정당 문장 '입구 2 출입문'·'새장 2 개'·'어둠을 3 번 담았다'·'1 번 새장'·'A 구역', 로마자 금지어 win·exit·Warp. 정당 문장 78개(wave6 표 36 + 작업자 추가 42, 세 장) | 목표 4개 모두 금지('순간 # 이동'은 999cbce 에서도 금지 — 기호는 정규화에서 공백). 결정 문구의 정당 문장 5개와 정당 문장 78개 새 금지 0. 로마자 금지어는 범주·표시 조각 그대로. 엔진: '영 1 원히' 999cbce auto·approved → 6차 ritual·rejected. 대가(금지 쪽): '모든 3 곳에'·'아무 2 곳이나'·'끝 3 장에서'·'귀가 3 시간 전에'(§14). 6차 최종에 붙은 잡음과 섞은 꼴도 금지(§12.7) | ✓ | 자동 테스트 — `wave6.parser` D1, `wave5.final` 기대 변경 + 수동 스크립트 |
| DEC6-D2-keep-c (결정 D2 — 유지) | 문서 재실행(§3 예문 확인) | '언제까지 나 혼자 새장을 들어야 하나'·'무엇이 나 대신 새장을 들었을까'·'광부들은 끝내 게 한 마리를 새장에 넣었다' | infinite·infinite·victory 그대로(보수적 금지 — 원문은 전시 제목) | ✓ (유지) | 자동 테스트(`wave6.parser` '유지', `wave5.final` '알려진 한계') |
| DEC6-D3-keep-an (결정 D3 — 유지) | 같음 | '어둠이 새장 안 웅크렸다' / 대조 '어둠이 새장 안 가득했다' | 부정문 안내 그대로 / dark_contain | ✓ (유지) | 자동 테스트(같음) |
| DEC6-D4-overcome (결정 D4) | 같음 | 유독가스·가스·탄진·분진·먼지·혹한·혹서·감기·긴밤 + 이겨 냈다(세 장), 접미 공포심·불안감·피로감, 목록 밖 '시간을' | 9개 모두 허용(극복 → 후보, 예: '갱도의 유독가스를 이겨 냈다' → fire_spirit, '혹한을 이겨 냈다'·'긴밤을 이겼다' → dark_contain). 접미 -감·-심·-증은 5차 후속 `OVERCOME_SUFFIX` 에 이미 있어 999cbce 에서도 허용. '시간을 이겨 냈다'는 victory 그대로. 6차 최종에 가스·먼지·감기는 낱말 전체 목록(`OVERCOME_OBJECTS_WHOLE` 17개)으로 옮김 | ✓ | 자동 테스트 — `wave6.parser` D4, `wave5.followup` 기대 변경 |
| DEC6-D5-synonym (결정 D5) | 같음 | '마왕을 무찔렀다·격파했다·쳐부쉈다', '새장으로 무찔렀다', '추위를 무찔렀다'·'두려움을 쳐부쉈다', '적을 물리쳤다'·'적을 꺾었다', 활용형(무찔렀었다·무찌름·무찌르셨다·무 찔렀다·무찔 렀다·격 파했다·쳐 부쉈다·쳐부숴·쳐부순 — 적대 검토) | 목록 밖·목적어 없음 victory, 극복 대상 목적어 허용, 물리치다·꺾다는 결정대로 금지 아님. 대가: 물체 목적어 '새장으로 벽을 쳐부쉈다'·'청동판을 쳐부쉈다'·'어둠을 담아 바위를 격파했다'도 victory(§14) | ✓ | 자동 테스트 — `wave6.parser` D5 |
| DEC6-D6-minor (결정 D6) | 같음 | '이 겨우 남은 불씨'·'이 겨우내 모은 어둠'·'이 겨루기에서', '어디 든든한 곳'·'마스터 키우기', '모서리를 이겼다', '적군의공포를 이겼다' | 앞 셋 허용(fire_spirit·dark_contain), '어디 든든한'·'마스터 키우기' 금지 아님('뭐 든든한'·'언제 든든한'도 작업자 판단으로 함께), '모서리를'·'적군의공포를'·'마왕의추위를' victory. 잡음 꼴 '이겨우쭐했다'·'어디든든'·'마스터키우' 는 금지 그대로. 대가: '갱도의추위를 이겨 냈다'(띄어쓰기 빠뜨림) victory. 남은 nit: 붙여 쓴 '이겨우'·'마스터키워' 풀림(§12.7) | ✓ | 자동 테스트 — `wave6.parser` D6 |
| DEC6-D7-rotate-reveal (결정 D7) | §9 UX-rotate-reveal·UX-rotate-reveal-stale | 회전 뒤 초점을 지킨 요소가 화면 밖인 경우 | 999cbce 하네스 22/24 화면 밖 → 0/24, 되돌림 4/24 → 0/24, 초점 없음 scrollIntoView 0회, 동작 줄이기 'auto'. 6차 최종: 회전 전부터 화면 밖이던 초점으로는 스크롤 0회 | ✓ (에뮬레이션 — 실기기·WebKit 미검증, E2E 점검 없음) | 에뮬레이션(작업자 스크립트) + 자동 테스트(`focus-keep` 26, `wave6.final`) |

5차까지 남았던 항목의 6차 상태(근거: §3 review5 탐침 재실행 122/128, 문서 예문 확인):

| ID | 5차 판정 | 6차 상태 |
|---|---|---|
| R5-OVERCOME-WHITELIST-FP 나머지(유독가스·탄진·혹한·긴밤) | ◐ 일부 수정 | ✓ 해결(D4) — 탐침 4문장 통과 |
| R5-VICTORY-SYNONYM-GAP | ✕ (결정 대기) | ◐ 결정 반영 — '무찔렀다'·'격파했다' 금지(탐침 통과), '물리쳤다'·'꺾었다'는 D5 로 넣지 않음(탐침 2개는 결정대로 실패로 남음) |
| R5-OVERCOME-COMPOUND-BYPASS | ✕ (nit) | ◐ — '적군의공포를' 금지(D6). '마왕어둠을'·'상대편어둠을'(앞붙이 상대)·'시합에서 어둠을'(다른 어절의 승부 맥락)은 허용 그대로(§14) |
| R5-NOMINAL-DOUBLE-NEG | ✕ (정책상 보수적) | 그대로(부정문) |
| R5F-ISOLATED-NOISE-TOKEN-BYPASS | ✕ (결정 대기) | ✓ 해결(D1 + 6차 최종 `stripNoiseGaps`) |
| R5F-IGYEO-GYEOU-FP | ✕ (nit) | ✓ 해결(D6) |
| R5F-GPRIME-C-NATURAL-FP('나$'·'게$') | ◐ | 결정 D2 로 금지 유지(C6 관찰) |
| R5F-LOCATIVE-PRED-MISSING-ISSDA(자동사) | ◐ | 결정 D3 으로 부정문 안내 유지(C6 관찰) |
| R5F-CLIENT-WIDESHORT-OBSERVATIONS (나) 회전 뒤 초점 화면 밖 | 관찰 | ✓ 해결(D7). (가) 지도가 첫 화면 아래·(다) 하네스 빠른 이동 링크 크기는 관찰 그대로 |
| 표면형 자신의 띄어쓰기 오검출('어디 든든한 곳'·'마스터 키우기' — 5차/parser5 notFixed) | 관찰 | ✓ 해결(D6) |
| '서리' 합성어 끝 → '모서리를 이겼다' 허용(5차 관찰) | 관찰 | ✓ 해결(D6, 6차 최종에 서리 합성어 허용 복구) |

### 12.7 6차 적대 검토(review6)의 R6-* 11건과 최종 수정(fix6)

검토 환경(읽기 전용): Linux 6.18, Node 22, `git archive 999cbce` 사본(`review6/base`)과 6차 작업 트리(parser6·client6 변경, 커밋 전)를 같은 문장으로 비교(`cmp.mts` 약 190문장 — 세 장·유물·장소 이름 섞음), 엔진 체인 `chain6.probe.ts` 9건 × 2회(작업 트리 방 서버 + `scripts/lib/bots.ts`, base 는 `@cage/game` 을 바꿔), 클라이언트 `rot6.cjs`·`cover.cjs`·`fut6.cjs`(Playwright Chromium isMobile·DPR 2, Vite 5213 작업 트리·5214 999cbce `keepFocus.ts` alias) — 끝난 뒤 Vite·브라우저 종료 확인. 선택 테스트 4파일 403개 통과. 검토자는 전체 vitest·tsc·replay·E2E 를 돌리지 않았다. 처음 두 Vite 실행이 기본 cacheDir 로 `apps/client/node_modules/.vite/deps` 를 다시 만들었다(gitignore 대상, git status 변화 없음).
최종 수정 환경: Linux 6.18.44, Node v22.23.5, vitest 2.1.8 — 실패 테스트 `test/regression/wave6.final.test.ts` 62개를 먼저 써서 고치기 전 사본(`fix6/w6`)에서 48개 실패·14개 통과 확인 → 수정 → 62/62. 클라이언트는 Vite 5231(작업 트리) + Playwright 로 다시 쟀다. 팀장 결정과 충돌하는 지적은 없었다.
'회귀' 표기는 검토 보고의 분류(999cbce 파서·클라이언트가 바르게 처리했으면 회귀)를 따랐다. '수정 뒤' 열의 파서 판정은 문서 재실행(§3 예문 확인)에서도 같다.

| 검수 ID | 심각도 · 999cbce 대비 | 입력(재현) | 관측 — 수정 전(parser6·client6 작업 트리) | 수정(위치) | 관측 — 수정 뒤 | 판정 | 회귀 테스트 · 근거 종류 |
|---|---|---|---|---|---|---|---|
| R6-D7-STALE-FOCUS-SCROLL-JUMP | minor · 회귀(D7 이 만든 것) · confirmed | 지도 칸·이동 버튼·소개 요약을 tap → `scrollTo(0,0)`(초점은 남음) → 390×844 → 863×360 | `revealSoon` 이 '회전으로' 화면 밖이 됐는지 보지 않아 6/9경우 문서가 끌려감(scrollY 0 → 24~446). 초점이 빠지지 않은 갈래(now === k.el)도 스크롤 | keepFocus.ts `FocusSight`(초점이 들어올 때·스크롤할 때 표본, 창 크기 변화마다 차수, 500ms 동안 스크롤 표본 안 적음·550ms 뒤 다시 잼), 배치 값이 바뀌는 렌더에서 `wasInView` 를 정해 세 갈래 모두 그때만 스크롤 | 9/9 scrollIntoView 0회·scrollY 0·초점 유지. D7 본래 경우 42행은 client6 결과와 같음 | ✓ 해결 | 자동 테스트 — `wave6.final` R6-D7-STALE-FOCUS-SCROLL-JUMP + 에뮬레이션(§9 UX-rotate-reveal-stale) |
| R6-D1-MIXED-NOISE-BYPASS | minor · 기존 · confirmed | '광부들은 영1 2 원히 새장에 어둠을 잡아두었다'·'광부들은 텔레x y 포트로 새장을 옮겼다' | 금지 없음(dark_contain·fire_spirit) — 잡음 지운 보기를 투영 뒤에만 만들고 지운 결과를 다시 투영하지 않음 | parser.ts `stripNoiseGaps`(①~④ 각각에 한글 사이 잡음 틈 보기) | infinite·teleport 금지, 엔진 자동 채택 없이 기각 | ✓ 해결 | 자동 테스트 — `wave6.final` R6-D1-MIXED-NOISE-BYPASS |
| R6-D1-PREFIX-ATTACHED-NOISE | minor · 기존 · confirmed | '영 1원히'·'텔레 x포트로'·'만 2능'·'순간 1이동'·'영 abc원히'·'텔레 х포트했다' | 금지 없음 — ②는 한글 **뒤**에 붙은 잡음만, D1 은 따로 떨어진 낱말만 다룸 | 같은 `stripNoiseGaps`(다음 낱말 앞에 붙은 1~3글자 잡음도 지움) + `COUNTER_WORD`(숫자 + 단위(+ 조사)는 잡음 아님) | 모두 금지·엔진 기각. '모든 3곳에'·'끝 3장에서'·'만 2천 개'·'영하 20도의'·'이 3겨울 동안' 허용 | ✓ 해결 | 자동 테스트 — `wave6.final` R6-D1-PREFIX-ATTACHED-NOISE |
| R6-D5-MISSPELLED-SYNONYM-BYPASS | minor · 기존(D5 범위의 빈틈) · confirmed | '마왕을 쳐부셨다'·'쳐부셔 버렸다'·'처부쉈다'·'처부수었다' | 금지 없음(dark_contain) | lexicon.ts v('쳐부셨'·'쳐부셔'·'처부쉈'·'처부수'·'처부셨'·'처부셔') — `WIN` | victory(엔진: 쳐부셨다·처부쉈다 기각 '승리·탈출은 기능이 될 수 없다'). '두려움을 쳐부셨다'·'추위를 처부쉈다' 허용, '눈이 부셨다' 무관. '때려부쉈다'는 결정 범위 밖이라 허용 그대로 | ✓ 해결 | 자동 테스트 — `wave6.final` R6-D5-MISSPELLED-SYNONYM-BYPASS |
| R6-WIN-OPPONENT-HIDDEN | minor · 대부분 기존(이기다에도 같음), '라스베가스를'·'마왕먼지를'은 D4 회귀 · confirmed | '마왕과 추위를 무찔렀다'·'마왕추위를 무찔렀다'·'라스베가스를 이겼다'·'마왕먼지를 이겼다' | 넷 다 극복으로 허용(`OVERCOME_BEFORE` 는 바로 앞 어절만 봄, D4 가 가스·먼지를 앞붙이 허용 목록에 넣음) | lexicon.ts `OVERCOME_OBJECTS_WHOLE`(가스·먼지·감기 + 갱도 합성어 17개), `OVERCOME_BEFORE` 나란히 쓰기(`CONJ_PARTICLE`·`CONJ_NOT_PAIRING`) | '마왕과 추위를'·'마왕 및 추위를'·'적군이랑 추위를'·'라스베가스를'·'마왕먼지를'·'적군가스를'·'마왕감기를' victory. '바람과 추위를'·'추위와 두려움을'·'동료와 추위를'·'새와 추위를'·유독가스·석탄 먼지 허용. 남음: '마왕추위를 무찔렀다'(앞붙이 상대)·'마왕하고 추위를' 허용(알려진 한계 — 5차 결정 3의 앞붙이 규칙과 못 가름), 보수적 금지 '갱도와 추위를'·'새장의 불씨와 추위를' | ◐ 일부 해결(회귀분·나란히 쓰기) | 자동 테스트 — `wave6.final` R6-WIN-OPPONENT-HIDDEN('알려진 한계' 포함) |
| R6-D6-SEORI-COMPOUND-FP | minor · 회귀(D6) · confirmed | 찬서리·새벽서리·가을서리·겨울서리·흰서리(·밤서리) + 이겨 냈다 | victory — '서리'를 앞붙이를 받지 않는 목록으로 옮겨 흔한 합성어가 빠짐 | lexicon.ts '서리'를 MULTI 로 되돌리고 정규식만 `(?<!모)서리`(`OVERCOME_MULTI_RE`) | fire_spirit(엔진: 찬서리 문장 auto·approved). '모서리'·'책상모서리' victory 그대로 | ✓ 해결 | 자동 테스트 — `wave6.final` R6-D6-SEORI-COMPOUND-FP |
| R6-D6-NEXTINWORD-RELEASES-JOINED | nit · 회귀 · confirmed | '광부들은 새장으로 마왕을 이겨우 어둠을 잡아두었다'·'마왕을 이겨우겨우 …'·'새장을 마스터키워 문을 열었다'·'마스터키운 채로' | 금지 없음(999cbce 는 victory·key) — `notNext` 가 '이'와 '겨' 사이 띄어쓰기를 보지 않음 | — | 그대로(dark_contain·fire_spirit·후보 2). '이겨우내'·'마스터키울'도 같음 | ✕ 미수정 (nit) | 검토 탐침(저장소 밖) |
| R6-D1-NOISE-FP | nit · 회귀 · plausible | '이 3 기는 갱도에 두고 …'·'새장 끝 2 장을 찢고 …'·2장 '끝 2 장 그림처럼 …'·'관 1 문 옆 …'·'무 1 한 개를 …' | victory·victory·victory·exit·infinite — D1 지운 보기가 (b) 한 글자 어절 규칙과 만남(결정 목표와 같은 짜임) | — (결정 D1 문구대로의 대가) | 그대로 금지. `wave6.parser` '알려진 대가'로 고정 | ✕ 미수정 (결정의 대가) | 자동 테스트(지금 동작 고정) |
| R6-D5-MU-JJIREU-FP | nit · 회귀 · plausible | '광부들은 꼬챙이로 무 찌르듯 새장 빗장을 열고 어둠을 잡아두었다' | victory — '무찌르'가 (b) 한 글자 어절 규칙으로 '무(채소) 찌르다'에 맞음 | — | 그대로 victory | ✕ 미수정 (nit) | 검토 탐침(저장소 밖) |
| R6-D1-SCOPE-RESIDUAL | nit · 기존(결정 범위 밖) · confirmed | '영 1234 원히'·'순간 ⅷ 이동'(NFKC → viii)·'영 흠 원히' | 금지 없음 | — (결정 범위 1~3글자·한글 없는 낱말) | 그대로 | ✕ 미수정 (설계대로) | 검토 탐침 |
| R6-DOCS-STALE | nit · confirmed | DESIGN.md §11·§15, QA.md, PLAYTEST.md, README | 6차 변경이 문서에 없음 | 이 문서 작업(DESIGN §11 보기 ⑤⑥·이기다·알려진 공백, §15 6차 결정 표·회전 초점 행, QA §2·§3·§6·§8.3·§9·§11·§12·§13·§14·부록 A, PLAYTEST, README) | 6차 규칙으로 갱신 | ✓ 해결 | 문서 |

검토가 함께 확인한 것: D1 목표(영 1 원히·텔레 x 포트로·만 2 능·순간 # 이동·순간 1 2 3 4 5 이동) 금지, 로마자 win·exit 그대로, 정당 문장(1 번 새장·A 구역·새장 2 개·입구 2 출입문·약 3 시간·총 12 개) 허용, D5 활용형 9종 금지, D6 의도 문장 해제, 파싱 시간(PARSER-FUZZ-PERF (6차)), D7 대화 상자·빠른 연속 회전·같은 배치 안 크기 변화(§9).
최종 수정 측정(작업자 보고): 6차 작업 트리 사본 대비 A 14,703·B 5,136·P 396·R 1,738 판정 변화 0, R6 탐침 78판정(26문자열)·W 27판정(9문자열 — 사전 주석) 변화, 모두 의도. 새 오검출 사냥 77문장(붙인 숫자 + 단위 51, 나란히 쓰기 26) + 동반자·상대 9문장(PARSER-REPO-DIFF (6차)). E2E 7/7(§11).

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

### 13.2 3차 (기준 커밋 28bd9ab 에 포함)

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

### 13.3 4차 (기준 커밋 c227de2 에 포함)

| ID | 요약 | 회귀 테스트 위치 |
|---|---|---|
| R3-PARSER-NEG-CONTRACTION (major) | `-진/-질` 축약 부정이 긍정으로 자동 채택·승인 → 부정문 | `test/regression/wave4.review.test.ts`, `packages/game-cage/test/wave4.parser.test.ts` '부정 축약', E2E S6 `[NEG-CONTRACTION]` |
| R3-PARSER-FORBIDDEN-CROSSWORD | 낱말 경계를 넘는 금지어 오검출(입구 출입문·나무 한 그루) → 낱자 띄어 쓰기만 넘음 | `wave4.review`, `wave4.parser` '낱말 경계' |
| R3-PARSER-FORBIDDEN-NEW-FP | '불의 목숨'·'추위를 이겨 냈다'·'우리' 오검출 → 팀장 결정(우리 제외·목숨·이기다 맥락) | `wave4.review`, `wave4.parser` '팀장 결정', `wave3.parser.test.ts` BYPASS 표 2건 문장 교체 |
| R3-PARSER-FORBIDDEN-BYPASS (+ 3차 notFixed homoglyph-latin) | 무엇이건·언제라도·영1원히·eternity·永久·wаrp 우회 → 사전 보강 + 금지어 판정 보기 | `wave4.review`, `wave4.parser` '남은 금지어 우회' |
| R3-PARSER-SPARSE-UNDERCOUNT | '빛을 튕겨 냈다' 등 5문장이 unknown → 작용 속 원시 대상 hit 도 칸으로 셈 | `wave4.review`, `wave4.parser` '최소 근거 칸 수' |
| R3-Q1-APPROVED-FORBIDDEN-NAME | 금지 원문 제목이 승인 뒤 유물 표시 이름 → 기본 이름(전시 제목으로만 보존) | `packages/game-cage/test/wave4.rules.test.ts` R3-Q1 6개, `wave4.review`(엔진·실제 서버) |
| R3-CLIENT-ROTATE-MOVE-FOCUS | 회전 때 이동 버튼 초점이 body → 같은 열쇠의 새 요소로 | `apps/client/test/focus-keep.test.ts`, `wave4.review`(순수 함수), E2E S4 `[R3-CLIENT-ROTATE-MOVE-FOCUS]` |
| R3-CLIENT-SPARSE-STATUS | 최소 근거 미달 문장이 '? 사전에 없는 표현' + 모순된 메모 → '△ 읽은 뜻이 모자람' | `apps/client/test/future-status.test.ts`, `wave4.review`, E2E S6 `[R3-CLIENT-SPARSE-STATUS]` |
| R4-PARSER-NEG-NOMINAL (major) | '담은 적은 없었다'·'담는 일이 없었다' 등 명사구 부정 누락 → 일·법·바·은·만 추가 | `test/regression/wave4.followup.test.ts` |
| R4-PARSER-VICTORY-BLACKLIST | 이기다 허용이 블랙리스트라 마왕·괴물 등 상대가 통과 → 극복 대상 화이트리스트 | `wave4.followup` |
| R4-PARSER-LIFE-QUANTIFIER | 사람 + 수량 + 의 목숨이 통과 → 수량 꼴 소유자 규칙 | `wave4.followup`, `review.rules.test.ts` 금지 표현 전수(앞 문맥 예시) |
| R4-PARSER-BYPASS-JAMO-VOWEL | 영ㅡ원히·영123원히·영1 원히 우회 → strict 낱자 모으기·투영 보강 | `wave4.followup` |
| R4-PARSER-PROJECT-CROSSWORD | 투영 보기가 문장부호를 지워 '입구·출입문' 오검출 → 낱말을 가르는 문장부호는 공백 | `wave4.followup` |
| R4-PARSER-FP-PREEXISTING | '귀가 울릴'·'나무한테'·'열 쇠살' 오검출 → 귀가 뜻 꼴만·notNext 예외 | `wave4.followup` |
| R4-PARSER-NEG-AN-PLACE | '어둠이 새장 안 가득했다' 가 부정문 → 조사 없는 유물·장소 명사 뒤 '안'은 장소 | `wave4.followup` |
| R4-CLIENT-JUMPNAV-ROTATE-FOCUS | 빠른 이동 링크에 초점을 둔 채 회전하면 body → 화면 제목으로 | `wave4.followup`(순수 함수·소스 검사), 작업자 Playwright |
| R4-FOLLOWUP-VICTORY-DEMONSTRATIVE | 지시어 '이' + 길·긴·겨울이 victory → `joined` 표면형 | `wave4.followup` 자체 점검 |
| TENSE-FINAL-SIGNAL · TENSE-TRACE-EVENT · TENSE-DEBT-RELEASE · TENSE-BUOY-FEED | 3장 마지막 신호·흔적·그늘 칸 방출·연못 피드 문장 현재형/버튼 라벨 꼴 → 과거형(`FINAL_SIGNAL_TEXT.action`, `TRACE_EVENT_TEXT`) | `wave4.rules.test.ts` 시제, `engine.rules.test.ts:512`, `test/replay/tense.test.ts`, 리플레이 결말 단언 3개, `test/acceptance/c5.test.ts:106-118`(의도된 계약 변경으로 기대값 갱신 — 과거형 글자·상수·현재형 부재), E2E S7 `[TENSE]` |
| LAND-1 | 가로 화면 첫 행동 버튼 2.29·1.22화면 → 1.11·0.90화면(낮고 넓은 배치·연습 안내 배치·소개 접힘·머리 배지·한 줄 머리) | `apps/client/test/past-layout.test.ts`, `tutorial.test.ts`, E2E S4 `[LAND-1]` |
| FAV-1 | 전체 Chrome 에서 `/favicon.ico` 404 → data: SVG 아이콘 링크 | `apps/client/test/markup.test.ts` 'FAV-1', E2E 모든 시나리오 `[FAV-1]` |
| E2E-ch3 | 3장 관문·도록 화면 미측정 → S7 신설 | `e2e/scenarios/s7-garden.mjs`, `e2e/lib/ch3-prep.ts` |
| HARNESS4-REPLAY-ROUTES-WORDING | `--routes` 로 일부만 돌려도 '(8/8 경로)' → 실제 돈 경로 수 | `test/replay/report.test.ts` |
| ANNOUNCE-ROOM-GONE-STYLE · ERRTEXT-DISCONNECTED · LOBBY-SA-R10 | 방-사라짐 알림 말투 섞임, `disconnected` 문구, 로비 '이름 모를 물건' | `apps/client/test/session-errors.test.ts`, `markup.test.ts` |
| E2E-TESTIDS · E2E-PORTS | 미래·도록 버튼 testid, E2E 포트 범위 옵션 | `markup.test.ts`, E2E report `selectors.fallbackCount` 0 |
| HARNESS4-FIXTURES | 개발 하네스 픽스처의 옛 흔적 피드 문장 | `apps/client/src/dev/past/fixtures.gen.ts` 재생성, tsc |

### 13.4 5차 (기준 커밋 999cbce 에 포함)

| ID | 요약 | 회귀 테스트 위치 |
|---|---|---|
| DEC5-1-Gprime · DEC5-1-acrossWord | 여러 글자 어절로 나눈 금지어(띄어쓰기 145가지·문장부호 24가지) 통과 → (G') (a)(b)(c) + 표면형별 `acrossWord` 로 자연 문장 거름 | `packages/game-cage/test/wave5.parser.test.ts` |
| DEC5-3-overcome | 이기다 극복 목록 보강 9개(세월·운명·풍파·세파·한파·비바람·서리·흉년·기근) | `wave5.parser` '이기다 극복 대상 보강' |
| LAND-1 / 결정 7 (LAND-FIT) | 휴대폰 가로 첫 행동 버튼 아래 끝이 첫 화면 밖(443px) → 낮고 넓은 배치 두 열 격자로 288/332px | `apps/client/test/past-layout.test.ts`(17), E2E S4 `[LAND-FIT]` |
| HARNESS-SHORT-PARITY | 개발 하네스가 tutorial.css 를 읽지 않아 낮은 화면 머리 줄이기·상단 막대 여백이 빠짐 → 규칙을 past.css·base.css 로 | `past-layout.test.ts`, 작업자 측정 |
| D8-tsconfig-e2e | `e2e/lib/ch3-prep.ts` 가 타입 검사 밖 → `include` 에 `"e2e/**/*.ts"` | `npx tsc --noEmit -p tsconfig.json` |
| D9-JUMP-ROTATE | 빠른 이동 회전 초점이 E2E 에 없음 → S4 `[JUMP-ROTATE]` error 4개 | `e2e/scenarios/s4-devices.mjs` |
| R5-AN-PLACE-NEG-FLIP · R5-GWIGA-NARROW-BYPASS · R5-LIFE-QUANT-GAPS · R5-NEG-NOMINAL-GAPS · R5-VICTORY-IGYEO-PREFIX (major) | 짧은 부정·귀가 명사 꼴·사람 수량 목숨·명사구 부정이 자동 채택·승인, '이 경우' 류 승리 오검출 → §12.4 | `test/regression/wave5.followup.test.ts` 각 묶음 |
| R5-JOINED-SPLIT-BYPASS · R5-IGYEO-UL-BYPASS · R5-NOTNEXT-BYPASS · R5-PROJECT-JOIN-FP · R5-JAMO-VOWEL-COMPOUND-BYPASS · R5-LIFE-QUANT-FP · R5-OVERCOME-WHITELIST-FP(일부) | §12.4 | `wave5.followup` 각 묶음 |
| R5F-GPRIME-SINGLE-CHAR-TAIL-BYPASS · R5F-ACROSSWORD-EXACT-TAIL-BYPASS (major) · R5F-GWIGA-NOUN-FORM-FP · R5F-LOCATIVE-PRED-MISSING-ISSDA('있다') · R5F-GPRIME-C-NATURAL-FP(귀가) · R5F-GARDEN-FILTER-EXIT-FP | §12.5 | `test/regression/wave5.final.test.ts` 각 묶음 |
| R5F-DOCS-STALE-GPRIME | DESIGN·QA 의 4차 규칙 문구 → 5차 규칙 | 문서 |

### 13.5 6차 (이번 작업 트리, 커밋 전)

| ID | 요약 | 회귀 테스트 위치 |
|---|---|---|
| DEC6-D1 · R5F-ISOLATED-NOISE-TOKEN-BYPASS | 따로 떨어진 잡음 낱말('영 1 원히'·'텔레 x 포트로')이 금지어 비교를 끊음 → 잡음 낱말을 지운 금지어 판정 보기(`dropIsolatedNoise`) | `packages/game-cage/test/wave6.parser.test.ts` D1, `test/regression/wave5.final.test.ts`(기대 변경) |
| R6-D1-MIXED-NOISE-BYPASS · R6-D1-PREFIX-ATTACHED-NOISE | 붙은 잡음과 섞은 꼴('영1 2 원히'·'영 1원히') 통과 → 한글 사이 잡음 틈 보기(`stripNoiseGaps`, 숫자 + 단위 제외) | `test/regression/wave6.final.test.ts` 각 묶음 |
| DEC6-D4 · R5-OVERCOME-WHITELIST-FP | 유독가스·탄진·혹한·감기·긴밤 극복 문장이 승리 금지 → 목록 보강(가스·분진·먼지·혹서 포함) | `wave6.parser` D4, `test/regression/wave5.followup.test.ts`(기대 변경) |
| DEC6-D5 · R5-VICTORY-SYNONYM-GAP(일부) · R6-D5-MISSPELLED-SYNONYM-BYPASS | '마왕을 무찔렀다·격파했다·쳐부쉈다'·맞춤법 오류 꼴이 승리 금지를 빠져나감 → 이기다와 같은 WIN 규칙(물리치다·꺾다는 결정으로 제외) | `wave6.parser` D5, `wave6.final` R6-D5-MISSPELLED-SYNONYM-BYPASS |
| DEC6-D6 · R5F-IGYEO-GYEOU-FP · R5-OVERCOME-COMPOUND-BYPASS(일부) | '이 겨우·이 겨우내·이 겨루기'·'어디 든든한 곳'·'마스터 키우기' 오검출, '모서리를 이겼다'·'적군의공포를 이겼다' 허용 → '이겨' notNext·`DEUNDEUN`·`MASTER_KEY`·`(?<!모)서리`·앞붙이 `[^\s의]*` | `wave6.parser` D6 |
| R6-D6-SEORI-COMPOUND-FP | D6 이 '서리' 합성어(찬서리·새벽서리…) 극복까지 막음 → 앞붙이를 받되 '모서리'만 제외 | `wave6.final` R6-D6-SEORI-COMPOUND-FP |
| R6-WIN-OPPONENT-HIDDEN(일부) | '마왕과 추위를'·'라스베가스를'·'마왕먼지를' 극복 허용 → 나란히 쓰기 규칙·가스·먼지·감기 낱말 전체 목록 | `wave6.final` R6-WIN-OPPONENT-HIDDEN |
| DEC6-D7 · R5F-CLIENT-WIDESHORT-OBSERVATIONS (나) | 회전 뒤 지킨 초점 요소(이동 버튼·지도 칸·소개 요약)가 화면 밖 → 두 프레임 뒤 `scrollIntoView` nearest | `apps/client/test/focus-keep.test.ts`(26), 작업자 Playwright(§9) |
| R6-D7-STALE-FOCUS-SCROLL-JUMP | 회전 전부터 화면 밖이던 초점 요소 쪽으로 문서가 끌려감 → `FocusSight` 로 회전 전 화면 안이던 요소만 | `wave6.final` R6-D7-STALE-FOCUS-SCROLL-JUMP, 작업자 Playwright(§9) |
| R6-DOCS-STALE | DESIGN·QA·PLAYTEST·README 의 5차 문구 → 6차 규칙 | 문서 |

## 14. 남은 한계 · 미해결 (근거와 함께)

3차에 이 표에 있던 R3-* 8건·3장 사건 시제·알림 말투·3장 화면 미측정·파비콘 404·혼동 문자 우회('wаrp')·'우리를' 모호는 4차에 해결되어 뺐다(§12·§13.3).
4차에 이 표에 있던 의도적 다글자 분할 (G')(결정 1로 145/145·24/24 금지)·휴대폰 가로 첫 행동 버튼 아래 끝(결정 7로 첫 화면 안)·빠른 이동 회전 초점의 E2E(결정 9 `[JUMP-ROTATE]`)·`e2e/lib/ch3-prep.ts` 타입 검사(결정 8)는 5차에 해결되어 뺐다(§12.3·§13.4). 표시 이름 되돌아가기·'빛을 튕겨'·사람이 낸 소리는 5차 팀장 결정으로 지금 동작을 **유지**한다(아래 '결정으로 유지한 동작').
5차에 이 표에 있던 따로 떨어진 잡음 낱말('영 1 원히')·표면형 자신의 띄어쓰기 오검출('어디 든든한 곳'·'마스터 키우기')·이기다 극복 목록 밖 새 명사(유독가스·탄진·혹한·감기·긴밤)·승리 동의어(무찌르다·격파하다)·'이 겨우' 오검출·'모서리를 이겼다'·회전 뒤 초점 요소가 화면 밖인 관찰은 6차 팀장 결정 D1·D4·D5·D6·D7 과 최종 수정으로 해결되어 뺐거나 줄였다(§12.6·§12.7·§13.5). (c) 보수적 금지('언제까지 나 혼자')와 장소 '안' + 자동사는 6차 결정 D2·D3 으로 **유지**한다.
남은 것은 지금 동작을 회귀 테스트(`wave5.final`·`wave6.final` '알려진 한계', `wave6.parser` '알려진 대가')로 고정해 두었다.

| 항목 | 내용 | 근거 |
|---|---|---|
| 실기기·WebKit 미검증 | Android Chrome·iPad Safari 실기기, Safari(WebKit) 엔진은 한 번도 실행하지 않았다. 모든 기기 결과는 Chromium 158 에뮬레이션이다. 회전은 `setViewportSize` 로 뷰포트만 바꿨다(실제 방향 이벤트·주소창 변화·Safari 재배치 아님). 3장 긴 버튼 줄 수는 이 Linux 환경의 한글 글꼴로만 쟀다 | §10, 4차/e2e4 openIssues → PLAYTEST.md 인계 |
| (G') 남는 한계 — 금지 쪽 | (c)로 넘어간 자리가 표면형 끝부분 **그 자체**인 자연 문장은 의도적 분할과 낱말 수준에서 갈리지 않아 금지로 남는다 — '무엇이 든 항아리'·'어디에 든 어둠'·'무제 한 점'·'언제까지 나 혼자 새장을 들어야 하나'·'무엇이 나 대신 새장을 들었을까'(infinite), '광부들은 끝내 게 한 마리를 새장에 넣었다'(victory), '공간이 동해 같았다'(teleport), 'in finite time'·'end less'(infinite), '어린 이를 뽑듯'·'생존 자를 들고'(person). 모두 자동 채택이 아니라 금지(전시 제목 보존) 쪽. '나$'·'게$' 는 `wave5.parser.test.ts` 가 '…언제까지 나 담았다'·'무엇이 나 담았다'·'일을 끝내 고 쉬었다' 를 금지로 고정하고 있어 풀면 그 테스트와 부딪친다 — **6차 결정 D2 로 이 보수적 금지를 유지**(C6 관찰). 다음 어절의 품사(체언/용언)를 보는 규칙이 대안 | 5차/parser5·fixF notFixed, review5f R5F-GPRIME-C-NATURAL-FP, 6차 결정 D2 |
| 한 글자 어절 연속 | '그릇에 무 한 개를 담아 물을 날랐다' → infinite(낱자 띄어 쓰기로 봄), 붙여 쓴 '나무한그루' → infinite. 6차 D5 의 '무찌르'도 같은 (b) 규칙으로 '광부들은 꼬챙이로 무 찌르듯 새장 빗장을 열고 …'(무 = 채소)에 맞아 victory(R6-D5-MU-JJIREU-FP, nit · plausible — 미수정) | 4차/parser-lexicon notFixed, 6차/review6 |
| 잡음 낱말 보기의 범위 밖 — 금지 통과 | 6차 결정 D1·최종 수정으로 한글 없는 1~3글자 잡음(따로 떨어진 것·붙은 것·섞은 것)은 금지어 판정에서 지운다. 범위 밖: 4글자 이상 잡음('광부들은 영 1234 원히 새장에 어둠을 잡아두었다'·'영 1234원히'), NFKC 로 4글자 이상이 되는 기호('광부들은 새장으로 순간 ⅷ 이동했다' → viii), 한글 음절을 잡음으로 쓴 '영 흠 원히'는 금지가 아니다(R6-D1-SCOPE-RESIDUAL, nit — 결정 범위대로) | 6차/review6, fix6 |
| 잡음 낱말 보기의 대가 — 금지 쪽 | 결정 D1 문구대로 숫자를 지우면 한정사·한 글자 어절 + 떨어진 숫자 + 명사가 기존 금지 표면형과 같아진다 — '광부들은 모든 3 곳에 새장을 두었다'·'아무 2 곳이나'(infinite), '끝 3 장에서'·'새장 끝 2 장을 찢고'·'이 3 기는'(victory), '귀가 3 시간 전에'·'관 1 문 옆'(exit), '무 1 한 개를'(infinite)(R6-D1-NOISE-FP, nit · plausible). 6차 최종 `stripNoiseGaps` 의 단위 목록 밖 붙은 숫자 '이 2기는'·'관 1문'·'무 1한 개'도 금지(작업자 측정 — 인위적 문장). 모두 자동 채택이 아니라 금지(전시 제목 보존) 쪽. 대안(팀장 판단): '모든·아무·어떤·어느·무슨' 뒤 숫자 낱말은 지우지 않는 예외 — 대가로 '모든 1 것' 같은 끼워 넣기가 통과 | 6차/parser6 notFixed(D1-대가), review6, fix6 |
| 한글 꼬리 정확 일치 | (c) 분할 뒤 꼬리에 다른 글자를 붙인 꼴('새장은 어둠을 무엇이 나했다')은 통과한다 — 최종 수정 측정 split2 감싸기 2 에서 302건(모두 한글 꼬리 + '했다'). 조사·어미로 풀어 주면 자연 문장 오검출이 늘어 설계대로 유지 | 5차/fixF |
| 이기다·승리 동의어 극복 목록 | 화이트리스트 밖 목적어는 금지 — '시간을 이겨 냈다'. 6차 결정 D5 문구대로 무찌르다·격파하다·쳐부수다의 물체 목적어도 금지: '광부들은 새장으로 벽을 쳐부쉈다'·'청동판을 쳐부쉈다'·'그릇을 쳐부쉈다'(SPARSE → victory), '…어둠을 담아 바위를 격파했다'(dark_contain → victory)(대안: 물체 목적어 허용 목록 — 팀장 판단). 6차 결정 D6 문구대로 띄어쓰기를 빠뜨린 '갱도의추위를 이겨 냈다'도 '…의'가 든 합성 목적어라 금지. 6차 최종 나란히 쓰기 규칙의 보수적 금지: '갱도와 추위를 이겨 냈다'·'새장의 불씨와 추위를 이겨 냈다'. 모두 금지(전시 제목 보존) 쪽 | 6차/parser6 notFixed(D5-대가·D6-의-대가), fix6 |
| 극복 앞붙이·나란히 쓰기 — 금지 통과 | 상대를 기존 두 글자 이상 극복 대상 **앞에 붙여 쓴** '마왕추위를 무찔렀다'·'마왕서리를 이겨 냈다'·'마왕어둠을 이겼다'·'상대편어둠을 이겼다', '…하고'로 나란히 쓴 '마왕하고 추위를 이겨 냈다', 승부 맥락을 다른 어절에 둔 '시합에서 어둠을 이겼다'는 극복으로 허용된다(R6-WIN-OPPONENT-HIDDEN 남은 부분·R5-OVERCOME-COMPOUND-BYPASS 나머지). 5차 결정 3의 합성어 앞붙이 규칙(밤추위·칼바람·갱도추위)과 붙여 쓴 상대를 가를 수단이 없고, '…하고'는 용언('의지하고·위로하고')과 못 가른다. 999cbce 에서도 허용(회귀 아님). 대안: MULTI 앞붙이를 허용 목록(밤·새벽·갱도·칼·겨울 …)으로 — 5차 결정 3의 동작을 바꾸므로 팀장 결정 사항. 물리치다·꺾다('적을 물리쳤다'·'적을 꺾었다')·'때려부쉈다'는 결정 D5 로 승리 금지 사전에 없다 | 6차/fix6 notFixed, review6, 5차/review5p |
| 붙여 쓴 '이겨우'·'마스터키워' 풀림 | 6차 D6 의 같은 어절 뒤 글자 제외(`notNext` + `nextInWord`)가 '이'와 '겨' 사이 띄어쓰기를 보지 않아 붙여 쓴 '광부들은 새장으로 마왕을 이겨우 어둠을 잡아두었다'·'이겨우겨우'·'이겨우내', '새장을 마스터키워 문을 열었다'·'마스터키운'·'마스터키울'도 금지가 아니다(999cbce 는 금지 — R6-D6-NEXTINWORD-RELEASES-JOINED, nit · 회귀). '이겨우쭐했다'·'마스터키우'는 금지 | 6차/review6 |
| 장소 '안' 예외 범위 | 사전 유물 명사·`PLACE_NOUNS` 뒤 + 존재·위치 서술어(`LOCATIVE_PRED`)만 장소로 봄 — '어둠이 굴뚝 안 가득했다'(모르는 장소 명사)와 '어둠이 새장 안 웅크렸다'·'불씨가 새장 안 타올랐다'·'흙탕물이 그릇 안 출렁였다'·'맑은 물이 그릇 안 일렁였다'(목록 밖 자동사)는 '≠ 부정문' 안내(목적어 조사를 뺀 '새장 안 썼다'를 긍정으로 잘못 읽지 않으려는 선택). **6차 결정 D3 으로 유지**(자동사를 더하지 않음 — C6 관찰) | 4차/followup4 notFixed, 5차/fixF notFixed, 6차 결정 D3 |
| 슬롯 정규화의 'ㅡ' 줄표 | '새장ㅡ그릇에'처럼 ㅡ를 줄표로 쓰면 기본 정규화가 받침을 옮겨 유물을 놓친다(후보 1개, 기능 없음). 금지어 판정과는 무관, 대본 문장 불변 조건 때문에 건드리지 않음 | 4차/followup4 notFixed |
| 이중 부정·부정된 조건·붙여 쓴 종속 부정 | '담지 않을 수 없었다'·'담는 일 없이는 갱도에 들어가지 않았다'(5차 R5-NOMINAL-DOUBLE-NEG, nit)는 부정문(보수적). '불은 꺼지지 않았다'의 '꺼지'를 발동 조건으로 읽음(negated-trigger-clause). 띄어쓰기 없는 '…담아새지않게했다'는 종속 부정과 본동사 부정을 구별 못함(fused-subordinate-negation) | 3차/parser-judge, 4차/parser-lexicon notFixed, 5차/review5p |
| '귀가 후에도·전에도' | '그 뒤에도'로 흔히 쓰여 귀 + 가 문장과 갈라지지 않아 출구 금지에서 뺐다 — 붙여 쓴 '광부들은 새장에 불씨를 담아 귀가후에도 쉬었다'도 금지 아님(5차 최종 수정의 대가) | 5차/fixF |
| 투영 보기의 표시 글자 | 투영·접기 보기에서 찾은 금지어의 `forbidden[].text` 는 바뀐 글자('영1원히' → '영원히'). 사유·판정 영향 없음 | 4차/parser-lexicon notFixed |
| 결정으로 유지한 동작 | 5차 결정 4·5·6: 표시 이름은 가장 최근 승인 논문(또는 지층) 제목이 정하고 금지면 기본 이름(앞선 승인 제목으로 되돌아가지 않음 — 파서 오검출이 남은 낱말이 제목에 있으면 정당한 제목도 기본 이름), '빛을 튕겨'(냈다 없음) → 반사 후보 1개, '아이가 소리를 냈다'·'광부들은 큰 소리를 냈다' → 공명 후보 1개 자동 채택 가능. 사람이 낸 소리는 C6 관찰 항목 | 5차 팀장 결정, 4차/rules4·parser-lexicon·review4 |
| '…새장으로 어둠을 이겨냈다' | 금지가 풀리면서 동사 없이 새장+어둠 두 칸으로 어둠 담기 후보 1개(파서의 원래 해석 방식) — 자동 채택이 어색한지 C6 에서 본다 | 4차/parser-lexicon openIssues |
| 낮고 넓은 배치의 관찰 | 결정 7 범위 밖: 시험 단계 픽스처(fx=trial)는 앞쪽 행동이 비활성이라 첫 **활성** 행동 버튼이 863×360 에서 top 545(1.51화면, 4차 701). 관문 단계 '다음 장으로' 단추는 863×360 에서 363/415 로 첫 화면 바로 아래(4차 모양 유지 — 배너를 왼쪽 열에 넣으면 더 내려가 되돌림). 최종 적대 검토 관찰: App 863×360 연습에서 지도·지금 칸이 y=360 부터라 첫 화면에 지도가 없다, (세로 → 가로 회전 뒤 이동 버튼·소개 요약·지도 칸 초점이 화면 밖이던 관찰은 6차 결정 D7 로 해결), 개발 하네스 빠른 이동 링크 40×20px(하네스만, tutorial.css 미로드). 844×390 은 실제 기기 프로필이 아니라 Pixel 7 컨텍스트에서 뷰포트만 바꾼 값 | 5차/client5 notFixed(TRIAL-FIRST-ENABLED·GATE-ADVANCE-BELOW), review5f R5F-CLIENT-WIDESHORT-OBSERVATIONS |
| 데스크톱 3장 비활성 관문 버튼 높이 | 1280×800 넓은 배치 행동 열이 257px 로 휴대폰(298·328px)보다 좁아 '◇ … 동쪽 기둥으로 …' 비활성 버튼이 116px(라벨 3줄 + 이유 2줄). 줄바꿈·넘침·터치는 문제없음(관찰) | 4차/e2e4 notFixed |
| S7 준비 의존 | S7 준비(`ch3-prep.ts`)는 `scripts/lib/bots.ts`·`routes.ts`·`wsSeat.ts` API 를 쓴다 — 바뀌면 S7 이 깨진다 | 4차/e2e4 openIssues |
| 헤드리스 셸과 파비콘 | 기본 E2E(헤드리스 셸)는 `/favicon.ico` 를 요청하지 않아 404 점검은 `E2E_CHROMIUM_PATH`(전체 Chrome)일 때만 뜻이 있다. 실기기 탭 아이콘은 미검증 | 4차/e2e4 openIssues |
| 정설 일화의 현재형 화자 틀 | `content/functions.ts` 정설 일화 '학계는 … 관습으로 본다.' 는 게임 제목과 같은 현재형 화자 틀이라 시제 규칙에서 뺐다(통일하려면 콘텐츠 소유자 몫) | 4차/rules4 notFixed |
| RR-13 잔여 | 첫 시도와 자동 재시도가 모두 유실된 뒤 탭을 새로 고치거나 닫으면 nonce 가 메모리에서 사라져 그 좌석은 보관 기한까지 잠긴다(같은 탭 5분 안 재입장은 되찾음). nonce 를 저장소에 두지 않은 것은 좌석을 되찾는 비밀이기 때문 — sessionStorage 보관 여부는 팀장 판단 | 3차/room-server notFixed |
| 보안 난수원 없음 | `crypto.getRandomValues` 가 없으면 nonce 없이 보내는 예전 동작(재시도 없음). 현행 브라우저는 http LAN 에서도 있음 | 3차/room-server |
| 스키마 되돌리기 | v2 로 이전한 DB 는 v1 서버가 열지 않는다 — 되돌리려면 백업 필요 | 3차/room-server |
| rate_limited 중 재시도 | 주소가 막혀 있으면 맞는 nonce 재시도도 그 창 동안 막힌다(기존 정책 그대로, 클라이언트는 nonce 를 남겨 둠) | 3차/room-server |
| 개발 모드 추측 제한 | `npm run dev`(Vite 프록시 뒤)에서는 모든 접속이 127.0.0.1 로 보여 한 사람이 틀린 코드를 30번 넣으면 1분 동안 모두의 join 이 막힌다(`npm start` 직접 접속은 기기별 IP) | 2차/review-room |
| Origin 미검사·CSP 없음 | 팀장 결정과 사유는 DESIGN §15 | 2차/review-room |
| 영수증 누적 | 거부·낡음 포함 영수증이 commandId 마다 쌓이고 보관 기한 뒤 정리로만 줄어든다(좌석·방당 상한 없음) | 2차/review-room |
| 버전 번호 부수 채널 | 방 버전·tick 으로 미래가 과거 명령 횟수·시점을 안다 — 계약상 감수(DESIGN §15) | 2차/review-game·review-room |
| SQLite 내구성 | WAL + synchronous=NORMAL — 전원 장애 때 마지막 커밋이 되돌아갈 수 있다(클라이언트는 resume 으로 서버 기준에 다시 맞춤) | 2차/review-room |
| 최소 근거 문턱 | '울렸다' 한 낱말은 unknown — 문턱 2칸이 너무 엄격한지 C6 에서 확인 | 3차/parser-judge |
| 인물 기호 대표성 | 시설 기호가 없는 칸(1장 입구, 2장 마당)에서는 ☺ 가 칸 대표 기호(현재 위치일 때는 ⌂ 우선) — 지도 스크린숏 미확인 | 3차/rules-content |
| 회전 시험의 범위 | `past-layout.test`·`focus-keep.test`·`labels-ko.test` 의 회전·배치 항목은 순수 함수·소스 검사다(6차 D7 의 `isOutOfView`·`FocusSight` 도 순수 함수 + 소스 검사). 동작 근거는 E2E S4 와 작업자 Playwright 스크립트. **6차 D7(회전 뒤 초점 요소가 화면 안)은 E2E 점검이 아직 없다** — 클라이언트 작업자가 S4 `[R3-CLIENT-ROTATE-MOVE-FOCUS]` 단계에 `[D7-ROTATE-REVEAL]` error 점검(smooth 스크롤이 끝나도록 위치가 세 번 같을 때까지 기다리거나 `reducedMotion:'reduce'` 컨텍스트)을 제안했고 E2E 담당 몫이다. 실기기 회전(주소창·Safari 재배치)에서 nearest 스크롤이 어떻게 보이는지는 미검증 | 3차/harness-regression, 4차/harness4 notFixed, 6차/client6 requests |
| 대화가 열린 채 장이 바뀜 | 되감기 확인 대화 상태를 PastScreen 으로 올려, 대화가 열린 채 장이 바뀌는 드문 경우 대화가 남는다(관문은 과거만 누를 수 있어 실제로는 생기지 않음) | 3차/client-ux |
| 실제 서버 테스트 포트 재사용 | `session-errors` 의 실제 서버 테스트는 port 0 으로 띄운 서버를 같은 포트로 다시 켠다 — 그 사이 다른 프로세스가 포트를 잡으면 드물게 실패할 수 있다 | 3차/client-ux |
| 기각 심사서의 functionId | 중복 인용으로 기각된 심사서도 functionId·supportedActions 를 채운 채 verdict rejected — UI 가 기능 이름을 크게 보이면 헷갈릴 수 있다 | 2차/acceptance openIssues |
| 기능 표 `range` 필드 | 거리 규칙은 `engine/functions.ts` 에 기능별로 있고 표의 range 필드는 읽지 않는다 — 지금은 일치하나 표만 고치면 어긋날 수 있다 | 2차/spec-audit |
| meaningSource 'candidate' 검증 | 실제 파서 후보인지 확인하지 않는다(표시 전용, 상태·심사 영향 없음) | 2차/review-game |
| 파서 성능(병리 입력) | 4차: 3천 자 병리 입력에서 최대 120ms(28bd9ab 보다 2~14배) — rawText 200자 제한으로 실사용 15ms 미만. 5차: 200자 이내 병리 입력 26종 × 3장 + 퍼징 2만~3만 건 최대 5.3ms(tsx)·10.47ms·11.39ms(vitest 실행 중, 문서 재실행) — 3천 자 입력은 5차에 다시 재지 않았다. 6차: 일반 문장 0.34 → 0.35ms, 최악 표본('가 1 ' 반복 200자) 0.57 → 0.93ms(잡음 보기 두 개), review5 탐침 성능 묶음 최악 7.38ms(문서 재실행) | 4차/review4, 5차/review5p·fix5, 6차/review6, 문서 |

## 15. C6 — 사람 대상 재미·균형 검증 (인계)

- 상태: **— 미실시**. 이 저장소의 어떤 자동화도 C6 를 대신하지 않는다(명세: "단순 클릭 횟수로 재미를 결론내리지 않는다").
- 인계 문서: [`PLAYTEST.md`](PLAYTEST.md) — 목적, 준비(두 기기·서로 화면이 보이지 않게), 회차(역할 교대, 1회차 말 없이·2회차 말 허용), 관찰 기록지(빈 칸), 사후 질문, 판정 원칙, **자동 검증으로 정하지 못한 설계 문턱**(최소 근거 2칸·부정문 안내·의문문·기능 잔량 공유·3장 마지막 신호)과 **4차~6차 결정·개선의 사람 체감 확인**('우리' 허용, '목숨'·'이기다' 맥락과 5차·6차 극복 목록 보강·목록 밖 목적어, 6차 승리 동의어(무찌르다·격파하다·쳐부수다 금지, 물리치다·꺾다 허용), '언제나' 허용, 해석 불가 원문 제목이 유물 이름이 되는 점, 결정 5 '빛을 튕겨'·결정 6 사람이 낸 소리 공명, (G') 다글자 분할 금지와 남는 오검출('무엇이 든 항아리'·'무제 한 점' — 6차 결정 D2 로 '언제까지 나 혼자' 류 유지), 장소 '안' + 모르는 명사·자동사(6차 결정 D3 으로 유지), 잡음 낱말 우회(6차 결정 D1 로 금지)와 수량 숫자 대가, 가로 휴대폰 첫 행동·회전 뒤 초점 요소 스크롤(6차 D7)·금지어 오검출·읽은 칸 부족 안내).
- 실기기 점검(Android Chrome·iPad Safari, 세로/가로 × 레이아웃·터치·`<dialog>`·`100dvh`·가상 키보드·입력 확대·회전·인쇄·3장 긴 버튼(S7 이 에뮬레이션으로 잰 것과 비교)·외장 키보드·끊김 복귀·색 비의존·탭 아이콘)도 같은 문서의 '실기기 점검 인계' 표로 넘긴다(기록 칸 빈 채). 에뮬레이션 측의 점검 방법은 [`E2E.md`](E2E.md) §5.

## 부록 A. 자동 테스트 파일별 개수 (문서 재실행, `npx vitest run`, 2026-11-30 17:30 UTC)

49파일 1935개 모두 통과(실패 0). 5차 문서 재실행(47파일 1729개) 대비 새 파일 2개: `packages/game-cage/test/wave6.parser.test.ts`(131), `test/regression/wave6.final.test.ts`(62). 개수가 바뀐 파일: `apps/client/test/focus-keep.test.ts` 13 → 26. 기대가 바뀐 파일(개수 그대로): `test/regression/wave5.final.test.ts`(72 — D1), `test/regression/wave5.followup.test.ts`(174 — D4). 6차 하네스(최종 수정 전, 16:36 UTC)는 48파일 1873개(`wave6.final` 없음).

| 파일 | 통과/전체 | 파일 | 통과/전체 |
|---|---|---|---|
| `apps/client/test/announce.test.ts` | 6/6 | `packages/game-cage/test/wave3.parser.test.ts` | 134/134 |
| `apps/client/test/catalog-serialize.test.ts` | 18/18 | `packages/game-cage/test/wave3.rules.test.ts` | 14/14 |
| `apps/client/test/focus-keep.test.ts` | 26/26 | `packages/game-cage/test/wave4.parser.test.ts` | 196/196 |
| `apps/client/test/future-status.test.ts` | 19/19 | `packages/game-cage/test/wave4.rules.test.ts` | 15/15 |
| `apps/client/test/labels-ko.test.ts` | 1/1 | `packages/game-cage/test/wave5.parser.test.ts` | 262/262 |
| `apps/client/test/markup.test.ts` | 11/11 | `packages/game-cage/test/wave6.parser.test.ts` | 131/131 |
| `apps/client/test/past-layout.test.ts` | 17/17 | `packages/room-core/test/claim-nonce.test.ts` | 25/25 |
| `apps/client/test/past-ui.test.ts` | 79/79 | `packages/room-core/test/codes.test.ts` | 6/6 |
| `apps/client/test/separation.test.ts` | 10/10 | `packages/room-core/test/review.service.test.ts` | 27/27 |
| `apps/client/test/session-errors.test.ts` | 14/14 | `packages/room-core/test/service.test.ts` | 39/39 |
| `apps/client/test/tutorial.test.ts` | 12/12 | `test/acceptance/c1.test.ts` | 3/3 |
| `apps/server/test/claim-nonce.server.test.ts` | 12/12 | `test/acceptance/c2.test.ts` | 3/3 |
| `apps/server/test/review.client.test.ts` | 13/13 | `test/acceptance/c3.test.ts` | 4/4 |
| `apps/server/test/review.server.test.ts` | 11/11 | `test/acceptance/c4.test.ts` | 7/7 |
| `apps/server/test/server.test.ts` | 14/14 | `test/acceptance/c5.test.ts` | 12/12 |
| `packages/game-cage/test/engine.adapter.test.ts` | 5/5 | `test/regression/wave3.ws.test.ts` | 2/2 |
| `packages/game-cage/test/engine.routes.test.ts` | 9/9 | `test/regression/wave4.followup.test.ts` | 87/87 |
| `packages/game-cage/test/engine.rules.test.ts` | 24/24 | `test/regression/wave4.review.test.ts` | 39/39 |
| `packages/game-cage/test/judge.test.ts` | 28/28 | `test/regression/wave5.final.test.ts` | 72/72 |
| `packages/game-cage/test/parser.test.ts` | 50/50 | `test/regression/wave5.followup.test.ts` | 174/174 |
| `packages/game-cage/test/review.info.test.ts` | 65/65 | `test/regression/wave6.final.test.ts` | 62/62 |
| `packages/game-cage/test/review.parser.test.ts` | 73/73 | `test/replay/replay.test.ts` | 14/14 |
| `packages/game-cage/test/review.robust.test.ts` | 4/4 | `test/replay/report.test.ts` | 4/4 |
| `packages/game-cage/test/review.rules.test.ts` | 50/50 | `test/replay/tense.test.ts` | 16/16 |
| `packages/game-cage/test/views.test.ts` | 16/16 |  |  |
