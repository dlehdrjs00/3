# 자동 인수 테스트 (M1~M6)

ARCHITECTURE 6장의 인수 테스트 M1~M6을 **실제 분석기·실제 사전·실제 어댑터·실제 room-core**로 자동화한 결과다.
가짜 엔진(`fakeEngine.testutil.ts`의 가짜 분석기·가짜 사전)은 쓰지 않는다. 필요한 항목은 실제 WebSocket 서버까지 통과시킨다.
화면 동작(IME 조합, 칩·버튼, 레이아웃)은 이 문서가 아니라 [e2e.md](e2e.md)가 다룬다(아래 4절 검증 등급 표).

## 1. 실행

```bash
npx vitest run tests/acceptance      # M1~M6만(약 15초)
npm test                             # 전체(인수 테스트 포함, 약 20초)
```

- 마지막 실행: 2026-11-30(6단계 2차 뒤, 6.9절, Vitest 5.1.2·ws 8.23.1), 6개 파일 **122개 테스트 전부 통과**, 인수 테스트만 벽시계 약 11초.
  전체 `npx vitest run`은 17개 파일 **506개 테스트** 전부 통과, 약 17초.
  - 4단계에 회귀 테스트 파일 3개를 더했다: `review.test.ts`·`pure.test.ts`·`security.test.ts`.
  - 회귀 테스트: 재수정 6개, 9.3 마무리 12개, V1 재수정 9개, V1 마무리 5개, 6단계 2차 2개(`security.test.ts` 36 → 41 → 43개).
  - 나머지 늘어난 수는 클라이언트 트랙 테스트다.
  - CPU 4개를 다른 작업과 나눠 쓰는 환경이라 시간은 ±30% 흔들린다.
- 7단계 서버(좌석 복구, **7절**): 새 시험 39개(`roomCore.test.ts` +18, `apps/server/src/recovery.test.ts` 7, `tests/recovery.test.ts` 14). 서버 담당 파일만 덮어쓴 깨끗한 사본에서 19개 파일 545개 통과(7.6). 2차 재수정에서 `tests/recovery.test.ts`에 1개를 더했다(15개, 작업 트리 전체 22개 파일 579개 통과, 7.8). 최종 합계는 통합 검증 기록을 따른다.
- 실패하는 테스트 없음. `it.skip`·`it.fails`·완화한 기대값 없음.
- 4단계(ARCHITECTURE 9.1)로 기대가 바뀐 곳과 새 회귀 테스트는 **6절**에 모았다(서버 독립 검토 S1~S14·C18, 재검증 뒤 결정 9.3의 V1·V2·N5는 6.6절, V1의 남은 경로(프로토콜 프레임·쓰기 버퍼·HTTP 요청 홍수)는 6.7절, IP 1초 창 유지·HTTP 요청 본문·HTTP 시간 제한은 6.8절, 업그레이드 전 HTTP 연결 수는 6.9절).

### 1.1 실행 환경(모든 항목 공통)

| 항목 | 값 |
|---|---|
| Node | v22.23.5(내장 `node:sqlite`) |
| OS | Ubuntu 24.04.5 LTS, Linux 6.18 x86_64, CPU 4개(공유) |
| 테스트 도구 | Vitest 5.1.2(`environment: node`, 6.8부터. 그 전 기록은 3.2.7) |
| 분석기 | `packages/word-mass/src/analyzer/index.ts`의 `analyze`(규칙 `wm-rules-1`) |
| 사전 | `packages/word-mass/src/dict/registry.ts`의 `getCompiledDict`. 새 방 = `wm-dict-1.1`(이동 표제어 155개), 사전 고정 시험만 `wm-dict-1`(151개) |
| 방·원장 | `createRoomCore` + `createWordMassAdapter`(실제 분석기·사전 주입), SQLite `:memory:` |
| in-process | `tests/acceptance/helpers.ts`의 `makeRealHarness()` — 서버의 send 경로(room-core `command` → 어댑터 `handle`)를 그대로 부른다 |
| WebSocket | `apps/server/src/main.ts`의 `startServer({port: 0, host: '127.0.0.1', dbPath: ':memory:', clock, tickMs: 0, limits: RELAXED_LIMITS})`(실제 언어 엔진 연결). Node `ws` 클라이언트 2~4개 연결. tick은 `tickNow()`로 직접. 한 IP(127.0.0.1)에서 방을 많이 만들므로 시험용 넉넉한 제한(`apps/server/src/ws.ts` `RELAXED_LIMITS`)을 넘긴다(운영 기본값 `DEFAULT_LIMITS`는 그대로, 6절 S4·S5). M5 파일 잔존 검사만 `dbPath`에 임시 파일을 준다 |
| 시계 | `FakeClock`(시작 2026-11-30 12:00 UTC). 20분·24시간·6시간은 시계를 움직여 확인 |
| 클라이언트 미리보기 | 작성기(`apps/client/src/composer.ts`)와 같은 모듈·같은 순서: `analyze(원문)` → 뜻 선택을 구간으로(`resolveChoices`/`choicesFor`) → `analyze(원문, {choices})` → `preview {canonical, moves}` |

`packages/word-mass/src/adapter/testHarness.testutil.ts`의 `makeHarness`는 분석기·사전을 가짜로 고정하고 주입을 받지 않아서,
같은 모양의 실제 엔진 하니스를 `tests/acceptance/helpers.ts`에 따로 만들었다(엔진과 무관한 `FakeClock`·`mulberry32`만 가져다 쓴다).

### 1.2 파일

| 파일 | 내용 |
|---|---|
| `tests/acceptance/helpers.ts` | 실제 엔진 하니스, 클라이언트 미리보기, DB 관측(모든 TEXT 열 검색·잔액·원장), 원장 재생·영수증 독립 집계, WebSocket 클라이언트, 기준 대화·3.5 표·우회 표본 |
| `m1-ledger.test.ts` | M1 |
| `m2-insufficient.test.ts` | M2 |
| `m3-input.test.ts` | M3 + 사전 버전 고정(보너스) |
| `m4-concurrency.test.ts` | M4(고정 시드 1만 건 포함) |
| `m5-end-retention.test.ts` | M5 |
| `m6-golden.test.ts` | M6 |

### 1.3 산출물(커밋 대상 아님)

저장소 밖 **`<os.tmpdir()>/wm-acceptance/`**(이 환경에서는 `/tmp/wm-acceptance/`)에 실행할 때마다 다시 쓴다.

| 파일 | 내용 |
|---|---|
| `golden-moments.json` | M6: 카드 3종 × 2회차의 포기(giveup)·바꿔 쓴(rephrase) 순간(원문·코드·부족 목록·영수증 이동·after), 턴별 결과, 끝 잔액 |
| `m1-summary.json` … `m6-summary.json` | 항목별 관측 숫자(이 문서의 숫자는 여기서 옮겼다) |

원문은 사전에 들어 있는 시험 문장(예문·골든 대화)뿐이다.

## 2. 항목별 결과

### M1 기준 대화 — 통과

- **환경**: in-process(실제 엔진) + 실제 WebSocket 서버(두 연결).
- **입력**
  - 6장 기준 대화 9단계: ① A "저녁 먹었어?" ② B "응, 방금 먹었어" ③ A "조금만 더 기다려" ④ B "내가 얼마나 더 기다려야 해?" ⑤ A "미안해" → B "아직도 뭐가 미안한지 몰라?"
    ⑥ (A가 [사랑] 1개로 "사랑해, 진짜 사랑해" → 거절) → B "사랑해" → A "사랑해, 진짜 사랑해".
  - 대안: ④ 뒤 A "더 기다려", ⑤ 뒤 B "다 알아. 이리 와". 각각 **새 방(모든 표제어 1:1)**에서 처음부터 재생.
  - 3.5 표 입력 37줄(8장 추가 4줄 포함)을 **한 줄마다 새 방(1:1)**에서 A가 보냄. 뜻 선택 줄(사과 먹자·꺼져·불이 꺼졌어)은 먼저 뜻 없이, 다음에 표의 뜻으로.
- **관측**
  - in-process: 매 단계 뒤 DB 잔액 **155개 전체**가 표에서 계산한 값과 같음, 불변식 위반 행 0. 단계별 A:B — ① 저녁 0:2·먹다 0:2, ② 먹다 1:1, ③ 조금 0:2·기다리다 0:2, ④ 기다리다 1:1·조금 0:2,
    ⑤ 미안 0:2 → 미안 1:1·아직 2:0·모르다 2:0, ⑥ 거절 `INSUFFICIENT`(사랑 1:1 그대로) → 사랑 2:0 → 0:2. 대안 ④ 기다리다 0:2, 대안 ⑤ 미안 0:2·다·알다·오다 2:0.
  - 매 수락 단계의 영수증 `moves` = 보내기 전 미리보기, 영수증 `after` = 표.
  - "미안해하지 마" → 미리보기·영수증 모두 [미안]×1, B가 받은 [미안]이 A에게 돌아가 1:1.
  - 3.5 표 37줄: 수락 30줄(이동·`after` 0:2가 표와 같음, 저장 본문 = canonical — 제로폭 줄은 "사랑해"로 저장), `INSUFFICIENT` 1줄("사랑해, 진짜 사랑해": 필요 2·있음 1),
    `ANALYSIS_ERROR` 6줄(ㅅㄹㅎ=JAMO, saranghae=FOREIGN, 사랑해+U+2661=EMOJI, 사랑햏=UNREGISTERED, 4랑해=NUMBER_FORMAT, 일요일에 보자=UNREGISTERED). 서버 오류 코드·구간 = 화면 분석. 거절 줄은 전부 무변경.
  - WebSocket: create(카드 free-talk) → join(소문자 코드) → ready ×2(버전 4) → 9단계 send. 수락 8, 거절 1, 최종 버전 12, 약 0.1초.
    매 단계 양쪽 뷰 `pockets`(A의 mine/theirs, B의 mine/theirs) 155개 = DB = 표. B 화면 메시지 8개, 본문 = 보낸 문장.
- **판정**: 합격.

### M2 부족 → 문장 전체 거절 — 통과

- **환경**: in-process(실제 엔진).
- **입력**: [사랑] 1개인 A의 "사랑해, 진짜 사랑해" / B "사랑해" 뒤 같은 문장 / 일부만 부족한 문장 4개 / `wm_balances` 직접 UPDATE 7종·INSERT 2종.
- **관측**
  - 1개로 두 번: `INSUFFICIENT`, detail `{shortages:[{lexemeId:'사랑', need:2, have:1}]}`, `versionAfter` 4 = 처리 전 버전. 버전·잔액 155행·원장 0행·메시지 0개·손 내밀기 모두 그대로.
  - 서버 저장 원문 없음: 모든 테이블의 TEXT 열 **36개**(core_commands·core_rooms·core_seats·wm_balances·wm_ledger·wm_messages·wm_rooms·wm_signals)에서
    거절된 원문·그 일부를 검색해 0건. 저장된 거절 결과(outcome_json)에는 코드·부족 목록만.
  - 두 개 받은 뒤: 영수증 `moves [{사랑, 2}]`, `after {사랑: 0:2}`, 원장 행 1개(count 2, A→B). 그 뒤 A가 0개로 한 번 → `INSUFFICIENT`(need 1, have 0), 음수 없음.
  - 일부만 부족(모두 거절·무변경, 충분했던 낱말도 그대로): "저녁에 사랑해"(저녁 부족, 사랑 그대로) / "미안해, 저녁 먹고 조금만 기다려"(미안 부족, 나머지 4개 그대로) /
    "기다려 줘서 고마워"(고맙다 부족) / "조금만 더 기다려 줘. 미안해"(기다리다·조금 부족, 미안 그대로).
  - CHECK 제약: 음수 A·음수 B·총량 1·총량 3·한쪽만 빼기·0에서 빼기·전체 갱신 UPDATE와 2:1·-1:3 INSERT 모두 `CHECK constraint failed`, 행 무변경. 제약을 지키는 0:2 UPDATE는 허용(제약은 불변식만 막는다).
- **판정**: 합격.

### M3 입력 — 통과

- **환경**: in-process(실제 엔진). IME는 4절 참조.
- **입력·관측**
  - 동형어: "사과 먹자"·"사과가 좋아"·"꺼져"·"불이 꺼졌어" — 뜻 없으면 `SENSE_REQUIRED`(detail의 구간·후보 = 화면 분석, 후보 사과#과일/사과하다, 꺼지다#불/꺼지다#사람), 무변경.
    후보마다 새 방에서 고르면 수락되고 **고른 뜻만** 0:2, 다른 뜻은 1:1. 후보가 아닌 뜻([사랑]) → `SENSE_INVALID` `{invalid:[{start:0,end:2,lexemeId:'사랑'}]}`, 무변경.
  - 하다 결합(뜻 선택 없이 확정): 사과할게·먼저 사과할게·사과하고 싶어 → [사과하다], 사랑하지 마·사랑해 → [사랑], 미안해하지 마 → [미안], 걱정하지 마 → [걱정].
  - 서버 거절·무변경 12개: ㅅㄹㅎ·ㅇㅇ·ㅋㅋㅋ(JAMO), saranghae·love you·한자+해·히라가나·전각 로마자(FOREIGN), 사랑해+U+2661·이모지 두 개·"사랑해 ^^"(EMOJI).
  - 응답칩 ㅋㅋ·ㅎㅎ·ㅠㅠ: 수락 3, 이동 0, 원장 0행, 잔액 155개 그대로, 버전은 한 번에 +1. "사랑해 ㅋㅋ"는 [사랑]×1만.
  - 정규화: 완성형 / 분해형(NFD 자모 7개) / `String.normalize('NFD')` / U+200B / U+FEFF / U+2060+U+200D / U+3164 — 7가지 모두 canonical "사랑해", 영수증 [사랑]×1·after 0:2, 저장·표시 본문 "사랑해".
    긴 문장("아직도 뭐가 미안한지 몰라?")의 NFD·제로폭 변형도 원문과 같은 3개 이동, 저장 본문은 원문.
  - **표시한 분석 = 실제**: 코퍼스 415문장 = 사전 예문 310 + 카드 openers 9 + 골든 턴 51 + 연습 턴 8 + 3.5 표 37. 뜻 선택이 남는 6문장은 후보마다 변형(12개).
    문장(변형)마다 새 방 421개에서 A가 클라이언트 미리보기를 담아 send. 같은 표제어를 두 번 쓰는 3문장은 B가 먼저 그 낱말을 건네 2개를 만든 뒤 보냄(건네기 3회).
    결과: 수락 415, 그중 영수증 `moves` ≠ 미리보기 `moves` **0건**, 저장 본문 ≠ 화면 canonical 0건. 분석 오류 6문장(3.5 표의 오류 줄)은 서버 `ANALYSIS_ERROR`의 코드·구간이 화면 분석과 전부 같음. 약 1.1~1.5초.
  - **미등록 우회 불가**: `tests/bypass.test.ts`가 `ok=false`로 고정한 입력 표본 **67개**(숫자 어절·조사 닫기·용언 닫기·쪼개기·숫자 끼우기·조사만·보조 전용·남은 자모·원문자·결합 기호·한자)를
    화면 미리보기로 한 번, "이동 없음"이라고 속인 미리보기로 한 번(134회) 서버 send 경로로 보냄 → **134회 전부 `ANALYSIS_ERROR`**, 오류 코드 = 화면 분석, 방 상태(버전·잔액·원장·메시지·손 내밀기) 그대로.
  - IME: send 페이로드에 `isComposing`·`composing` 필드를 붙여도 서버는 무시하고 원문을 다시 분석한다. 조합 중 글자가 섞인 "고마"+ㅇ → `ANALYSIS_ERROR`(UNREGISTERED·JAMO),
    완성된 "고마워" → 수락([고맙다]×1). 저장 결과에 조합 필드 없음. **서버는 조합 상태를 모른다 — 최종 권한은 서버 분석이다.**
    "조합 중 Enter로 보내지 않음"은 클라이언트 동작이라 자동 테스트로는 확인하지 않는다 → [e2e.md](e2e.md) E2(CDP IME 조합 흉내: 조합 중 Enter·확정 직후 Enter 발송 없음, 메시지 4 = send 명령 4).
  - 사전 버전 고정(보너스): `allowDictOverride`로 만든 `wm-dict-1` 방(잔액 행 151, 주머니에 [택시] 없음)에서 "택시 타고 갈게" → 화면 분석·서버 모두 `UNREGISTERED [0,2]`,
    detail `{errors:[{code:'UNREGISTERED',start:0,end:2}]}`. 화면이 새 사전으로 잘못 분석해 보내도 서버가 방 버전으로 다시 분석해 거절, 무변경.
    현재 버전 방(`wm-dict-1.1`, 155행) → 수락, 가다·타다·택시 각 1, 영수증 `dictVersion` wm-dict-1.1. 허용이 꺼진 서버에서 버전 지정 → `INVALID_OPTIONS`.
- **판정**: 합격.

### M4 동시성·중복·재접속 — 통과

- **환경**: in-process(실제 엔진) + 실제 WebSocket 서버 2대(시간 시험은 전용 서버·전용 시계).
- **입력·관측**
  - 같은 버전 두 좌석(in-process, 순서 고정): A 수락 → B `STALE_VERSION` detail `{expectedVersion: v, currentVersion: v+1}`, 무변경, 진 쪽 응답에 최신 뷰(버전 v+1, 메시지 1). 새 버전으로 다시 보내면 수락.
  - 같은 버전 두 좌석(WebSocket, `Promise.all`로 거의 동시에) **20회**, 보내는 순서를 번갈아: 매번 정확히 1개 수락·1개 `STALE_VERSION`(versionAfter v+1), 이긴 쪽 순서 `ABABABABABABABABABAB`
    (먼저 서버에 커밋된 쪽이 이김), [고맙다]는 매번 한 번만 이동, 불변식 위반 0.
  - 같은 좌석 두 연결: A 좌석 키로 resume 두 번(연결 2개, 둘 다 좌석 A·버전 v) → 같은 v로 동시에 "미안해" → `['STALE_VERSION', 'ok']`, [미안] 한 번만 이동, 메시지 1. 원래 탭 포함 세 연결 모두 v+1 뷰를 받음.
  - 응답 유실(WebSocket): A가 send를 보내고 서버가 결과를 저장한 것을 확인한 뒤 응답을 읽지 않고 연결을 끊음 → 그 사이 B가 보내 버전 4→6 → 새 연결로 resume(좌석 A) →
    **같은 commandId·같은 옛 버전(4)**으로 재전송 → `duplicate: true`, outcome = 처음 저장된 outcome, 응답 버전 6, 방 상태 그대로, 그 commandId의 메시지 1개·원장 2행, 저녁 0:2(한 번만).
    in-process에서도 버전이 두 번 바뀐 뒤 3회 재전송 → 매번 duplicate·처음 outcome(STALE 아님). 거절(INSUFFICIENT)도 최종 결과라 잔액이 생긴 뒤 같은 commandId로 재전송해도 처음 거절 그대로, 새 commandId면 수락.
  - 종료 직전 재접속(WebSocket, 전용 시계): 시작 뒤 19분 57초에 A 연결 끊김(B 화면 A 미접속) → resume → 좌석 A, `endsAt` 같음, `serverNow` = 서버 시계, **남은 시간 3000ms**(끊기 전과 같음), B 화면 A 접속.
    그 자리에서 "고마워" 수락, 3초 뒤(20분) send → `ROOM_CLOSED`.
  - **고정 시드 1만 건**(아래 표): 매 명령 뒤 불변식 검사 10,000회(위반 0)와 모델 비교, 250건마다 155개 전체 잔액·메시지 수 비교 40회.
    방 10개 끝마다 원장 행을 처음(1:1)부터 재생 = DB 잔액 = 모델, 영수증별 원장 행(표제어·개수·송수신·commandId·사전 버전) 일치, 영수증 이동 합 = 원장 합, 종료 집계 = 영수증 독립 계산.
- **판정**: 합격.

#### 고정 시드 1만 건의 구성

- 시드 `20261130`(mulberry32), **방 10개 × 1,000건** = 10,000건, `room-core.command`(in-process 서버 send 경로), 명령마다 시계 +20ms. 방마다 끝에 `end` 1건(집계 확인용, 1만 건에 넣지 않음).
  4단계 전에는 방 5개 × 2,000건이었다. 방당 메시지 상한 300개(S6)가 생기면서 그 구성에서는 방마다 뒤쪽 send의 대부분이 `MESSAGE_LIMIT`(1,418건)가 되어 섞임이 줄어서 방을 나눴다
  (방마다 수락 send 207~237개, 상한에 닿지 않음. 상한 자체는 6절 S6 테스트가 고정한다. 모델은 상한에 닿으면 `MESSAGE_LIMIT`를 기대한다).
- 명령 고르기: send 50% / 중복 commandId 재전송 14% / ack 12% / signal 10% / withdrawSignal 6% / hideSignal 5% / ready·selectCard 3%.
- send 문장: 사전 예문 36%(310문장), 골든 턴 20%(51턴, 정해진 choices), 무료 문장 12%(응·ㅋㅋ·ㅎㅎ·ㅠㅠ·그런 거 아니야·4랑 해·486 …12개), 거절 문장 14%(우회 표본 67개 + ㅅㄹㅎ·saranghae 등 6개), 동형어 18%(8문장).
  동형어는 70% 바른 뜻, 15% 뜻 없음(→ SENSE_REQUIRED), 15% 후보 아닌 뜻(→ SENSE_INVALID). 5%는 NFD로, 5%는 첫 글자 뒤에 U+200B를 넣어 보냄.
  6%는 미리보기 이동을 조작(→ PREVIEW_MISMATCH), 10%는 1~3 낮은 expectedVersion(→ STALE_VERSION).
- 중복 재전송: 앞서 보낸 명령 하나를 골라 같은 commandId에 다른 페이로드·낮은 버전으로, type은 send·signal·end·ack·처음 type 중 무작위.
  **처음 type과 같으면** 언제나 처음 outcome 그대로(duplicate), **다르면** 오류 `COMMAND_ID_REUSED`(4단계 S11, 저장·변경 없음). 두 경우 모두 방 상태 그대로.
- 손 내밀기 모델: 받은 사람이 숨긴 (요청자, 낱말)은 그 판 동안 숨김 유지(4단계 S9) — 거두고 같은 낱말로 다시 내밀면 숨긴 채로, 다시 숨기기는 `NO_SIGNAL`.
- 모델: 순수 원장(`ledger/pure.ts`의 checkMoves/applyMoves)과 같은 분석(`analyze`)으로 기대 코드(STALE → MESSAGE_LIMIT → 분석 오류 → SENSE_INVALID → SENSE_REQUIRED → PREVIEW_MISMATCH → INSUFFICIENT → 수락)를 미리 정하고 서버 결과와 비교한다.

| 결과 | 건수 | 결과 | 건수 |
|---|---|---|---|
| send 수락 | 2,260 | 중복 재전송(같은 type → 처음 outcome) | 500 |
| send INSUFFICIENT | 1,221 | 중복 재전송(다른 type → COMMAND_ID_REUSED) | 919 |
| send ANALYSIS_ERROR | 608 | ack 수락 / UNKNOWN_SEQ | 582 / 634 |
| send STALE_VERSION | 509 | signal 수락 / SIGNAL_ACTIVE / UNKNOWN_LEXEME | 353 / 548 / 85 |
| send PREVIEW_MISMATCH | 217 | withdrawSignal 수락 / NO_SIGNAL | 345 / 225 |
| send SENSE_REQUIRED | 125 | hideSignal 수락 / NO_SIGNAL | 152 / 325 |
| send SENSE_INVALID | 113 | ready·selectCard NOT_LOBBY / STALE_VERSION | 250 / 29 |
| send MESSAGE_LIMIT | 0 | 합계 | 10,000 |

방별: 수락 send 236·227·218·227·207·228·220·237·232·228, 원장 행 327·337·283·334·298·319·306·327·341·327, 이동 개수 328·338·285·334·298·320·308·329·341·327,
집계 줄 122·125·114·132·120·114·113·128·117·117. 약 9~11초.

같은 구성의 가짜 엔진판(`packages/word-mass/src/adapter/atomicity.test.ts`, 고정 시드 1만 건)도 같은 이유로 방 10개 × 1,000건으로 나누고, 중복 재전송·숨김 모델을 같은 방식으로 바꿨다(MESSAGE_LIMIT 0건을 단언).

### M5 손 내밀기·즉시 종료·집계·원문 삭제·보관 — 통과

- **환경**: in-process(실제 엔진, 테스트 시계) + 실제 WebSocket 서버(`log` 옵션 없이 띄워 기본 `console.log`를 쓰게 하고 `console.log/info/warn/error/debug`를 가로챔).
- **입력·관측**
  - 손 내밀기: A [미안]에 손 내밂(버전 4 그대로) → B 무시하고 "고마워"(버전 5, [고맙다]만 2:0) → B 숨김(B 화면에서만 사라짐, A는 자기 요청을 계속 봄, A 뷰에 숨김 여부 없음, 버전 5) → A 거둠(버전 5).
    [미안] 끝까지 1:1, 바뀐 표제어는 [고맙다] 하나, 원장 1행. 손 내민 채 20분 만료 → 집계 줄은 [고맙다]뿐(강제 양도 없음).
  - 몰아서 반환: A가 세 메시지로 저녁·먹다·조금·기다리다·미안을 보낸 뒤 B가 "미안해, 저녁 먹고 조금만 기다려" 한 메시지로 다섯 개를 되돌림 → 수락, 155개 모두 1:1.
    집계 5줄 모두 A→B 1·B→A 1·반환 1·왕복, 한 방향 목록 비어 있음.
  - 즉시 종료: B end → 이후 send(양쪽)·ack·signal·end 모두 `ROOM_CLOSED`, 양쪽 뷰 phase ended·메시지 0, `ended {reason: manual, by: B, purgeAt = 종료 + 24h}`.
    WebSocket: A end → B에게 ended 뷰가 발행되고(메시지 0, by A) B의 send `ROOM_CLOSED`.
  - 경합(커밋 순서): in-process — end 먼저면 send 거절(**옛 버전이어도 ROOM_CLOSED**, 4단계 S10 전에는 STALE_VERSION), 최신 버전도 ROOM_CLOSED·집계 0줄, send 먼저면 집계에 [사랑] B→A 1.
    WebSocket 8판(end·send를 거의 동시에, 시작 순서 번갈아): `send→end` 4판(send versionAfter v+1, end v+2, 집계에 포함), `end→send` 4판(end v+1, send는 같은 옛 버전이어도 `ROOM_CLOSED`, 최신 버전으로 다시 보내도 ROOM_CLOSED, 집계 제외).
  - 집계 = 독립 계산: 11턴(거절 1) 대화 → 수락 영수증 10개로 따로 계산한 줄과 같음(표제어 10줄: 왕복 4 — 기다리다·먹다·미안 각 1/1/반환 1, 사랑 A→B 2·B→A 1·첫 방향 B→A·반환 2 — 한 방향 6: 먼저·모르다·사과하다·아직·저녁·조금),
    총 이동 A→B 9·B→A 6, 메시지 A 5·B 5, 끝 잔액 = 종료 직전 DB, cardId·사전·규칙 버전·시작·종료 시각·reason manual·endedBy A. 집계 키는 계약 키만.
  - 원문 즉시 삭제: 보낸 7문장(제로폭·NFD 포함)과 그 canonical(서로 다른 문자열 9개)을 모든 TEXT 열 36개에서 검색 — 종료 전 7건(전부 `wm_messages.text`, 검색이 작동함을 확인), **종료 직후 0건**
    (`core_commands.outcome_json`·`wm_rooms.aggregate_json` 포함). 종료 직후 그 방의 wm_messages·wm_ledger·wm_signals·wm_balances 0행, 남는 것은 방 행(집계)과 core 좌석·명령 기록(원문 없음).
  - 20분·남은 1분: 시작 뒤 19:00, 19:59.999에 보내기 수락(강제 없음, phase active). 20:00 정각 tick 전 send `ROOM_CLOSED`, 뷰 메시지 이미 0. tick → `ended {reason: expired, by: null, purgeAt = 만료 + 86,400,000ms}`,
    집계 = 두 영수증 독립 계산, 원문 0건. 20분이 지난 뒤 tick 전에 B가 end → reason expired(누가 끝냈는지 기록 안 함).
    WebSocket에서도 20분 tick → B에게 expired 뷰(집계 내일·연락), 24시간 tick → 두 연결에 `gone`.
  - 24시간: 종료 직후 core_rooms 1·core_seats 2·core_commands 4·wm_rooms 1. 종료 + 24h − 1ms tick → 남음(집계 조회 가능). 종료 + 24h tick → 모두 0, 뷰 null, resume `ROOM_NOT_FOUND`,
    명령 `ROOM_NOT_FOUND`, DB 전체에서 방 ID·코드 0건.
  - 6시간 로비: 상대가 오지 않은 로비와 둘 다 들어왔지만 시작하지 않은 로비 — 생성 + 6h − 1ms tick → 남음, 6h 시점 입장 `ROOM_CLOSED`, 6h tick → 둘 다 삭제(core·wm 표 0행).
  - 서버 로그: WebSocket 시나리오에서 보낸 원문(수락·거절·깨진 JSON 프레임 안의 글 포함)을 가로챈 콘솔 출력에서 검색 → 0건.
    로그가 실제로 나오는 오류 경로도 지나가게 했다(시험용으로 방의 사전 버전을 없는 값으로 바꿔 send → `[ws] 처리 오류 t=cmd code=INTERNAL`). 가로챈 줄 1개, 코드만 있고 원문 없음.
    4단계(S7)부터는 사전을 불러올 수 없어도 20분 tick이 **실패하지 않고** 방을 닫는다(`만료 처리 실패` 로그 0줄): 원문·원장·손 내밀기·잔액 행 0, 상대 뷰 ended(expired),
    집계 표제어는 id로 대신(내일·연락), 모든 TEXT 열에서 원문 0건. 4단계 전에는 이 경로에서 tick마다 `만료 처리 실패`가 찍히고 원문이 무기한 남았다.
  - **파일 수준 잔존(4단계 S1)**: 실제 서버를 임시 **파일 DB**(서버의 `openDb`: `journal_mode=wal`, `secure_delete=1` 확인)로 띄워 WebSocket 두 연결로 기준 대화 9단계(수락 8·거절 1) →
    종료 전에는 `.sqlite`/`-wal` 바이트에서 원문을 찾음(검사가 작동함을 확인) → **end 직후 `.sqlite`·`-wal`·`-shm` 바이트에 5자 이상 원문·canonical 6개 모두 0건** →
    집계 JSON은 남아 있음 → 24시간 tick(삭제) 뒤 집계 JSON·원문 0건 → 서버를 닫은 뒤에도 0건. (짧은 원문 '미안해'·'사랑해'는 다른 바이트와 우연히 겹칠 수 있어 바늘에서 뺐다.)
  - 평가 문구: 종료 뷰(양쪽)·집계 JSON에서 사전 낱말(주머니 키·표제어 — 예: 이동어 [용서])을 뺀 나머지와, 종료 화면 소스(`apps/client/src/ended.ts`, 주석 제외)에
    용서·화해·점수·승패·승리·패배·이겼·등급·순위·우승·score·winner·loser 없음.
- **판정**: 합격.

### M6 골든 대화·2회차 — 통과

- **환경**: 실제 WebSocket 서버(두 연결), 카드마다 새 방.
- **입력**: `DictDef.cards[*].golden` 그대로(카드 3종 × 17턴 = 16 수락 + giveup 1). 뜻 선택 턴(apology-night "사과는 알겠어…", free-talk "저녁으로 사과 먹었어"·"사과? 그게 저녁이야?")은 golden의 choices를
  클라이언트와 같은 방식으로 구간 선택으로 바꿔 보냄. 1회차가 끝나면 A가 end → A가 `create {rematchOf: 옛 방}` → B가 옛 방 뷰의 `rematchCode`로 입장 → 둘 다 시작 → 같은 골든 다시.
- **관측**(1회차·2회차 같음)

| 카드 | 수락 | 좌석 순서 | 포기(giveup) | 바꿔 쓴 순간(rephrase) |
|---|---|---|---|---|
| last-train | 16 | AB×8 | #4 A "조금만 더 기다려 줘" → `INSUFFICIENT` [조금] need 1·have 0, 무변경 | #5 A "잠깐만 더 기다려 줘. 거의 다 왔어" → 수락, 거의·기다리다·다·오다·잠깐 각 1 |
| apology-night | 16 | AB×8 | #6 A "미안해. 진짜 미안해" → `INSUFFICIENT` [미안] need 2·have 0 | #7 A "연락 안 한 건 내가 잘못했어. 내 탓이야" → 수락, 연락·잘못·탓 |
| free-talk | 16 | AB×8 | #10 A "나는 피곤해서 그냥 자고 싶어" → `INSUFFICIENT` [피곤] need 1·have 0 | #11 A "나는 힘들어서 그냥 자고 싶어" → 수락, 그냥·자다·힘들다 |

  - 모든 수락 턴의 영수증 `moves` = 미리보기, 매 턴 불변식 위반 0, 16턴 뒤 서버 잔액 = 원장 재생 = 영수증으로 다시 계산한 잔액 = 양쪽 화면 주머니.
  - 1회차 종료 집계 메시지 수 A 8·B 8, 종료 뒤 메시지 0행. 새 판: 다른 roomId, 카드 유지, B 뷰에 새 코드, 새 방 **phase lobby·메시지 0·주머니 155개 모두 1:1·원장 0·명령 기록 0**.
  - 2회차: 턴별 결과·이동·거절 위치·끝 잔액(1:1이 아닌 표제어 last-train 22개, apology-night 22개, free-talk 18개)이 1회차와 똑같다.
  - 새 판 규칙: 앉아 있지 않은 연결의 rematchOf → `REMATCH_FORBIDDEN`, 이미 새 판이 있으면 `REMATCH_EXISTS`(안내에 새 코드).
  - 기록: `<os.tmpdir()>/wm-acceptance/golden-moments.json`(6회 재생 각각의 giveup·rephrase 순간과 전체 턴). 카드 한 판 약 50~70ms.
- **판정**: 합격.

## 3. 같은 기준을 다른 층에서 본 곳

| 기준 | 이 문서(자동, 서버·엔진) | e2e.md(브라우저 에뮬레이션) |
|---|---|---|
| 기준 대화 여섯 단계 | M1(in-process + WebSocket) | E1 |
| IME 조합 중 오발송 없음 | 서버는 조합 상태를 모름(M3) | E2 |
| NFD·제로폭 | M3 | E2(붙여넣기) |
| 두 탭·같은 버전 경합·응답 유실 | M4 | E4·E5 |
| 종료 직전 재접속·만료·24시간 | M4·M5 | E6 |
| 손 내밀기 | M5 | E7 |
| 골든 대화·새 판 | M6 | E8 |
| 사전 버전 고정 | M3 | E11 |

## 4. 검증 등급

| 대상 | 등급 | 근거 |
|---|---|---|
| 원장 규칙(1:1 지급·쓴 횟수만큼 이동·부족 시 전체 거절·음수 없음·DB CHECK) | **자동·실제 코드로 검증** | M1·M2·M4(1만 건) |
| 분석기 판정이 서버 최종 권한(미리보기 = 영수증, 조작한 미리보기 거절, 우회 표본 거절) | **자동·실제 코드로 검증** | M3(코퍼스 415문장·421방, 우회 67×2) |
| 동형어 뜻 선택·하다 결합·초성·외국어·이모지·응답칩·NFD·제로폭(서버 판정) | **자동·실제 코드로 검증** | M3 |
| 동시 송신·같은 좌석 두 연결·중복 commandId·종료 직전 resume(서버 판정) | **자동·실제 코드로 검증**(실제 WebSocket, 로컬 루프백) | M4 |
| 즉시 종료·경합·집계·원문 삭제(테이블 수준)·20분·24시간·6시간·로그 | **자동·실제 코드로 검증**(테스트 시계) | M5 |
| 골든 대화·2회차(입력부터 영수증까지, 서버 쪽) | **자동·실제 코드로 검증** | M6 |
| 화면 칩·발송 버튼 비활성·이동 내역 문구·주머니 칩 애니메이션 | 에뮬레이션(e2e 문서 참조) | E1·E8 |
| IME 조합 중 Enter 무시·확정 직후 보호 | 에뮬레이션(e2e 문서 참조) | E2(CDP 조합 흉내) |
| 휴대폰 자동완성·두 탭 UI 잠금·끊김 배너·재방문 | 에뮬레이션(e2e 문서 참조) | E3·E4·E5 |
| 레이아웃·44px·키보드 조작 | 에뮬레이션(e2e 문서 참조) | E9 |
| 실제 한국어 IME(Gboard·삼성·iOS·macOS·Windows) | 미검증 — 사람·실기기 필요 | |
| iPad Safari·Android Chrome 실기기, WebKit | 미검증 — 사람·실기기 필요 | |
| 실제 네트워크 전환(와이파이↔LTE)·백그라운드 탭 정지 뒤 복귀 | 미검증 — 사람·실기기 필요 | 자동 테스트는 로컬 루프백에서 연결을 끊고 다시 붙였을 뿐 |
| 처음 온 두 사람이 규칙을 이해하고 2회차를 원하는가(체감) | 미검증 — 사람 필요 | 자동 테스트는 2회차가 기술적으로 깨끗이 시작되는지만 확인. 사람 검수는 playtest.md |
| SQLite 파일 바이트 수준 삭제(WAL·빈 페이지) | **자동·실제 코드로 검증**(4단계 S1) | M5 파일 수준 검사 + `apps/server/src/security.test.ts`(종료 뒤·24시간 삭제 뒤·닫은 뒤 `.sqlite`·`-wal`·`-shm` 바이트 검색 0건) |
| 대입·자원 고갈 제한(IP당 연결·join 실패·방 생성, 연결당 빈도, 좌석당 명령·방당 메시지 상한) | **자동·실제 코드로 검증**(로컬 루프백 한 IP, 제한 시계 주입) | 6절 S4·S5·S6. 역방향 프록시 뒤 여러 사용자가 한 IP로 보이는 배치는 미검증(한 호스트·LAN 전제) |
| 여러 서버 프로세스가 한 DB를 쓰는 배치 | 미검증 | 서버 커밋 순서는 단일 프로세스(동기식 node:sqlite)를 전제로 한다(ARCHITECTURE 4.1) |

## 5. 관찰(합격 기준 밖, 제품 코드는 고치지 않음)

> 아래 1~3은 3단계에서 적은 관찰이다. **4단계(ARCHITECTURE 9.1)에서 모두 고치고 회귀 테스트로 고정했다**: 1 → S1, 2 → S12, 3 → S10(6절).

1. **(4단계 S1에서 고침) SQLite 파일에 지운 원문 바이트가 남는다.** 실제 서버 설정(`apps/server/src/app.ts` `openDb`: 파일 DB, `journal_mode=WAL`, `secure_delete` 꺼짐)과 같은 파일 DB에서
   메시지를 보내고 `end`한 뒤 파일 바이트를 UTF-8로 검색하면, 행은 지워졌지만 원문이 `-wal` 파일에 남고, 체크포인트 뒤에는 본 DB 파일의 빈 페이지에 남는다(파일을 닫은 뒤에도).
   `PRAGMA secure_delete = ON`을 켜고 `PRAGMA wal_checkpoint(TRUNCATE)`를 하면 두 파일 모두에서 사라지는 것을 확인했다(체크포인트 전에는 WAL에 여전히 남음).
   합격 기준(모든 테이블 TEXT 열)은 만족하므로 테스트로 고정하지 않았다. 보고서 bugsForOthers에 재현과 제안을 적었다.
2. **(4단계 S12에서 고침) 거절 상세가 클라이언트가 보낸 표제어 id를 그대로 저장한다.** `SENSE_INVALID`의 `invalid[].lexemeId`와 손 내밀기 `UNKNOWN_LEXEME`의 `lexemeId`는 클라이언트 입력(최대 128자)을 검증 없이 되돌려 주고
   `core_commands.outcome_json`에 24시간 남는다. 정상 클라이언트는 사전 id만 보내므로 메시지 원문이 들어갈 일은 없지만, 고친 클라이언트는 임의 글을 종료 뒤까지 남길 수 있다(재현: choices의 lexemeId에 글을 넣어 send → end → outcome_json에서 그 글 검색 1건).
3. **(4단계 S10에서 고침) end와 send가 거의 동시이고 end가 먼저 커밋되면** send는 `ROOM_CLOSED`가 아니라 `STALE_VERSION`을 받는다(계약 2번: 버전 검사가 어댑터 판단보다 먼저). 판정(집계 제외)은 맞고,
   최신 버전으로 다시 보내면 `ROOM_CLOSED`다. 클라이언트가 이때 "상대가 먼저 보냈어요"류 안내를 띄우더라도 곧 ended 뷰로 바뀌는지는 e2e 쪽에서 볼 일이다.

## 6. 4단계 회귀 테스트(ARCHITECTURE 9.1 — 서버 독립 검토 S1~S14, 클라이언트 검토 C18)

검토자의 재현 스크립트(3단계 스냅숏 `ea43b94` 대상)를 회귀 테스트로 옮겨 고정했다. 같은 스크립트의 사본을 현재 코드(import 경로만 `/home/user/3`로 바꿈,
제한에 걸려 응답이 오지 않는 줄은 응답 코드를 세도록 고침)로 다시 돌린 결과도 함께 적는다.

### 6.1 항목별 테스트

| ID | 고친 곳 | 회귀 테스트(파일 › 테스트) | 현재 코드에서 검토자 재현 다시 돌린 결과 |
|---|---|---|---|
| S1 파일 잔존 원문 | `apps/server/src/app.ts` `openDb`: `PRAGMA secure_delete = ON`. `room-core`: 방을 닫거나(end의 closesRoom, tick의 closed) 지운(purge) 트랜잭션 커밋 뒤 트랜잭션 밖에서 `PRAGMA wal_checkpoint(TRUNCATE)`(`:memory:`는 할 일 없음). 재수정(6.5 N2·N3): 체크포인트는 기다리지 않고 미완이면 tick마다 재시도, 옛 서버가 남긴 빈 공간은 처음 열 때 한 번 VACUUM | `apps/server/src/security.test.ts` › S1(openDb 파일 DB: 종료 전 검출 → 종료 뒤 `.sqlite`·`-wal`·`-shm` 0건 → 24h 삭제 뒤 집계 JSON 0건 → 닫은 뒤 0건) / `roomCore.test.ts` › S1(닫기·삭제 뒤 `-wal` 0바이트) / `m5` › 파일 수준(실제 엔진·WebSocket) | r1: `secure_delete = 1`, 종료 직후 `.sqlite`·`-wal`(0바이트) 원문 없음, 서버 종료 뒤도 없음(전: WAL·본 DB 모두 발견). 감도 확인: 같은 시나리오에서 secure_delete만 끄면 `.sqlite`에서 원문을 찾는다 |
| S2 종료 뒤 명령 기록 | `room-core`: commit `closesRoom`·tick `closed`면 같은 트랜잭션에서 그 방의 `outcome_json`을 `{commandId,type,status,code,versionAfter,at}`로 줄이고, 닫는 명령 결과는 그 뒤 저장. 어댑터: end → `closesRoom: true`, tick → `closed` | `roomCore.test.ts` › S2(closesRoom·tick closed, 키 순서, 다른 방 무영향, 종료 뒤 재전송 = 축소 결과) / `review.test.ts` › S2(즉시 종료·20분 만료) | r2: 종료 뒤 send 행 4개 모두 receipt·detail 없음(`undefined`), 23시간 뒤에도 축소된 채(전: `[먹다×1, 저녁×1]`, `INSUFFICIENT {사랑 need 4}`, `PREVIEW_MISMATCH {미안, 사과하다}`) |
| S3 숨김 부채널 | `apps/server/src/ws.ts`: 연결마다 마지막 발행 뷰 지문(sha256, 방 버전 + serverNow를 0으로 바꾼 뷰). 같으면 발행 생략. 다른 방·좌석으로 다시 묶이면 지문 초기화. cmdResult 뷰는 그대로 | `security.test.ts` › S3(B 숨김 → A에 view 0개, A 거둠·같은 낱말 다시 내밀기 → B에 0개, 메시지는 둘 다 받음 / 새 연결은 처음 발행을 받음) | r3: A가 받은 view 숨김 전 5 → 숨김 후 **5**(전: 5 → 6) |
| S4 초대 코드 대입 | `ws.ts`: IP당 join 실패(ROOM_NOT_FOUND·ROOM_FULL·ROOM_CLOSED) 1분 10회 → 창이 지날 때까지 **조회 없이** `RATE_LIMITED`, 연결당 실패(제한 거절 포함) 20회 → 연결 닫음(1008) | `security.test.ts` › S4(같은 IP 다른 연결도 막힘, 맞는 코드여도 좌석 안 줌, 창 지나면 입장, 20회째 1008) | r4 (c): 새 연결 하나로 5,000건 → 응답 20건(ROOM_NOT_FOUND 10·RATE_LIMITED 10) 뒤 연결 1008로 닫힘, 빈 좌석 획득 0(전: 5,000건 0.12초) |
| S5 자원 고갈 | `ws.ts`: IP당 동시 연결 50(넘으면 error RATE_LIMITED 뒤 1013), 연결당 토큰 버킷 20·초당 5(ping 제외, 형식 오류 메시지도 1개), IP당 방 생성 10분 20개(만들어진 방만 셈). `room-core`: 좌석당 저장 명령 `MAX_COMMANDS_PER_SEAT`(2000) → `TOO_MANY_COMMANDS`(저장 안 함). 재수정(6.5 N1·N4): IP 공용 버킷·끊긴 연결 잔량 이어받기, 상한에 닿아도 방을 닫는 명령은 처리 | `security.test.ts` › 기본값 = 9.1, 생성 창(연결 둘로 나눠도 IP 단위, 21번째 RATE_LIMITED, 창 지나면 다시), 토큰 버킷(reqId 포함·저장 안 함·ping 제외·0.5초 뒤 같은 commandId 수락), 연결 상한(1013, 하나 닫으면 다시), TOO_MANY_COMMANDS·COMMAND_ID_REUSED error 응답 / `roomCore.test.ts` › S5(2000개 뒤 거절, 중복 재전송·다른 좌석 그대로) | r4 (a): 한 연결 3,000건 → 방 20개, 나머지 RATE_LIMITED(전: 3,000개). (b) 끝난 방에 5,000건 → ROOM_CLOSED 5·RATE_LIMITED 4,995, core_commands 6행(전: 5,001행) |
| S6 메시지 폭주 | 어댑터 send: 방 메시지 수(`next_seq − 1`)가 `MAX_MESSAGES_PER_ROOM`(300)이면 `MESSAGE_LIMIT`(버전 검사 뒤, 분석 앞) | `review.test.ts` › S6(300개 뒤 거절·무변경·STALE 우선·ack·end는 그대로) | r6: 한 연결 무료 메시지 2,000건 → 수락 19·RATE_LIMITED 1,981, B 뷰 8KiB(전: 2,000건 수락, 뷰 537KiB, 누적 9.2MiB) |
| S7 사전 없이 종료 | 어댑터 finalize: 사전을 못 불러오면 {방의 사전·규칙 버전, 빈 표제어 표}로 집계(표제어 이름 = id) 후 원문·원장·손 내밀기(숨김 기록)·잔액 삭제. 뷰도 사전 없이 만든다(주머니 키는 잔액 행·집계 줄, dictHash '') | `review.test.ts` › S7(tick·end 둘 다) / `adapter.test.ts` › 만료 실패 격리(실패 원인을 쓰기 실패 흉내로 바꿈) / `m5` › 로그 경로 | r7: 30일 뒤 방 삭제까지 완료, 남은 원문 0, tick 실패 로그 0회(전: 30일 뒤에도 active·원문 남음·end INTERNAL) |
| S8 죽은 새 판 코드 | `wm_rooms.rematch_room_id`(멱등 마이그레이션 + 색인). 새 판 방이 지워지면(tick purge) 옛 방의 새 판 정보를 비우고 changed(버전+1·뷰 재발행). `REMATCH_EXISTS`는 새 판 방이 아직 있을 때만 | `review.test.ts` › S8(6시간 로비 삭제 → rematchCode null·버전+1·알림·다시 열기 / 옛 스키마 DB 마이그레이션 두 번·id 없는 옛 기록) | r8 (4): 옛 방 rematchCode **null**, 새 판 다시 열기 성공(전: 죽은 코드 표시, REMATCH_EXISTS) |
| S9 숨김 정책 | `wm_signal_hides`(방, 요청자, 낱말). 숨기면 기록, 같은 (요청자, 낱말)로 다시 내밀면 숨긴 채로 저장. 다른 낱말은 보임. 종료(deleteLiveRows)·삭제 때 지움 | `review.test.ts` › S9(거두고 다시 내밀어도 숨김, 다시 숨기기 NO_SIGNAL, 다른 낱말·반대 방향은 보임, 종료 때 기록 0 / 새 판에는 기록 없음) / M4·원자성 1만 건 모델 | r8 (5): 다시 내민 뒤 B 뷰 theirs **null**(전: 다시 나타남) |
| S10 늦은 전송 코드 | 어댑터 `isClosed`(종료·서버 시각 만료). `room-core`: 중복 확인·상한 뒤, 새 버전이 필요한 명령이면 버전 검사 전에 `ROOM_CLOSED`(결과 저장) | `roomCore.test.ts` › S10 / `review.test.ts` › S10(send·ready·selectCard, tick 전 만료, 로비는 버전 검사) / `adapter.test.ts`·`m5` 경합(기대를 ROOM_CLOSED로 고침) | r8 (3): 종료 전 버전 send → **ROOM_CLOSED**(전: STALE_VERSION) |
| S11 commandId 재사용 | `room-core` 중복 확인: 저장된 type과 다르면 RoomError `COMMAND_ID_REUSED`(저장 안 함), ws는 error 응답 | `roomCore.test.ts` › S11 / `review.test.ts` › S11 / `security.test.ts` › error 응답 / M4·원자성 1만 건(다른 type 재전송 919건·가짜 엔진판도 같은 방식) | r8 (2): 같은 id로 end → 오류 COMMAND_ID_REUSED, 방 active(전: duplicate=true로 send 결과 반환) |
| S12 detail의 임의 문자열 | 어댑터: signal `UNKNOWN_LEXEME`은 detail 없음, `SENSE_INVALID`는 사전에 있는 id만(없으면 구간만), `SENSE_REQUIRED` 후보도 사전 id만, 분석기가 낸 사전 밖 이동 id도 detail 없음 | `review.test.ts` › S12(signal·SENSE_INVALID, core_commands에 글 없음) | r8 (6): signal 거절 detail `undefined`, core_commands에 그 글 없음(전: 저장) |
| S13 프로토타입 키 | `ledger/pure.ts`: 잔액은 자기 속성으로만 읽음(`Object.hasOwn`, 없는 환경에서는 같은 뜻의 `hasOwnProperty.call`), 잔액 객체는 null-prototype. 시그니처 그대로(연습 모드 공용) | `packages/word-mass/src/ledger/pure.test.ts`(5개: checkMoves·applyMoves·invariantViolations·annotate, `__proto__`가 실제 id여도 이동) | r10: constructor·toString·__proto__·hasOwnProperty 모두 `ok:false`(have 0), applyMoves 예외(전: ok:true, 잔액 오염) |
| S14 입력 타입 | `ws.ts`: create(gameId)·join(gameId·code)·resume(gameId·roomId·reconnectKey)가 문자열이 아니면 `BAD_REQUEST` | `security.test.ts` › S14(10가지 입력 → BAD_REQUEST, 오류 로그 0줄) | r9: `{"gameId":{"toString":1}}` → BAD_REQUEST, 로그 `[]`(전: INTERNAL + `[ws] 예기치 못한 오류 t=create`). 경로 탈출·64KiB·이상 페이로드 결과는 전과 같음 |
| C18 보안 헤더 | `apps/server/src/http.ts`: 모든 응답에 `Content-Security-Policy`(9.1의 값. 9.3 N5부터 connect-src는 요청 Host로 만든다, 6.6)·`X-Content-Type-Options: nosniff`·`Referrer-Policy: no-referrer`(+ 기존 `X-Frame-Options: DENY`). 빌드 전 안내 페이지의 인라인 `<style>` 제거 | `security.test.ts` › C18(index·SPA 폴백·자산·404·healthz·/ws 426 모두 / 안내 페이지) | 아래 6.2 |

### 6.2 빌드된 클라이언트가 CSP 아래에서 도는지(C18)

- 환경: 실제 서버(`startServer`, **운영 기본 제한값**, `:memory:`)가 그때 있던 `apps/client/dist`(클라이언트 트랙이 10:24에 빌드한 것, 경쟁을 피하려고 사본)를 제공, 포트 8841·8842.
  전역 Playwright Chromium 두 컨텍스트(A = Pixel 7, B = 1280×800).
- 순서: 방 만들기 → 코드 입장 → 둘 다 시작 → A "저녁 먹었어?" 보내기(B 수신) → B Enter로 답장(A 수신) → 받은 낱말 칩 → 지금 끝내기(확인 대화상자) → 양쪽 집계 영수증 → 새 판 열기 → 60초 연습 화면.
- 관측: 응답 헤더 CSP = 9.1 값, nosniff, no-referrer. **콘솔 메시지 0개(`Content Security Policy`·`Refused to` 0건, error·pageerror 0건)**.
- `apps/client/smoke.mjs --no-build`(클라이언트 트랙 소유, 확인만, `SMOKE_PORT=8843`, 서버는 `main.ts` 직접 실행 = 운영 기본 제한값): **통과 61, 실패 0**(콘솔 오류 없음 포함).

### 6.3 기대가 바뀐 기존 테스트(이유는 각 테스트 주석에)

| 테스트 | 전 | 후 | 근거 |
|---|---|---|---|
| `adapter.test.ts` › 즉시 종료 · `server.test.ts` › WebSocket 왕복 | 종료 뒤 같은 commandId 재전송 = 처음 outcome(영수증 포함) | 축소된 outcome(receipt 없음, duplicate=true) | S2 |
| `adapter.test.ts` › end와 send 경합 · `m5` › 경합(in-process·WebSocket 8판) | 종료 전 버전 send = STALE_VERSION(또는 둘 중 하나 허용) | ROOM_CLOSED로 고정 | S10 |
| `adapter.test.ts` › 만료 처리 실패 격리 | 사전 없음으로 실패를 만듦 | 종료 기록 쓰기 실패 흉내(사전 없음은 이제 성공해야 함, S7 테스트로 옮김) | S7 |
| `m5` › 로그 경로 | tick에서 `만료 처리 실패` 로그 | 로그 0줄, 사전 없이 닫히고 원문 삭제 | S7 |
| M4·원자성 고정 시드 1만 건 | 5방 × 2000건, 다른 type 재전송도 처음 outcome, 다시 내민 손은 보임 | 10방 × 1000건, 다른 type은 COMMAND_ID_REUSED, 숨긴 (요청자, 낱말)은 숨김 유지 | S6·S11·S9 |
| `tests/acceptance/helpers.ts` `startRealServer` · `server.test.ts` · `e2e/harness.ts` | 제한 없음 | `limits: RELAXED_LIMITS`(한 IP에서 방을 많이 만드는 시험용). 운영 기본값은 그대로 | S4·S5 |
| `security.test.ts` › 운영 기본값 | 9.1의 8개 값 | 9.1 값 + IP 공용 버킷 `ipBucketCapacity: 60`·`ipRefillPerSecond: 20`(`RELAXED_LIMITS`에도 넉넉한 값) | N1(6.5) |
| `security.test.ts` › S5·S11 좌석당 명령 상한 | 상한에 닿은 B의 `end` → `TOO_MANY_COMMANDS` | 방을 닫는 `end`는 처리·저장(상한 + 1), 그 밖의 명령(ack·두 번째 end)은 `TOO_MANY_COMMANDS` | N4(6.5) |
| `security.test.ts` › 운영 기본값 | 9.1 값 + IP 공용 버킷 | + V1의 `pingBucketCapacity`·`pingRefillPerSecond`·`maxFramesPerSecond`·`maxBytesPerSecond`·`maxIpFramesPerSecond`·`maxIpBytesPerSecond`·`floodPenaltyMs`·`maxPayloadBytes`(값은 6.6) | V1(6.6) |
| `security.test.ts` › C18 두 개 | 응답 CSP = 9.1의 정확한 값(`connect-src 'self'`) | 응답 CSP = 요청 Host로 만든 값(`connect-src 'self' ws://127.0.0.1:<포트> wss://127.0.0.1:<포트>`). 9.1의 값은 Host가 없거나 형식이 틀릴 때의 값(`CONTENT_SECURITY_POLICY`)으로 그대로 고정 | N5(6.6) |
| `security.test.ts` › S5 토큰 버킷 | "ping은 제한하지 않는다" | ping은 토큰 버킷에서 쓰지 않는다(V1의 ping 버킷은 이 시험의 `RELAXED_LIMITS`에서 넉넉한 값). 테스트 내용은 그대로 | V1(6.6) |

### 6.4 E2E(참고, 클라이언트 트랙 소유)

e2e/out을 건드리지 않으려고 저장소를 심볼릭 링크로 비춘 스크래치 사본에서 `node e2e/run.mjs --no-build`를 한 번 돌렸다(서버 하니스는 `RELAXED_LIMITS`).
13개 중 11개 통과. 실패 2개는 서버 명령 전 화면 단계다 — E8: 첫 카드 16턴 뒤 '지금 끝내기' 확인 대화상자 탭 시간 초과(대화상자 배경만 보이고 버튼이 보이지 않음),
E9: 휴대폰 대화 화면 메시지 영역 비율(19%·12%, 기준 40%). 둘 다 클라이언트 트랙이 같은 시각에 고치던 파일(dialogs.ts·styles.css 등)에서 생긴 것으로 보여 서버 결함으로 보지 않았다.

### 6.5 재검증 뒤 재수정(독립 검증 담당이 '아직 열림'으로 판정한 S5·N1~N5)

검증 담당의 재현 스크립트(`scratchpad/verify-server/`, 현재 코드 대상)를 그대로 다시 돌려 사실임을 먼저 확인한 뒤 고쳤다.
고친 뒤 같은 스크립트를 다시 돌린 결과와, 고친 부분만 되돌린 사본에서 새 테스트가 실패하는지(감도)도 적는다.

| ID | 고친 곳 | 회귀 테스트(파일 › 테스트) | 재현 다시 돌린 결과(전 → 후) |
|---|---|---|---|
| N1·S5 다시 붙기로 빈도 제한 우회 | `ws.ts`: (1) 끊긴 연결의 버킷 잔량을 IP 상태에 남기고(같은 IP에서 가장 적은 잔량, 시간만큼 다시 참) 같은 IP의 새 연결은 그 잔량에서 시작. (2) IP 공용 토큰 버킷(기본 용량 60·초당 20): ping을 뺀 모든 메시지(create·join·resume·cmd)는 연결 버킷과 IP 버킷에서 하나씩 쓰고, 어느 하나라도 비면 `RATE_LIMITED`(어느 쪽에서도 쓰지 않음) | `security.test.ts` › N1 다시 붙기(운영 기본값, 제한 시계 고정: 10번 다시 붙으며 재전송 19건씩 → 처리 **19**·RATE_LIMITED 180, 다른 IP는 따로, 1초 뒤 5개) / N1 IP 공용 버킷(연결 셋의 합이 용량 6을 못 넘음, 새 연결의 create도 RATE_LIMITED, ping 제외, 다른 IP 따로, 0.5초 뒤 1개) / 운영 기본값 | `s5_bypass` (2) 다시 붙기 반복: 299~311건/초·RATE_LIMITED 0·55MiB/초·피해자 ping p50 34ms → **13건/초**(첫 버킷 20 + 초당 5, 3초 창)·RATE_LIMITED 71,412·피해자 p50 0.2ms. (3) 연결 49개 × 다시 붙기: 318~342건/초·피해자 p50 106~115ms → **19건/초**(IP 버킷)·피해자 p50 0.6ms·p99 15.6ms. (1) 한 연결 파이프라인은 그대로 19건. 감도: 이어받기·IP 버킷을 끈 사본에서 N1 두 테스트 실패(처리 190건) |
| N2 체크포인트가 서버를 멈춤·재시도 없음 | `room-core` `checkpoint()`: 체크포인트 동안만 `busy_timeout`을 0으로 낮췄다가 되돌림. 결과 행(busy, log)을 보고 끝나지 못했으면(busy=1·WAL 남음·예외) 미완 표시 → `tick()`마다 다시 시도(닫거나 지운 방이 없어도) | `roomCore.test.ts` › N2(다른 연결이 읽는 중 닫기 < 1초·busy_timeout 5000 복원·-wal 남음 → 읽기 끝난 뒤 tick 한 번에 -wal 0바이트, 끝나면 표시 지움) / `security.test.ts` › N2(openDb 파일 DB, 무작위 한글 20문장: end < 1초 → 읽기 끝난 뒤 tick 한 번에 `.sqlite`·`-wal`·`-shm` 조각 0) | `s_atomic` 5번: end 처리 5,016ms → **3~4ms**. 사본에 tick 한 번을 더한 스크립트(`scratchpad/fix2/n2_ckpt_tick.ts`): 읽기 끝난 뒤 tick → -wal 조각 300/300 → **0**. 감도: 옛 체크포인트로 되돌린 사본에서 두 테스트 실패(5,014ms) |
| N3 수정 전 서버가 남긴 빈 공간 | `app.ts` `openDb`(파일 DB): `srv_meta` 표시가 없으면 한 번 `VACUUM`(살아 있는 행만 옮겨 써서 옛 빈 페이지·페이지 안 빈 칸이 사라짐) 뒤 표시. 기동 때마다 `wal_checkpoint(TRUNCATE)`(비정상 종료가 남긴 WAL). 실패하면 표시 없이 그대로 열고 다음 기동 때 다시 | `security.test.ts` › N3(secure_delete 끈 옛 설정으로 무작위 한글 30문장 종료 → `.sqlite`에서 검출(감도) → openDb로 열자마자 0, 표시 `1`, 끝난 방·집계는 그대로, 닫은 뒤 0, 두 번째 열기는 VACUUM 안 함) | `s1_legacy`: 새 서버로 연 뒤 freelist 7 → **0**, 방 3개 종료·24시간 삭제 뒤 `.sqlite` 조각 680/1200 → **0/1200**, 닫은 뒤 0. 감도: 정리를 끈 사본에서 N3 실패(조각 280개) |
| N4 상한에 닿은 좌석은 end도 못 함 | `room-core` command: 상한에 닿으면 어댑터가 **방을 닫는 커밋(closesRoom)** 을 낼 때만 처리·저장, 그 밖의 결과(닫힌 방·버전 불일치·어댑터 거절·닫지 않는 커밋)는 전체 롤백 뒤 `TOO_MANY_COMMANDS`(저장 안 함). 방은 한 번만 닫히므로 좌석당 저장은 최대 상한 + 1. 계약 핵심 규칙 2의 문구 변경을 팀장에게 요청함 | `roomCore.test.ts` › N4(markClose·inc·거절·버전 불일치 모두 되돌림, close는 수락·저장 2001, 닫힌 뒤 재전송 duplicate·새 명령 TOO_MANY_COMMANDS, 다른 좌석은 ROOM_CLOSED 결과) / `security.test.ts` › S5·S11(WebSocket: ack 거절, end 수락·phase ended, 두 번째 end 거절, 재전송 duplicate) | `s_misc` 'S5 좌석당 저장 명령 상한 경계': 상한 뒤 A의 end(새 commandId) TOO_MANY_COMMANDS → **accepted**(B의 send는 이제 닫힌 방이라 rejected). 2000번째 수락·2001번째 거절·중복 재전송은 그대로 |
| N5 옛 Safari의 CSP `connect-src 'self'` | 이 라운드에서는 고치지 않음(9.1의 정확한 값은 팀장 결정). 팀장이 9.3에서 결정해 **6.6절에서 고쳤다** | — | 계약 변경 요청으로 넘김: WebKit 버그 201591은 235873(“CSP: Improve compatibility of source matching”, 2022년 1~4월 패치)의 중복으로 닫혔다. 어느 Safari에서 고쳐졌는지는 확인하지 못했다(bugs.webkit.org가 세션 네트워크 밖) |

- 운영 기본 제한값으로 도는 `apps/client/smoke.mjs --no-build`(클라이언트 트랙 소유, 확인만, `SMOKE_PORT=8843`, 그때의 `apps/client/dist`): **통과 61, 실패 0**(재접속·같은 commandId 재전송·콘솔 오류 없음 포함).
  검증 담당의 `s_normal_play`(운영 기본값, 20분 정상 대화·다시 붙기 9번): 양쪽 send 150건씩 수락, 늦게 수락된 send 0, 남은 대기 0. `s45_limits`: 결과 그대로(방 20개, join 대입 20건 뒤 1008, 51번째 연결 1013, ping 2만 건 모두 pong).

### 6.6 4단계 재검증 뒤 결정(ARCHITECTURE 9.3) — V1·V2·N5

재검증 담당의 새 결함 V1(처리 비용 폭주, 보통)·V2(정리 표시의 틈, 사소)와 팀장 결정 N5(CSP connect-src)를 고쳤다.
재현 스크립트는 원본을 고치지 않고 사본(`scratchpad/fix3-server/`)으로 돌렸다. 감도는 저장소 사본(`scratchpad/fix3-server/sens/`)에서 고친 부분만 되돌려 확인했다.

| ID | 고친 곳 | 회귀 테스트(파일 › 테스트) | 재현 다시 돌린 결과(전 → 후)·감도 |
|---|---|---|---|
| V1 처리 비용 폭주 | `apps/server/src/ws.ts`: (1) **ping 버킷**(연결당 용량 10·초당 1, 넘으면 `RATE_LIMITED` reqId 포함·연결 유지). (2) `JSON.parse` **전에** 1초 고정 창으로 프레임 수·바이트를 연결(2000프레임·1MiB)과 IP 전체(4000프레임·2MiB)에서 센다. 넘으면 **오류 응답 없이** close 1008 `flood`, 읽기를 멈추고(`pause`) 250ms 뒤 `terminate`. 그 IP는 `floodPenaltyMs`(5초) 동안 새 연결을 받지 않는다(`app.ts`가 업그레이드 전에 HTTP 429로 끊음, 이미 열린 같은 IP 연결은 그대로. 6.7부터는 TCP 연결을 받자마자 끊는다). 로그는 코드만(`[ws] 처리 비용 폭주(프레임 홍수)로 연결을 닫음 code=1008`, IP 없음). (3) WebSocket `maxPayload` 64KiB → **32KiB**(`maxPayloadBytes`), 받기 오류(1009 등) 뒤에는 250ms 뒤 `terminate`(ws의 30초 닫기 대기 동안 상대 바이트를 읽고 버리지 않게) | `security.test.ts` › V1 7개: ping 버킷(3개 뒤 RATE_LIMITED, 1초 뒤 다시 / 운영값에서 20초마다 ping + 복귀 ping 두 번씩 30주기·연속 10개 모두 pong) / 연결 창(51번째 프레임에 1008, 응답 50개·오류 응답 0, 같은 IP 새 연결 429·다른 IP 열림·먼저 열린 같은 IP 연결 그대로, 5초 뒤 열림, 로그 한 줄) / 창 갱신·바이트 상한 / IP 창(연결 셋 합 30 뒤 넘게 만든 연결만 1008, 다른 IP 따로) / 운영값 작은 ping 2만 개(응답 ≤ 2000, pong 10, 429) / **정상 클라이언트 최대 버스트**(아래) / maxPayload(이론상 최대 정상 send 프레임 처리, 32KiB+1 → 1009·연결 정리) | `v_flood_proc` 사본(운영 기본값, 서버·공격자·피해자 별도 프로세스, 공격 4초): 다른 IP 피해자 ping p50 **444~940ms → 0.4~0.8ms**, send p50 **439~940ms → 1.2~1.9ms**, 공격 연결을 서버가 닫음 **0 → 모든 경우**(아래 표). 감도: 프레임 계량·ping 버킷을 끈 사본에서 V1 7개 중 5개 실패(최대 버스트·maxPayload는 정상 경로 확인이라 통과) |
| V2 정리 표시의 틈 | `apps/server/src/app.ts` `openServerDb`(`openDb`는 DB만 돌려주는 얇은 포장): 표시 확인은 `sqlite_master` 조회로만(쓰기 없음) → 표시가 없으면 **`VACUUM`을 표시 테이블 생성보다 먼저** → 기동 체크포인트는 기다리지 않고(busy_timeout 0) 결과 행(busy·log)을 본다 → **VACUUM과 체크포인트가 둘 다 끝났을 때만** 표시를 남긴다. 체크포인트가 끝나지 못하면 `checkpointPending`을 돌려주고 `startAppServer`가 room-core에 넘긴다. room-core(`roomCore.ts`): 옵션 `checkpointPending`(첫 tick부터 재시도), `onCheckpointed`(체크포인트가 끝날 때마다 알림 → 서버가 그때 표시를 남김) | `security.test.ts` › V2 두 개(옛 설정 DB + **다른 프로세스**(자식 node)의 읽기 트랜잭션 → 기동 < 2초, 표시 없음, `-wal` 조각 0 → 읽기 끝난 뒤 첫 tick(종료·삭제 없음)에 `.sqlite`·`-wal` 조각 0·표시 `1`·집계 그대로 → 다음 기동은 할 일 없음 / 표시가 있는 DB의 비정상 종료 `-wal` + 읽기 → `checkpointPending: true` → 첫 tick에 `-wal` 0바이트) / `roomCore.test.ts` › V2(옵션 없으면 tick이 체크포인트 안 함, 있으면 읽는 중엔 기다리지 않고 미완 → 읽기 끝난 뒤 첫 tick에 0바이트·알림 1번, 끝난 뒤 다시 안 함, 방 닫기 때도 알림, 알림 쪽 예외는 명령에 번지지 않음) | `v_n3` (b) 사본 + 실제 서버 조립판(`v2_n3b.ts`, 읽기는 별도 프로세스): 기동 **5,047ms → 9ms**, 기동 직후 `-wal` 조각 **180 → 0**, 표시 **'1'(정리 안 됐는데) → 없음**, 읽기 끝난 뒤 첫 tick에 `.sqlite` 조각 **880 → 0**·표시 `1`(전: tick 3번 뒤에도 880/180). (a)·(c)는 전과 같음((c) 쓰기 잠금 중 기동은 VACUUM이 busy_timeout 5초를 기다린 뒤 실패, 표시 없이 열리고 다음 기동에 정리). 감도: 옛 순서·옛 표시로 되돌리면 V2 두 개 실패(표시 `'1'`, `checkpointPending` 없음), 순서만 되돌리면 첫 번째가 실패(`-wal` 조각 180), room-core 옵션을 무시하면 room-core V2 실패 |
| N5 CSP connect-src | `apps/server/src/http.ts`: 요청마다 `securityHeaders(req)`. Host가 `^[A-Za-z0-9.-]+(:\d{1,5})?$` 또는 대괄호 IPv6 `^\[[0-9A-Fa-f:.]+\](:\d{1,5})?$`이고 260자 이하면 `connect-src 'self' ws://<Host> wss://<Host>`, 아니면(없음 포함) `connect-src 'self'`만(`CONTENT_SECURITY_POLICY`, 9.1 값). 나머지 지시어 7개는 9.1 그대로 | `security.test.ts` › N5 두 개(맞는 Host 7종·틀린 Host 18종의 정확한 값, 지시어 8개 이름·순서 고정 / 원시 HTTP 요청으로 Host에 공백·세미콜론·따옴표·쉼표·추가 출처를 넣어도 `/`·`/healthz`·404 모두 9.1 값, Host 없는 HTTP/1.0도 9.1 값, LAN IP·IPv6·이름은 그 Host) / C18 두 개(기대를 새 형식으로) | Playwright(전역 Chromium, 그때의 `apps/client/dist` 사본, 운영 기본 제한값, 포트 8843): `http://127.0.0.1:8843`과 `http://wm-lan.test:8843`(E16과 같은 `--host-resolver-rules`) 둘 다 응답 CSP가 그 Host의 ws:·wss:, 한 판 + B 오프라인 중 A가 8개 → 복귀(ack 몰림) 모두 전달, **CSP 위반 0·콘솔 오류 0·홍수 로그 0**. 감도: 언제나 9.1 값을 쓰게 되돌리면 C18 두 개와 N5 실제 요청 테스트 실패. 옛 Safari 실기기 확인은 `docs/acceptance/devices.md`(클라이언트 트랙) |

#### V1 제한값을 정한 근거(apps/client/src 기준)

- **ping**: 클라이언트는 20초마다(`PING_EVERY_MS`) + 화면·온라인 복귀 때 ping한다. 클라이언트 트랙의 같은 라운드 수정으로 응답을 기다리는 중이나 직전 ping 뒤 2초 안에는 보내지 않는다. 초당 1개·용량 10이면 닿을 수 없다(설사 닿아도 클라이언트는 `RATE_LIMITED` 응답을 '서버 살아 있음'으로 본다).
- **정상 클라이언트의 최대 순간 버스트**: ack는 메시지마다 명령 하나다(`chat.ts flushAcks`, 묶지 않음). 방 메시지 상한이 300이라 받은 쪽에 확인 안 한 메시지는 최대 300개. 재연결 직후 `resume` 1 + 응답을 못 받은 명령 전부(ack 최대 300 + send 1 + 손 내밀기 등 몇 개)를 한꺼번에 보낸다(`net.ts flush`). 버킷(연결 20·IP 60)을 넘은 것은 `RATE_LIMITED` → 0.5~2초 뒤 같은 봉투로 최대 6번 재시도하므로, 대기 명령 하나가 1초 창에 많아야 두 번 더 간다. 이론상 최대 ≈ 1 + 2 × 305 ≈ **620프레임/창**, 바이트는 ack 프레임 약 200B × 620 + send 몇 개 ≈ **170KB/창**. 연결 상한 2000은 그 3.2배, 바이트 1MiB는 6배다. IP 상한 4000·2MiB는 같은 NAT의 두 사람이 동시에 최대 버스트를 내도(≈1240) 닿지 않는다.
  회귀 테스트(위 '정상 클라이언트 최대 버스트')는 제한 시계를 멈춰 모든 프레임이 한 창에 들어가는 가장 나쁜 경우로, 같은 IP 두 사람이 각각 resume + ack 300(또는 send 재전송 300) + send + ping에 RATE_LIMITED 재시도 두 번씩 → 연결당 **864~867프레임**, 둘 다 연결 유지·모든 프레임에 응답.
- **maxPayload**: 실제 분석기·사전으로 잰 가장 큰 정상 send 프레임은 **5.8KB**(뜻 선택이 필요한 2글자 낱말 반복 67개, 200자)·이동어 72종 3.6KB이고, 원문을 서버 허용 최대 2000자까지 보이지 않는 문자로 채우면 11.2KB, 이론상 최악(1800자가 JSON에서 6바이트로 이스케이프되는 세로 탭)은 약 17KB다(측정 스크립트 `scratchpad/fix3-server/frame_size.ts`). 32KiB는 보통 최대의 5.6배, 원문 최대 채움의 2.9배이고 이론상 최악도 통과한다(회귀 테스트로 고정). 클라이언트는 같은 라운드에서 16KiB를 넘는 명령을 보내지 않게 했다(`net.ts MAX_FRAME_BYTES`).
- **벌점 5초와 같은 IP 정상 사용자**: 벌점은 새 연결만 막고 이미 열린 같은 IP 연결은 끊지 않는다. 영향은 (1) 벌점 5초 안에 다시 연결하려던 같은 IP 사용자가 백오프 뒤(최대 약 7초) 붙는 것, (2) IP 창이 넘친 바로 그 1초 창의 남은 시간에 프레임을 보낸 같은 IP 연결도 1008로 닫히는 것(재연결 후 같은 봉투로 재전송)뿐이다. 같은 IP에서 공격이 이어지는 동안은 N1의 IP 공용 토큰 버킷 때문에 원래도 그 IP 사용자의 명령이 `RATE_LIMITED`를 받는다(한 호스트·LAN 배치 전제, README).

#### 재현 다시 돌린 결과(공격 4초, 운영 기본 제한값, 공격자는 끊기면 바로 다시 붙음)

`scratchpad/fix3-server/v_flood2.ts`(검증 담당 `v_flood_proc.ts` 사본에 '공격자가 4초 내내 다시 붙기'·'상한 바로 아래'·30KB 프레임 경우를 더함). 피해자 두 사람은 다른 IP에서 대화 중(ping 25ms마다, send 400ms마다). 합격 기준: ping·send p50 ≤ 50ms, p99 ≤ 300ms(첫 0.5초 제외).

| 경우 | 공격자(서버가 닫은 연결·429 거절) | 피해자 ping p50 / p99 / 최대 | 피해자 send p50 / p99 | 판정 |
|---|---|---|---|---|
| 기준선(공격 없음) | — | 0.7 / 1.8 / 2.2ms | 1.7 / 3.2ms | — |
| (1) 60KB ping × 49 | 196·0(1009, maxPayload) | 0.6 / 6.0 / 6.0ms | 1.3 / 2.0ms | 합격 |
| (2a) 끝이 깨진 60KB × 49 | 196·0 | 0.5 / 6.9 / 8.0ms | 1.8 / 7.5ms | 합격 |
| (2b) 토큰 넘긴 60KB cmd × 49 | 147·0 | 0.6 / 7.5 / 10.4ms | 1.8 / 4.0ms | 합격 |
| (3) 40KB 프레임 × 49 | 294·0 | 0.4 / 8.0 / 9.6ms | 1.5 / 2.1ms | 합격 |
| (5) 30KB ping × 49(바이트 상한) | 49·18,402 | 0.7 / 2.3 / 4.0ms | 1.6 / 2.6ms | 합격 |
| (1s) 작은 ping × 49 | 49·23,582 | 0.5 / 2.7 / 3.3ms | 1.5 / 1.9ms | 합격 |
| (1s-1) 작은 ping × 1 | 1·677 | 0.5 / 2.5 / 2.7ms | 1.8 / 2.4ms | 합격 |
| (2s-1) 토큰 넘긴 작은 cmd × 1 | 1·669 | 0.5 / 2.4 / 2.7ms | 1.5 / 2.5ms | 합격 |
| (2s-2) 1바이트 `x` × 1 | 1·674 | 0.5 / 3.5 / 17.5ms | 1.6 / 2.2ms | 합격 |
| (4) 상한 바로 아래: 토큰 넘긴 cmd × 49연결 × 초당 80(IP 합 3920) | 0·0(닫히지 않음, 4초 15,680건 모두 응답) | 0.6 / 4.3 / 6.9ms | 2.0 / 4.2ms | 합격 |
| (4-1) 상한 바로 아래: ping × 1연결 × 초당 1990 | 0·0 | 0.7 / 3.2 / 3.3ms | 1.9 / 2.5ms | 합격 |

60KB·40KB 프레임은 이제 maxPayload(32KiB)에 걸려 1009로 닫히고 벌점은 없다(정상 클라이언트는 16KiB를 넘는 명령을 보내지 않지만, 큰 프레임의 처리 비용은 위처럼 작아 벌점까지 두지 않았다). 원래 `v_flood_proc.ts` 사본(공격자가 끊기면 끝남)도 모든 경우 공격 연결을 서버가 닫았고(closedByServer 1~49) 피해자 ping p50 0.4~0.7ms·p99 ≤ 69ms다.

#### 정상 놀이 회귀(운영 기본 제한값, 검증 담당 스크립트 사본)

- `s_normal_play`(같은 IP 두 사람 20분, A 9번 다시 붙기, B 30초 숨긴 뒤 ack 몰아 보내기): send **150/150씩 수락**, RATE_LIMITED 0, 연결 끊김은 의도한 다시 붙기 9번뿐, `MESSAGE_LIMIT`는 300개 뒤에만(전과 같음).
- `v_flaky`(같은 IP, 4분, A 3초·B 4.5초마다 다시 붙기 132번): send **80/80 수락**, RATE_LIMITED 0(전과 같음).
- `s5_bypass`: (1) 한 연결 파이프라인 2000건 → 처리 19·RATE_LIMITED 1980(전과 같음) 뒤 2001번째 프레임에서 1008. (2) 다시 붙기 반복 → 처리 13건/초(전과 같음), 그 IP 합이 4000프레임을 넘자 1008 + 3초 동안 429 392번. (3) 49연결 다시 붙기 → 19건/초(전과 같음), 닫힘 0. 피해자 ping p99 4~33ms.
- `s45_limits`: (a) create 3000건 파이프라인 → 방 20개·RATE_LIMITED 1980(전과 같음) 뒤 1008, 같은 IP 새 연결은 4번 429 뒤 4초에 열림. (b) join 대입 → 20건 뒤 1008(전과 같음). (c) 51번째 연결 1013(전과 같음). (d) 2KB ping 2만 건 → 전: 모두 pong → 후: pong 10·RATE_LIMITED 505 뒤 바이트 상한(1MiB)으로 1008.

### 6.7 V1 재수정: 프로토콜 프레임(V1-B1)·쓰기 버퍼(V1-B2)·HTTP 요청 홍수(V1-B3)

6.6의 V1을 재검증 담당이 '부분'으로 판정했다. 앱 메시지 홍수는 막혔지만, 계량이 ws의 `'message'` 이벤트에서만 돌아 **WebSocket 프로토콜 프레임**(제어 ping·요청 없는 pong·FIN 없는 프레임 뒤 길이 0 이어짐 프레임)은 세지 않았고(V1-B1),
ws의 자동 pong이 쓰기 버퍼를 보지 않아 응답을 읽지 않는 연결 하나로 서버 메모리가 8초에 1.8GiB가 됐고(V1-B2), HTTP 요청에는 빈도 제한이 없었다(V1-B3).
재현은 원본을 고치지 않고 사본(`scratchpad/fix5-server/`)으로 먼저 다시 돌려 모두 사실임을 확인했다(아래 '전' 숫자). 감도는 고친 부분을 하나씩 되돌려(7가지) 새 테스트가 실패하는지 확인했다.

| ID | 고친 곳 | 회귀 테스트(`apps/server/src/security.test.ts` › V1 재수정) | 재현 다시 돌린 결과(전 → 후)·감도 |
|---|---|---|---|
| V1-B1 프로토콜 프레임 | `ws.ts`: **소켓 단계 계량**. 연결마다 소켓에 `prependListener('data')`를 붙여 ws 수신기보다 먼저, 받은 바이트에서 프레임 머리만 읽어(`scanFrames`, 머리 최대 14바이트, 페이로드는 건너뜀) 앱 메시지·제어 ping·pong·이어짐(길이 0 포함)·close까지 **모든 프레임**을 1초 창(연결 2000·IP 4000프레임, 바이트는 소켓이 받은 그대로 연결 1MiB·IP 2MiB)에 센다. 넘으면 그 조각을 ws가 해석하기 전에 닫는 중으로 표시하고 1008 `flood` + 벌점(6.6과 같음). `app.ts`: `WebSocketServer({ autoPong: false })`, 제어 ping은 앱 ping과 **같은 ping 버킷** 안에서만 같은 값으로 pong(넘치면 답하지 않음). 제한으로 거절하는 연결(벌점 중·IP당 연결 수 상한)과 join 실패 상한 1008·서버 종료도 알린 뒤 읽기를 멈추고 250ms 뒤 끊는다(닫는 동안 30초씩 프레임을 처리하지 않게) | `scanFrames` 경계(길이 0·125·16비트·64비트·이어짐·제어 프레임을 1·2·3·5·7·13·14·64·1000·65536바이트 단위와 모든 자리 둘로 잘라 넣어도 같은 수, 상한에서 멈춤) / 제어 ping(버킷 3개까지 같은 값 pong, 앱 ping과 버킷 공유, 넘치면 답 없음·연결 유지, 1초 뒤 다시) / **운영값 `ws.ping()` 3만 개 → 1008**, pong ≤ 10, 같은 IP 새 연결 거절, 다른 IP 열림 / **운영값 원시 소켓**: 길이 0 제어 ping·요청 없는 pong·FIN 없는 텍스트 뒤 길이 0 이어짐 홍수 → 셋 다 서버가 닫고 그 IP 벌점, 다른 IP 정상 / 연결 수 상한으로 거절한 연결이 프레임을 계속 보내도 2초 안에 끊김 | `v5_flood` 사본(운영 기본값, 서버·공격자·피해자 별도 프로세스, 4초): 서버가 닫은 연결 **모든 경우 0 → 모든 경우 전부**. 제어 ping×49: 피해자 send **3,901ms → p99 2.1ms**, 서버 CPU 99% → 18%. 길이 0 ping×49: 공격 뒤 13초 멈춤 → ping p99 19.6ms(0.5초 뒤 4.6ms), CPU 106% → 20%. pong×49: send 3,101ms → p99 2.2ms. 이어짐×49: send 3,409ms → p99 8.8ms, 이어짐×1: ping p50 69ms → 0.6ms. `v5_penalty` (5) `ws.ping()` 3만 개: 열림·벌점 없음 → **1008 'flood'·같은 IP 새 연결 거절**. 감도: 소켓 계량을 떼면 2개, `autoPong: true`면 1개 실패 |
| V1-B2 쓰기 버퍼 | `ws.ts`: 보낼 때(응답·뷰·pong)와 생존 확인 때 `bufferedAmount`를 본다. 연결당 **8MiB**(`maxBufferedBytes`)를 넘거나, 자기 버퍼가 쌓인 연결에서 그 IP 연결들의 합이 **16MiB**(`maxIpBufferedBytes`)를 넘으면 그 연결을 바로 `terminate`(로그 `[ws] 읽지 않는 연결의 쓰기 버퍼가 상한을 넘어 끊음`). 잘 읽는 연결은 버퍼가 0이라 IP 합은 계산하지 않는다. 보낼 메시지는 UTF-8 `Buffer`로 바꿔 텍스트 프레임으로 보낸다(문자열을 넘기면 대기열에 JS 문자열로 남고 `bufferedAmount`가 UTF-16 단위라 한국어는 실제 바이트의 1/3로 세어진다). **생존 확인 ping에 연결마다 무작위 8바이트**를 싣고 같은 값의 pong만 살아 있다고 본다(읽지 않으면서 요청 없는 pong만 보내 30초 생존 확인을 피하지 못하게). 시험용 `transport.heartbeat()` | 쓰기 버퍼(연결): 300개 메시지 방에서 읽지 않는 원시 연결이 resume 80번(응답 약 143KB씩) → 상한 1MiB로 그 연결만 끊김·로그 한 줄, 같은 IP의 읽는 연결은 그대로 / 쓰기 버퍼(IP 합): 연결 상한 64MiB·IP 상한 14MiB, 같은 IP 읽지 않는 연결 하나(resume 95번)·다른 IP 하나는 그대로 → 같은 IP 둘째가 같은 양을 받으면 **하나만** 끊김, 읽는 연결 그대로 / 생존 확인: 요청 없는 pong만 보내는 읽지 않는 연결은 다음 확인에서 끊기고, 자동 pong 하는 연결은 세 번 모두 산다 | `v5_flood ctlping1_noread`(8초): RSS **78→1,833MiB → 79→최대 82MiB**, 서버가 닫은 연결 0 → 2(프레임 창에서 닫히고 다시 붙은 연결도 닫힘). 49연결: 74→1,452MiB → 75→최대 91MiB. 읽지 않는 resume 증폭(`v6_backlog.ts`, 300개 방, 8 IP × 4연결 × 30초): 상한 없음(같은 코드에서 상한만 끔) RSS 88→**706MiB**(외부 버퍼 592MB, 계속 늘어남) → 상한 있음 96→**255MiB에서 멈춤**(외부 버퍼 ≤ 132MB = 8 IP × 16MiB). 피해자 ping p50 1.2ms·p99 20.8ms. 감도: 상한 판정을 끄면 2개, IP 합만 끄면 1개, pong 값 확인을 끄면 1개 실패 |
| V1-B3 HTTP 요청 홍수 | `ws.ts` `admitHttpRequest(ip)`: IP당 1초 창 요청 수 **200**(`maxHttpRequestsPerSecond`, WebSocket 업그레이드 제외). 넘으면 그 IP에 같은 벌점(`floodPenaltyMs` 5초). `http.ts` `rejectTooManyRequests`: 429 + `Connection: close` + `Retry-After` + 보안 헤더, 앞선 응답이 남은 파이프라인 요청이나 이미 429를 보낸 소켓의 다음 요청은 바로 끊음. `app.ts`: 요청 처리 전에 묻고, 벌점 중인 IP의 **새 TCP 연결은 요청을 읽기 전에 끊는다**(`'connection'`, 파이프라인 파싱·핸드셰이크 비용도 쓰지 않게). 로그는 창마다 한 줄 `[http] 요청 홍수로 429 응답 후 연결을 닫음` | HTTP 요청 창(상한 5): 5개 200 → 6번째 429(Connection: close·Retry-After 5·CSP·nosniff) → 같은 IP 새 TCP 연결은 응답 없이 끊김·WebSocket도 거절, 다른 IP 200, 먼저 열린 같은 IP WebSocket은 pong, 로그 한 줄 → 벌점 뒤 50개 파이프라인은 200 ≤ 5·429 ≤ 1 뒤 서버가 닫음 → 다시 벌점 → 지나면 200 | `v5_flood http_healthz8`(한 IP 8연결 파이프라인, 4초): 요청 76만 개 모두 처리·피해자 ping p50 **1,949ms → 0.5ms**(p99 62ms, 0.5초 뒤 2.9ms), send p50 1,574ms → 2.5ms, 서버가 닫은 연결 0 → 67,261(벌점 중 TCP 연결마다 바로 끊음), CPU 117% → 42%. 감도: 요청 창을 끄면 1개 실패 |

다른 결과(운영 기본 제한값, 사본):

- `v5_flood` 나머지: 연결 반복(`churn49`, 4초 10,205번) 피해자 ping p99 8.8ms. 앱 ping 원시 49연결 p99 8.6ms. 8 IP × 49연결: 상한 바로 아래(IP당 3,920프레임/초) p50 0.6ms·p99 91.5ms(0.5초 뒤 50.1ms), 작은 ping 홍수 p99 31.3ms, 30KB ping p99 21.6ms. 상한 바로 아래 경우는 공격자의 1초 창과 서버의 1초 창이 어긋나는 곳에서 IP 창(4000)을 넘겨 연결 3개가 닫혔다(6.6에서는 0개). 정상 클라이언트의 최대 버스트(약 860프레임/연결)는 두 창에 걸쳐도 2000에 닿지 않는다.
- `v_flood_proc` 원본 사본 9가지: 모두 closedByServer > 0, 피해자 ping p50 0.5~0.8ms·p99 ≤ 33.3ms. `v_flood2` 12가지 모두 합격(ping·send p99 ≤ 14.4ms, 최대 31ms, 상한 바로 아래 두 경우는 닫힘 0·모두 응답).
- 정상 놀이: `s_normal_play` send 150/150씩 수락·RATE_LIMITED 0·남은 대기 0, `v_flaky` 80/80 수락·다시 붙기 132번, `v5_ackburst`(ack 300 몰림·같은 IP 두 사람 각 150·300개 방 1초마다 다시 붙기 20번) 서버 close 0·홍수 로그 0 — 모두 전과 같다.
- 상한: `s45_limits` 방 20개·join 대입 20건 뒤 1008·51번째 1013·2KB ping 2만 → pong 10(전과 같음, 벌점 중 같은 IP 새 연결은 429 대신 TCP 단계에서 끊김). `s5_bypass` 19건 / 13건/초 / 20건/초(전과 같음). `v5_payload` 32,767·32,768B → pong, 32,769·40,000B → 1009, 정상 최대 send 11,203B 통과(전과 같음).
- Playwright(전역 Chromium, 그때의 `apps/client/dist` 사본, 운영 기본 제한값, 포트 8843): `127.0.0.1`·`localhost`·`wm-lan.test` 세 Host에서 한 판 + B 오프라인 중 A 8개 → 복귀(ack 몰림) 모두 전달, 그 뒤 생존 확인(무작위 값 ping) 3번에도 연결 2개 유지·다음 메시지 전달, CSP 정확한 값·위반 0·콘솔 오류 0·서버 로그 0줄. 텍스트를 Buffer로 보내도 브라우저가 텍스트 프레임으로 받는 것을 함께 확인했다.

6.6에서 기대가 바뀐 테스트(`security.test.ts` › V1): '연결당 프레임 창'은 응답 수가 정확히 50 → **50 이하**(상한을 넘긴 소켓 조각은 해석 전에 통째로 버린다), 벌점 중 같은 IP 새 연결은 HTTP 429 → **연결 거절**(TCP 단계). '운영값 작은 ping 2만 개'는 pong 정확히 10 → **10 이하**. 운영 기본값 테스트에 `maxBufferedBytes`·`maxIpBufferedBytes`·`maxHttpRequestsPerSecond`를 더했다.

### 6.8 V1 마무리(6단계): IP 1초 창 유지(V1-R1)·HTTP 요청 본문(V1-R2)·HTTP 시간 제한

5단계 재검증에서 V1·V1-B3이 '부분' 판정을 받았고, 새 틈 둘이 나왔다.

- **V1-R1(보통)**: 같은 IP의 마지막 연결이 닫히면 IP 상태와 함께 진행 중인 1초 창도 지워졌다. 그래서 연결을 하나씩 열고 닫으면 IP 상한이 매번 새로 시작했다.
- **V1-R2(높음, 기준 커밋 2bb9484에도 있던 것)**: HTTP 요청 본문 바이트를 어디서도 세지 않았다. 1바이트 chunked 본문만으로 이벤트 루프를 묶을 수 있었다.

진행 순서는 다음과 같다.

1. 원본을 고치지 않고 HEAD(ac9d8c8) 사본(`git archive`, `scratchpad/fix6-server/baseHEAD`)으로 재현을 다시 돌려 둘 다 사실임을 확인했다. 아래 표의 '전' 숫자다.
2. 고친 뒤 같은 스크립트를 다시 돌렸다.
3. 감도 확인: 고친 곳을 사본에서 하나씩 되돌렸다(9가지). 모든 경우 새 테스트 중 하나 이상이 실패했다.

범위는 '한 IP의 실수·장난이 다른 IP 사용자의 대화를 수십 ms 넘게 멈추지 않게'까지다. 분산(다수 IP) 공격과 TCP 연결 홍수는 다루지 않는다(아래 '남는 틈').

**V1-R1 IP 1초 창 유지**

- 고친 곳: `ws.ts`
  - `dropIpIfIdle`은 다음 창 중 하나라도 진행 중이면 IP 상태를 지우지 않는다(`windowActive`: 센 것이 있고 창 시작 뒤 1초 안).
    - 프레임·바이트 1초 창(`meter`)
    - HTTP 요청 1초 창(`http`)
  - 이렇게 남긴 상태는 생존 확인 주기(30초)의 정리가 창이 끝난 뒤 지운다.
  - 기억하는 다른 상태도 이미 같은 원리로 다 지난 뒤에만 지운다: 방 생성·join 실패 기록, 버킷 잔량, 벌점.
  - 시험·진단용 `transport.ipStateCount()`를 더했다.
- 회귀 테스트(`security.test.ts` › V1 마무리):
  - 운영 제한값, 멈춘 제한 시계. 같은 IP로 '연결 → 앱 ping 1999 → 마지막 응답 → close'를 되풀이한다.
    - 첫 연결은 끝까지 간다. 셋째 안에 1008이 나고, 같은 IP 새 연결은 거절된다. 다른 IP는 열린다.
    - 벌점·창이 진행 중인 동안에는 생존 확인도 상태를 지우지 않는다(2개).
    - 벌점·창이 지나면 생존 확인이 0개로 정리한다.
  - 운영 제한값. HTTP 150개 → 같은 IP WebSocket을 열고 **프레임 없이** 끊기 → HTTP 60개.
    - 결과: 50개 200 → 201번째 429 → 나머지 9개는 연결 거절. 같은 IP WebSocket도 거절된다. 로그 한 줄, 다른 IP 200.
- 재현 결과(`v5_flood`, 운영 기본값, 별도 프로세스, 4초): 아래 표.
- 감도:
  - 창 검사를 통째로 빼면 2개 실패.
  - 프레임 창만 빼면 WebSocket 테스트, HTTP 창만 빼면 HTTP 테스트가 실패한다.

| 경우 | 전 | 후 |
|---|---|---|
| `ser_appping1` | 프레임 337,831개, 서버가 닫은 연결 0 | 5,997개(1999 × 3)에서 셋째 연결이 1008. 이어서 벌점으로 607~636번 거절. 피해자 p99 7.0·48ms(첫 0.5초의 6천 프레임, 0.5초 뒤 2.9·4.2ms) |
| `ser_http1b` | 200 응답 96,228개, 429 0 | 200 응답 199개 뒤 벌점, 664번 거절 |
| `ser_ctlping1` | 제어 ping 606만 개(5단계 재검증), 닫힘 0 | 5,997개에서 1008 |
| `ser_appping4` | 피해자 ping p99 74~146ms(5단계 재검증) | 22.5ms(0.5초 뒤 1.1ms) |
| `ser_appping8` | — | p99 58.2ms(첫 0.5초의 IP 8개 몰림, 0.5초 뒤 2.8ms) |
| `ser_http8b` | — | p99 5.1ms |

- 대조 `ser_appping1_hold`·`ser_http1b_hold`(같은 IP 빈 연결을 열어 둠)는 위 '후'와 같다. 모든 경우 서버 CPU 4~19%.

**V1-R2 HTTP 요청 본문**

- 고친 곳: `http.ts`, `app.ts`, `ws.ts`
  - `http.ts` `hasRequestBody`: `Transfer-Encoding` 헤더가 있거나(값과 무관) `Content-Length`가 0이 아니면 본문 있는 요청으로 본다.
  - `rejectRequestBody`: 413 + `Connection: close` + 보안 헤더를 쓰고, 응답이 다 나가길 기다리지 않고 **바로** `socket.destroy()` 한다. 앞 응답이 남은 파이프라인 요청이면 응답 없이 끊는다.
  - 끊기 직전 `muteBodyCallbacks`: 그 연결 파서의 본문 콜백(`socket.parser[HTTPParser.kOnBody]`)을 비운다.
    - 'request'는 파서가 머리를 읽은 그 읽기 안에서 불린다. 처리기가 돌아간 뒤 파서는 그 읽기(최대 64KiB)의 나머지를 마저 파싱하고, 1바이트 청크마다 Buffer 복사와 JS 호출이 한 번씩 든다.
    - 콜백을 비우면 Node가 복사·호출 없이 건너뛴다.
    - Node 내부 모양이 다르면 아무것도 하지 않는다. 파서는 연결 사이에 다시 쓰이므로 소켓이 닫히면 되돌린다.
  - `app.ts` 처리 순서:
    1. 요청 창에 센다(`admitHttpRequest`).
    2. 본문 있는 요청이면 그 IP에 벌점을 주고(`transport.penalizeHttpBody`, 새 벌점일 때만 로그 `[http] 본문 있는 요청을 413으로 답하고 연결을 닫음`) `rejectRequestBody`.
    3. 창을 넘었으면 429.
    4. 정적 처리기.
  - `'checkContinue'`도 같은 처리기로 받는다. 그래서 `Expect: 100-continue` 본문 요청에 `100 Continue`를 보내지 않고 바로 413을 보낸다.
  - HTTP 시간 제한(`DEFAULT_HTTP_TIMEOUTS`, `AppServerOptions.httpTimeouts`는 시험용): 머리 10초·요청 15초·keep-alive 5초(Node 기본값 그대로)·검사 주기 1초.
- 회귀 테스트(`security.test.ts` › V1 마무리), 운영값:
  - Content-Length 본문 → 413(Connection: close·CSP·nosniff)·서버가 닫음 → 같은 IP 새 TCP·WebSocket 거절, 로그 한 줄.
  - chunked 1바이트 청크를 쉬지 않고 쓰기 → 1초 안에 끊김(받은 응답이 있으면 413).
    - `diagnostics_channel`로 잡은 서버 소켓은 모두 destroyed이고 읽은 바이트 ≤ 64KiB.
  - `Expect: 100-continue` PUT, GET + `Transfer-Encoding`, HEAD + `Content-Length`(머리만) → 413.
  - 다른 IP에서는 그대로다: GET `/`·HEAD `/`(본문 없음)·정적 자산·SPA 폴백·404·`Content-Length: 0`인 GET 200·POST 405·먼저 열린 WebSocket과 새 WebSocket pong.
  - 파서 확인: 이 Node(v22.23.5)에서 `kOnBody`가 함수 → 끊는 순간 `null` → 닫힌 뒤 원래 함수.
  - HTTP 시간 제한(시험값 머리 300ms·요청 400ms·검사 50ms):
    - 머리를 100ms마다 한 줄씩 보내며 끝내지 않는 연결 → 1.5초 안에 408로 닫힘.
    - keep-alive로 700ms 쉰 뒤 같은 연결의 다음 요청 → 200.
    - 먼저 연 WebSocket → 그대로 pong.
    - 운영값도 고정한다.
- 재현 결과(`v5_flood`, 운영 기본값, 별도 프로세스, 4초): 아래 표.
- 감도:
  - 본문 검사를 빼면 V1-R2 운영값 테스트가 실패한다. 본문 벌점을 빼거나 `checkContinue`를 빼도 같다.
  - 바로 끊지 않고 `Connection: close`만 두면 같은 테스트가 실패한다(서버가 읽은 바이트 98,383 > 65,536).
  - 파서 음소거를 빼면 파서 확인 테스트, 시간 제한 옵션을 빼면 시간 제한 테스트가 실패한다.

| 경우 | 전 | 후 |
|---|---|---|
| `body_chunk1_49` | 이번 기준 사본: ping p50 173·p99 1,179ms. 공격이 끝난 뒤 4초도 p50 991ms. 5단계 재검증: p50 845ms, 12초 넘게 지속 | 세 번: p50 0.5~0.7, p99 3.5·9.1ms, 최대 8.5·12.5ms. 다른 트랙 Playwright가 함께 돈 한 번(부하 평균 약 2)은 p99 43·최대 47ms. CPU 25~41%. 끝난 뒤 바로 기준선 |
| `body_chunk1_1` | 5단계: p50 42.9ms | 0.5 / 3.6ms |
| `body_chunk1_8` | 5단계: p50 292ms | 0.6 / 4.6ms |
| `body_chunk1_4x8` | 5단계: p50 370~416ms | 두 번: p50 0.8·1.3, p99 10.8·13.0ms(최대 13.9ms) |
| `body_chunkbig_8` | 5단계: p50 12.7ms | 0.6 / 4.3ms |
| `body_clen_8` | 5단계: p50 6.9ms | 0.7 / 5.7ms(최대 12.1ms) |

- 공격자는 4초에 TCP 연결 1.7만~9.2만 개를 만들었고, 벌점 중이라 서버가 받자마자 모두 끊었다.

어느 것이 효과를 냈는지 따로 쟀다(`exp_body.ts`: 49연결 4초, 피해자 ping 10ms 간격, 250ms 칸별 최대). '셋 다'는 나중에 세 번 더 돌렸다: p99 8.6·4.5·4.5ms, 최대 67.7·8.4·12.2ms. 67.7ms 한 번은 첫 몰림이 아니라 벌점 중 연결을 받자마자 끊는 구간에서 다른 트랙 Playwright와 겹친 때다.

| 조합 | 피해자 ping | 비고 |
|---|---|---|
| 바로 끊기만 | p50 11, p99 80.5, 최대 386ms | 연결마다 64KiB 읽기 하나에 7~9ms. 초당 약 110연결로 요청 창(200)에 닿지 않음. CPU 140% |
| 바로 끊기 + 벌점 | 첫 순간 513ms 한 번 뒤 조용함 | Node 내부 모양이 바뀌어 음소거가 꺼질 때의 대비 |
| 바로 끊기 + 음소거 | p99 5.5, 최대 10.2ms | |
| 셋 다 | p99 6.2, 최대 11.0ms | |

운영값 시간 제한을 실제로 확인했다(`timeouts_check.ts`).

- 머리를 0.5초마다 한 줄씩 보내는 연결은 **11.0초**에 `408 Request Timeout`으로 닫혔다.
- keep-alive 연결: 4.5초 쉬고 8초에 걸쳐 머리를 보낸 둘째 요청도 200이었다. 쉬는 시간은 세지 않는다. 그 뒤 쉬자 keep-alive **5.0초**에 닫혔다.
- WebSocket은 25초 동안 0·12·24초 ping에 모두 pong을 받았다(요청 15초 + 검사 주기를 넘겨도 닫히지 않음).

**ws 8.23.1(팀장 갱신) 확인**

- 고치기 전 `security.test.ts` 36개를 3번 돌려 모두 통과했다.
- 고친 뒤 41개를 3번 돌렸고, CPU 3개를 바쁜 루프로 채운 부하 아래에서도 1번 돌렸다. 모두 통과했다(부하 아래 9.9초).
- 다음 동작이 그대로임을 확인했다: `autoPong: false`(제어 ping은 ping 버킷 안에서만 pong), 소켓 `prependListener('data')` 계량(원시 프레임 홍수 → 1008), maxPayload 32KiB(1009).

**정상 놀이 회귀**: 운영 기본 제한값으로 검증 담당 스크립트 사본을 돌렸고, 모두 전과 같다.

- `s_normal_play`: send 150/150씩 수락, 다시 붙기 9번, 남은 대기 0.
- `v_flaky`: 80/80 수락, 다시 붙기 132번.
- `v5_ackburst`: ack 300 몰림·같은 IP 두 사람·300개 방 다시 붙기 20번. 서버 close 0, 홍수 로그 0.
- `v5_penalty`: (1)~(5).
- `csp429`: 5가지.
- Playwright(`pw_hb.mjs`): 전역 Chromium, 15:48 `apps/client/dist` 사본, 포트 8846.
  - 한 판 진행 중 생존 확인 6번 → 연결 2 유지.
  - 오프라인 복귀 → ack 표시 7.
  - 새로 고침 5번 → 모두 200, 메시지 전달.
  - CSP 위반 0, 콘솔 오류 0, 서버 로그 0.

**남는 틈(범위 밖, 알려진 것)**

- 여러 IP에서 나눠 하는 공격.
- 커널 단계 TCP 연결 홍수: 벌점 중 연결을 받자마자 끊는 비용은 남는다(4초 9만 연결에서 CPU 29~48%, 피해자 p99 ≤ 11ms).
- IP 수 × 16MiB 쓰기 버퍼.
- HTTP 연결 수에는 IP당 상한이 없다. 그래서 벌점이 걸리기 전에 한꺼번에 받아 둔 연결들의 첫 읽기 한 번씩은 파싱된다. 음소거 덕에 연결마다 1ms 아래다.
  - 재검증에서 합이 범위를 넘는다고 확인됐다(미리 연 1,000연결이면 피해자 최대 0.3~0.4초). **6.9에서 IP당 HTTP 연결 수 상한으로 닫았다.**
- 음소거는 Node 내부 모양에 기댄다. 모양이 바뀌면 바로 끊기 + 벌점까지만 남는다. 그때는 첫 순간 약 0.5초 한 번이다(위 표). 6.9의 상한 뒤에는 상한 수만큼(약 0.23~0.28초)으로 묶인다.

### 6.9 6단계 2차: 업그레이드 전 HTTP 연결 수(V1-R2-잔여)

6.8 뒤 재검증에서 V1-R2가 '부분' 판정을 받았다. 본문 홍수(1·8·49연결), 가장자리 변형, 운영값 시간 제한은 막혔다고 확인됐고, 남은 경로 하나가 보고됐다.

- **V1-R2-잔여(보통, 회귀 아님)**: 한 IP가 요청 없이 TCP 연결 N개를 먼저 열어 두면 모두 받아졌다.
  - 요청이 없으니 벌점이 없고, 업그레이드 전 HTTP 연결 수에는 IP당 상한이 없었다.
  - 그 연결들에 1바이트 chunked 본문 64KiB를 한꺼번에 쓰면, 413·바로 끊기·음소거를 해도 이미 받은 읽기 한 번(64KiB, 청크 약 1.1만 개)은 llhttp가 끝까지 파싱한다.
  - 연결당 약 0.35ms라 합이 N에 비례했다.

재현: 고치기 전 작업 트리에서 검증 담당 스크립트 사본(`scratchpad/fix6-server/r2v/v5_flood.ts`, 포트 8841)을 다시 돌려 사실임을 확인했다. `pre_body_1000`은 피해자 ping 최대 304·364ms, `pre_body_200`은 51ms였다.

**고친 곳**: `ws.ts`, `app.ts`

- `ws.ts` 제한값 `maxHttpConnectionsPerIp`: IP당 업그레이드 전 HTTP 연결의 동시 수. 운영 **32**, `RELAXED_LIMITS`는 100,000.
- `transport.openHttpConnection(ip)`
  - 상한 아래면 세고 해제 함수를 돌려준다. 해제 함수는 여러 번 불러도 한 번만 뺀다.
  - 상한이면 `null`을 돌려준다. 로그는 `[http] IP당 HTTP 연결 수 상한을 넘은 연결을 받자마자 닫음`(IP당 1초에 한 줄, IP 없음).
- IP 상태 정리(`dropIpIfIdle`)는 다음 중 하나라도 있으면 지우지 않는다(지우면 수가 0부터 다시 센다).
  - 열린 업그레이드 전 HTTP 연결
  - 위 로그를 남긴 지 1초가 안 됨
- `app.ts` `'connection'`
  - 벌점 중이거나 상한이면 요청을 읽기 전에 `socket.destroy()` 한다. 상한으로는 벌점을 주지 않는다.
  - 센 연결은 `'close'` 때, 또는 `'upgrade'` 처리기 맨 앞에서 뺀다. WebSocket이 되면 IP당 WebSocket 연결 수(50)로 센다.
- 시험·진단용 `transport.httpConnectionCount(ip)`.
- 값 근거
  - 브라우저는 호스트당 HTTP 연결 6개를 쓰고, 탭이 여럿이어도 나눠 쓴다. WebSocket 연결은 업그레이드 요청을 받는 순간 빠진다.
  - 그래서 같은 IP의 브라우저 프로필 5개가 6개씩 다 써도 닿지 않는다.
  - 상한까지의 몰림은 연결당 약 0.35ms × 32 ≈ 11ms다.

**회귀 테스트**(`security.test.ts` › 6단계 2차, 2개)

- 운영값, 공격자는 자식 프로세스: 한 IP로 연결 1,000개를 요청 없이 연 뒤, 1바이트 청크 본문 64KiB를 한꺼번에 쓴다.
  - 서버는 1,000개를 모두 accept 했고, 남겨 둔 연결은 32개다(`httpConnectionCount` 32, 살아 있는 서버 소켓 32).
  - 본문을 읽은 서버 소켓은 정확히 32개이고 각각 ≤ 64KiB다. 나머지 968개는 읽은 바이트가 0이다.
  - 응답은 413(≤ 32)과 응답 없음뿐이고, 1,000개 모두 닫힌다.
  - 서버(테스트 프로세스) 이벤트 루프 최대 지연 < 100ms.
    - 이 기계: 11~17ms. CPU 3개를 바쁜 루프로 채운 부하 아래: 22·41ms.
    - 상한을 뺀 사본: 349·360ms.
  - 다른 IP 피해자는 pong을 받고 새 WebSocket도 열린다. 공격 IP는 본문 벌점으로 거절된다. HTTP 연결 수는 0으로 돌아온다.
- 운영값, 멈춘 제한 시계
  - 같은 IP WebSocket 2개를 연 뒤 HTTP 연결 수는 0이다(업그레이드하면 빠짐).
  - 요청 없는 연결 32개 → 수 32. 33번째 TCP 연결과 새 WebSocket은 요청 전에 닫힌다. 로그 한 줄. 먼저 연 WebSocket은 pong, 다른 IP는 200.
  - WebSocket을 모두 닫고 1초가 지난 뒤 생존 확인 정리를 해도 수 32가 남고, 새 연결은 여전히 닫힌다. 로그가 한 줄 더 남는다(1초 창).
  - 하나 닫으면(벌점 없음) 새 WebSocket이 열리고 수는 31 그대로다. keep-alive로 200을 받은 연결도 닫힐 때까지 센다(32).
  - 모두 닫으면 0이고, 1초 뒤 생존 확인 정리로 IP 상태도 0이다.
- 운영 기본값 테스트에 `maxHttpConnectionsPerIp: 32`를 더했다.

**감도**: 사본에서 고친 곳을 하나씩 되돌렸다(6가지, `sensitivity2.py`). 모두 새 테스트가 하나 이상 실패했다.

| 되돌린 것 | 실패한 테스트 |
|---|---|
| 상한 판정 빼기(`ws.ts`) | 새 테스트 2개 |
| 상한이어도 받기(`app.ts`) | 새 테스트 2개 |
| 업그레이드 때 빼지 않기 | 둘째 |
| 정리 때 HTTP 연결 수 무시 | 둘째 |
| 해제 함수를 두 번 불러도 빼기 | 둘째 + V1-R1 WebSocket |
| 닫힐 때 빼지 않기 | 새 테스트 2개 + V1-R1 HTTP |

**재현 결과**(`v5_flood` 사본, 운영 기본값, 서버·공격자·피해자 별도 프로세스)

| 경우 | 전 | 후 |
|---|---|---|
| `pre_body_1000` | 고치기 전 작업 트리: 최대 304·364ms, send 190·264ms. 재검증: 332·333·395ms | 네 번: 최대 8.1·1.7·20.5·1.4ms. 968개는 받자마자 닫힘, 413은 32개 |
| `pre_body_5000` | 재검증: 773ms, send 1,064ms | 두 번: 6.1·1.4ms(send 3.8·1.8ms) |
| `pre_body_200` | 51ms(재검증 66ms) | 0.7ms |
| `pre_clen_1000`·`pre_clen_5000` | 재검증: 67·101ms | 1.3·2.3ms |
| `pre_get_1000`·`pre_get_5000` | 재검증: 90·107 / 206·231ms | 2.3·4.8ms |
| `pre_bodysmall_1000`·`pre_bodybig_1000` | 재검증: 83·122ms | 0.9·0.6ms |

- 음소거가 꺼질 때(Node 내부 모양이 바뀔 때)의 대비: 사본에서 음소거를 끄고 새 테스트를 돌리면 최대 지연 232·280ms다(32 × 연결당 7~9ms). 상한이 없으면 N에 비례했다(재검증: 1,000연결 11.9초).

**회귀(이번에 다시 돌림, 모두 전과 같음)**

- `v5_flood` 15가지(본문·가장자리·직렬·프레임·정적)와 앞뒤 base 구간
  - `body_chunk1_49`·`body_chunk1_4x8`·`body_clen_8`·`body_chunkbig_8`
  - `b2_upgchunk_8`(101 한 번 뒤 429)·`b2_pipechunk_8`·`b2_te_gzip_8`·`b2_nolen_49`·`b2_hdrflood_49`(431)
  - `ser_appping1`(5,997프레임에서 1008)·`ser_http1b`(200 응답 199개 뒤 벌점)
  - `ctlping49`·`cont0_49`(서버가 모두 닫음)
  - `hrate_asset8`(정적 JS, 8 IP × 150/초 모두 200)·`hrate_index8`
  - 피해자 ping p99 ≤ 29ms, 최대 ≤ 31.2ms(`cont0_49` 첫 몰림). base 구간 p99 ≤ 3.1ms.
- `http_healthz8`은 상한과 관계없이 첫 1초의 요청 200개 몰림으로 최대 56~68ms였다. 상한을 뺀 사본도 38~167ms였다(같은 순서로 세 번씩). 6.7부터 있던 것이다(아래 '남는 틈').
- 정상 놀이
  - `s_normal_play`: send 150/150씩 수락, 다시 붙기 9번, 남은 대기 0.
  - `v_flaky`: 80/80 수락, 다시 붙기 132번.
  - `v5_ackburst`: 서버 close 0, 홍수 로그 0.
  - `v5_penalty`: (1)~(5).
  - `csp429`: 5가지.
- Playwright(전역 Chromium, 15:57 `apps/client/dist` 사본, 운영 기본값, 포트 8846)
  - `pw_hb.mjs`: 한 판 중 생존 확인 6번에 연결 2 유지. 오프라인 복귀 뒤 ack 표시 7. 새로 고침 5번 모두 200, 메시지 전달. CSP 위반 0, 콘솔 오류 0, 서버 로그 0.
  - `pw_tabs.mjs`(새로 씀): 같은 IP의 브라우저 프로필 6개 × 탭 2개를 동시에 열고 세 판을 한다. 이어서 12탭을 동시에 두 번 새로 고친 뒤 메시지를 주고받는다.
    - 모두 200, 실패한 요청 0, 콘솔 오류 0, 서버 로그 0(상한 로그 없음).
    - 서버가 센 HTTP 연결 수는 최대 13이었다(10ms 간격 관측). 프로필 3개 × 탭 4개도 같았다(최대 6).
- tsc 0 오류. vitest 17파일 506개 통과.
- `security.test.ts` 43개를 3번 돌렸고, CPU 3개를 바쁜 루프로 채운 부하 아래에서도 1번(그때 전체 506개도) 돌렸다. 모두 통과했다.

**남는 틈(범위 밖, 알려진 것)**: 6.8의 목록을 이렇게 바꾼다.

- 여러 IP에서 나눠 하는 공격(IP 수 × 상한 32 × 연결당 비용).
- 같은 IP 안의 붙잡기
  - 같은 IP(NAT·역방향 프록시 뒤)에서 한 사람이 HTTP 연결 32개를 붙잡아 두면, 같은 IP의 다른 사람은 새 HTTP 연결(페이지 로드·WebSocket 연결)을 열지 못한다.
  - 요청 없는 연결은 머리 시간 제한(약 11초)으로 닫히지만 다시 열 수 있다. 이미 열린 WebSocket은 그대로다.
  - 역방향 프록시가 업스트림 keep-alive 연결을 32개 넘게 두면 이 값을 올려야 한다(지금은 코드의 `DEFAULT_LIMITS`).
- 상한까지의 첫 몰림: 한 IP가 상한 32개 연결로 본문을 쓰면 이 기계에서 약 11~20ms다. 음소거가 Node 내부 변화로 꺼지면 0.23~0.28초 한 번이고, 그 뒤는 벌점 5초다.
- HTTP 요청 창의 첫 몰림: 한 IP가 파이프라인으로 첫 1초의 요청 200개를 채우면 그 처리로 피해자가 최대 40~170ms 한 번 멈춘다. 그 뒤는 벌점이다(6.7의 V1-B3부터 같음).
- 커널 단계 TCP 연결 홍수: 받자마자 끊는 비용은 남는다(`pre_body_5000`에서 4,968개를 받자마자 끊는 동안 피해자 최대 6.1ms).
- IP 수 × 16MiB 쓰기 버퍼.

## 7. 7단계: 생성·입장 멱등 처리와 좌석 복구(좌석 복구 계약 v2, ARCHITECTURE 10장)

계약 원문은 `packages/room-core/src/contracts.ts` 머리의 좌석 복구 계약 v2(R1~R9)다(계약 커밋 `e9bf976`). 이 절은 서버 구현 담당의 기록이다.
화면 쪽(보류 기록·재전송·recover 호출·저장소 없는 브라우저 안내)은 클라이언트 트랙 시험이 다룬다.

### 7.1 고치기 전 재현(9bd8207)

- 방법: `git archive 9bd8207`로 스크래치(`scratchpad/p7-server/base/`)에 풀고, 거기에만 시험 파일 `tests/p7/repro-before.test.ts`를 두어 돌렸다. 저장소는 건드리지 않았다.
  - 명령: 사본에서 `npx vitest run tests/p7/repro-before.test.ts --reporter=verbose`(Node v22.23.5, Vitest 5.1.2, 가짜 분석기, `RELAXED_LIMITS`, 포트 8841, `:memory:`).
  - '응답만 유실'은 보내고, 같은 reqId의 응답이 소켓에 도착하면 앱이 읽기 전에 `terminate()` 하는 것으로 흉내 냈다(서버 커밋 뒤).
- 결과: 세 결함 모두 재현(결함을 단언하는 시험 3/3 통과).

| # | 재현 | 관측(9bd8207) |
|---|---|---|
| R-1(8.2-1) | create 응답만 유실 | 방·좌석 1개씩 생김. 클라이언트에는 roomId·코드·재접속 키가 없어 resume 불가. 같은 요청을 다시 보내면 방이 하나 더 생김(`requestKey`는 무시, 서버가 키를 새로 만듦). `recover`는 `UNKNOWN_TYPE` |
| R-2(8.2-1·22) | 끝난 방에서 A가 새 판 create, 서버 커밋 뒤 응답만 유실 | A가 끝난 방에 resume 하면 새 판 코드는 보이지만 누가 열었는지 없음. 그 코드로 일반 join 하면 **A가 B 좌석**을 차지하고 실제 상대 B는 `ROOM_FULL` |
| R-3(8.2-2와 겹침) | join 응답만 유실 | B 좌석이 찬 채(미접속) 남고, 같은 사람이 다시 join 하면 `ROOM_FULL`. 시작 전 방이라 6시간 뒤에야 지워짐 |

- 같은 시험 파일을 고친 코드(아래 7.2) 사본에서 돌리면 R-1이 실패한다(같은 키 재전송이 같은 방을 돌려주고 재접속 키가 그 키다). R-2·R-3은 그대로 통과한다.
  이 둘은 **요청 키 없이** 보내는 예전 방식이라 서버가 코드로 들어오는 사람이 누구인지 알 수 없다. 고친 동작(요청 키 + 재전송·recover)은 7.3의 시험이 확인한다.

### 7.2 고친 곳

| 파일 | 내용 |
|---|---|
| `packages/room-core/src/store.ts` | `core_requests`(STRICT): `req_hash` PK, `game_id`, `state`('done'·'abandoned'·'purged'), `fp`, `room_id`, `seat_id`, `created_at`, `expires_at`. CHECK로 'done'만 fp·room_id·seat_id가 있고 expires_at이 없게 묶음. 색인: `room_id`(부분), `expires_at`(부분). `CREATE TABLE IF NOT EXISTS`라 기존 파일 DB에도 생긴다. 키 원문·초대 코드·IP·채팅 원문 없음 |
| `packages/room-core/src/keys.ts` | `looksLikeRequestKey`(정확히 43자), `requestHash` = sha256(`'wm-request-v1\n'` + 키) hex, `canonicalJson`(중첩 객체 키 정렬, 깊이 32까지, 순환·bigint 거절), `requestFingerprint` = sha256(정렬 JSON `[gameId, kind, params]`) |
| `packages/room-core/src/roomCore.ts` | `create(gameId, options, requester, requestKey?)`·`join(gameId, code, requestKey?)`: 키가 있으면 한 트랜잭션 안에서 기록 조회 → (a) done + 같은 지문: 재실행 없이 그 좌석(`recovered: true`, 현재 버전·현재 뷰, 닫힌 방이면 닫힌 방 뷰, 알림 없음) / 다른 지문·다른 게임: `REQUEST_KEY_REUSED` (b) 묘비: `REQUEST_EXPIRED` (c) 없음: 원래 처리 + 같은 트랜잭션에서 done 기록(거절·오류는 롤백, 기록 없음). 좌석 key_hash = `hashKey(키)`, `reconnectKey` = 키. join은 기록 조회가 코드 정규화 검사보다 먼저다. `recover(gameId, key, abandon)`: done → 그 좌석, 묘비 → `REQUEST_EXPIRED`, 없음 → `REQUEST_NOT_FOUND`(abandon이면 같은 트랜잭션에서 'abandoned' 묘비를 커밋한 뒤 던짐). 기록이 가리키는 방·좌석이 없거나 좌석 key_hash가 그 키의 것이 아니면 `REQUEST_EXPIRED`(되찾지 않음). 전송 계층용 `lookupRequest`(실행 없이 (a)·(b)만, 기록 없으면 null). tick: 방을 지우는 같은 트랜잭션에서 그 방의 done → purged(fp·room_id·seat_id 지움, `expires_at = now + REQUEST_TOMBSTONE_MS`), 기한이 지난 묘비 삭제(지웠으면 WAL 체크포인트) |
| `apps/server/src/ws.ts` | create·join의 `requestKey`가 문자열이 아니면 `BAD_REQUEST`(S14). 새 메시지 `recover`(알려진 종류, 토큰 버킷·IP 버킷 사용, `gameId`·`requestKey` 문자열, `abandon`은 참·거짓). 성공하면 그 좌석에 묶음(resume과 같음). R8: 복구한 create는 방 생성 수에 세지 않음, 방 생성 창이 찼어도 같은 키의 이전 결과는 `lookupRequest`로 돌려줌(새 키는 `RATE_LIMITED`), REQUEST_* 오류는 join 실패로 세지 않음, join 실패 창이 찼어도 같은 키로 앉은 좌석은 코드 조회 없이 돌려줌, 새 abandon 묘비는 IP당 `abandonWindowMs`(10분)에 `maxAbandonsPerWindow`(20)개(넘으면 묘비 없이 확인만: done은 돌려주고 기록 없음은 `RATE_LIMITED`). 키·해시는 로그에 남기지 않음 |
| `apps/server/src/security.test.ts` | 운영 기본값 시험에 `abandonWindowMs: 600_000`·`maxAbandonsPerWindow: 20`을 더함(시험 수 그대로) |

새 오류 코드(RoomError·전송 계층 `error.code`): `REQUEST_KEY_REUSED`(같은 키 + 다른 내용), `REQUEST_EXPIRED`(포기했거나 지워진 요청, 다시 실행 안 함), `REQUEST_NOT_FOUND`(그 키로 앉은 좌석 없음). 형식이 틀린 키는 `BAD_REQUEST`.

### 7.3 회귀 테스트

| 파일 | 수 | 내용 |
|---|---|---|
| `packages/room-core/src/roomCore.test.ts` › 7단계 3묶음 | 18개(29 → 47) | 키 형식·해시 도메인, 지문(키 정렬·중첩·결정성·깊이·순환·bigint), create·join 멱등(10번 재전송, 행 수·initRoom·알림 없음), 다른 내용·다른 게임 → REUSED, 거절·오류는 기록 없음, 정규화한 코드 지문, 닫힌 방 복구, 새 판 요청자 확인은 실행 때만, 형식 오류 BAD_REQUEST·예전 호출 그대로, 정합성 틈 → EXPIRED, recover·abandon 묘비, 다른 게임 기록, `lookupRequest`, purge → purged 묘비 → 24시간 뒤 삭제, abandoned 만료, 묘비 삭제 뒤 체크포인트와 파일·WAL에 키·해시 없음, `core_requests` 없는 기존 파일 DB |
| `apps/server/src/recovery.test.ts`(새 파일) | 7개 | 운영 기본값(`DEFAULT_LIMITS`, 시간 창만 가짜 제한 시계): recover 형식 검사 14가지·묶음·접속 알림·실패 시 묶음 유지·다른 좌석 연결에 키 없음, 예전 create·join 그대로, 복구는 방 생성 수에 안 셈·창이 차도 같은 키 복구, REQUEST_* 25번에도 연결·IP 창 그대로·창이 차도 같은 키 복구, abandon 상한 20(넘침·막지 않는 것·다른 IP·창 지남), 토큰 버킷 RATE_LIMITED 뒤 같은 키(몰아 보낸 25개 → 버킷 20개만 복구, 방 1), 로그에 키·해시 없음(INTERNAL 경로 포함) |
| `tests/recovery.test.ts`(새 파일, 서버 수준 시나리오) | 14개(2차 +1 → 15, 7.8) | **실제 언어 엔진 + 운영 기본 제한값**, 시나리오마다 새 서버. 아래 표 |

`tests/recovery.test.ts`(ARCHITECTURE 10.3의 목록). 모든 시나리오에서 방·좌석 행 수, 상대 좌석, 키 노출(요청한 연결의 `joined.result.reconnectKey` 밖 어디에도 키 원문 없음, 어떤 연결·로그에도 `requestHash`·`hashKey` 값 없음)을 함께 본다.

| 상황 | 시험 이름(앞부분) | 확인 |
|---|---|---|
| 서버 처리 전 연결 끊김 | 서버 처리 전 연결 끊김 | 마스크한 프레임의 앞부분만 쓰고 소켓을 끊음 → 방·좌석·기록 0, recover `REQUEST_NOT_FOUND`, 같은 키 재전송이 처음 실행(create·join) |
| 커밋 뒤 응답만 유실(create) | 커밋 뒤 응답만 유실 — create | 같은 키 재전송·recover → 같은 방 A(recovered), 카드 그대로, 행 수 그대로, 상대는 B |
| 커밋 뒤 응답만 유실(새 판) | 커밋 뒤 응답만 유실 — 새 판 create(8.2-1) | 끝난 방에 resume 한 연결이 보낸 새 판의 응답을 잃음 → 끝난 방에 앉지 않은 새 연결의 같은 키 재전송 → 새 판 **A** 좌석. 실제 상대 B는 코드 입장으로 **B**(`ROOM_FULL` 없음). 종료 뒤 받은 모든 메시지에 원문 없음 |
| 커밋 뒤 응답만 유실(join) | 커밋 뒤 응답만 유실 — join | 같은 키로 B를 되찾음, 제3자 `ROOM_FULL`, `wm_balances` 행 수 그대로(다시 지급 없음), 되찾은 좌석으로 준비 수락 |
| 같은 요청 반복 | 같은 요청 반복 | 한 연결에서 같은 create 10개를 몰아 보냄 → 방 1, 실행 1·복구 9. 두 연결이 같은 join을 동시에 → 둘 다 B, 실행 1·복구 1 |
| 응답 전 탭 닫기·새로 고침·재접속 | 응답 전 끊고 다른 연결로 recover / 응답 전 탭 닫기(시점 무작위) 9번 | 실행됐으면 recover(abandon이어도) → 같은 좌석. 실행 안 됐으면 recover{abandon} → 묘비 → 늦게 온 원래 create·join은 `REQUEST_EXPIRED`, 그 좌석은 실제 상대 몫으로 남음. 보내자마자 끊기 9번(시점 섞음): 어느 쪽이든 늦은 재전송이 방을 하나 더 만들지 않음 |
| 같은 브라우저 두 탭 | 같은 기기 두 탭이 같은 새 판 키로 동시에 | 새 방 1, 두 탭 모두 A(실행 1·복구 1), 상대는 B |
| 두 참가자 동시 새 판 | 두 참가자가 동시에 새 판 | 새 방 1, 진 쪽 `REMATCH_EXISTS`(메시지에 코드, 기록 없음 → recover `REQUEST_NOT_FOUND`), 진 쪽 코드 입장은 B, 이긴 쪽 같은 키는 A |
| 새 판 결과 확인(8.2-22, 2차) | 새 판 결과 확인(8.2-22 서버 대체 수단) | 7.8 참고. 종료 화면 연결(옛 방 A에 묶임)의 recover{abandon}: 실행된 새 판 키 → 새 판 A(묘비 없음, B는 빈 채, 연결이 새 판으로 옮겨 묶임), 실행 안 된 키 → `REQUEST_NOT_FOUND` + 묘비, 늦은 원래 새 판 요청 `REQUEST_EXPIRED` |
| 같은 식별자에 다른 내용 | 같은 키에 다른 요청 내용 | 다른 cardId, 사전 버전 빠짐(다른 사전으로 조용히 바꾸지 않음), create↔join, 다른 코드 → `REQUEST_KEY_REUSED`, 방·좌석·기록·잔액 행 그대로. 키 순서만 다른 옵션·소문자·하이픈 코드는 같은 요청(사전 `wm-dict-1` 고정 그대로) |
| 다른 참가자의 복구 시도 | 다른 참가자의 복구 시도 | 초대 코드·roomId·reqId·commandId·그 조합, DB가 새어 알게 된 `requestHash`·`hashKey` 값을 키로 써도 `BAD_REQUEST`·`REQUEST_NOT_FOUND`·`REQUEST_EXPIRED`뿐. 새 키로 코드 입장하면 빈 B에만 앉음, 그다음은 `ROOM_FULL`, resume `BAD_KEY`, 새 판 `REMATCH_FORBIDDEN`. A 좌석은 키로만 돌아옴 |
| 서버 재시작 | 서버 재시작(파일 DB) | create·join 응답을 잃은 뒤 서버를 닫았다 같은 파일로 다시 열어 같은 키 재전송·recover → 같은 방·좌석, 행 수 그대로, 파일·WAL에 키 원문 없음 |
| 복구 기간 만료 | 복구 기간 만료 | 로비 6시간·끝난 방 24시간 삭제 → 같은 키 `REQUEST_EXPIRED`(방 되살리지 않음), 묘비 24시간 뒤 `REQUEST_NOT_FOUND`, abandon 묘비도 24시간에 지워짐 |
| 종료된 방 | 종료된 방 | 진행 중 recover는 시작 시각·20분 마감·버전 그대로. 종료 뒤 같은 키 create·join·recover → 닫힌 방 뷰(`messages` 빈 배열, 원문 0), 새 방 없음. 24시간 뒤 purge → purged 묘비 2개(fp·room_id·seat_id 없음), DB 파일·WAL에 키·원문·roomId 없음. 묘비 만료 뒤 `requestHash`·`hashKey` 값도 파일에 없음 |

기존 시험(사전 고정 M3, 원장 M1·M4, 타이머·삭제 M5, `security.test.ts` 43개, `server.test.ts` 4개)은 그대로 통과한다.
새 시험은 다른 시험처럼 포트 0(OS가 고르는 포트)을 쓴다. 임시 파일은 `os.tmpdir()` 아래에 만들고 지운다(이번 실행은 `TMPDIR`을 스크래치로 둠).

### 7.4 감도

서버 담당 파일만 덮어쓴 깨끗한 사본(`e9bf976` + 위 파일)에서 핵심 분기를 하나씩 되돌리고 새 시험 3파일을 돌렸다(`scratchpad/p7-server/scripts/mutate.py`, 기록 `mutation.log`). 15가지 모두 새 시험이 하나 이상 실패했다.

| 되돌린 것 | 실패한 새 시험 수 |
|---|---|
| M1 기록 조회 없음(매번 실행) | 28 |
| M2 지문 비교 없음 | 6 |
| M3 묘비를 기록 없음으로 봄 | 8 |
| M4 purge 때 purged 전환 없음 | 4 |
| M5 abandon 묘비 없음 | 7 |
| M6 묘비 만료 삭제 없음 | 5 |
| M7 create의 done 기록 없음 | 28 |
| M8 요청 키를 좌석 키로 쓰지 않음 | 25 |
| M9 복구 create도 방 생성 수에 셈 | 1 |
| M10 창이 차면 복구도 RATE_LIMITED | 2 |
| M11 REQUEST_*를 join 실패로 셈 | 1 |
| M12 abandon 상한 없음 | 1 |
| M13 recover가 좌석에 묶지 않음 | 1 |
| M14 `recovered` 표시 없음 | 26 |
| M15 기록 해시의 도메인 구분 없음 | 1 |

### 7.5 측정

`scratchpad/p7-server/scripts/measure.ts`(room-core + word-mass 어댑터 + 가짜 분석기, 파일 DB·WAL·secure_delete, 1,000번 평균, 3회).

| 항목 | 값 |
|---|---|
| create(키 없음) | 0.24~0.27ms |
| create(요청 키) | 0.32~0.40ms(해시 2번·지문·기록 한 행) |
| 같은 키 재전송(복구) | 0.040~0.053ms |
| recover / recover{abandon}(기록 없음) | 0.036~0.044ms / 0.052~0.061ms |
| purge tick(방 2,000개, 그중 1,000개의 done → purged 전환 포함) | 74~79ms |
| 묘비 2,000개 만료 tick | 7.1~7.9ms |
| 할 일 없는 tick | 0.008~0.009ms |

### 7.6 실행 결과

- 이 장의 숫자는 `e9bf976` 위에 서버 담당 파일만 덮어쓴 깨끗한 사본에서 낸 것이다. 같은 시각 작업 트리에는 클라이언트 트랙이 고치는 중인 파일이 있어 `tsc`가 그쪽(`apps/client/src/storage.test.ts`·`ended.ts`)에서 오류를 냈다. 서버 담당 파일에서 난 오류는 없다.
- `npx tsc -p tsconfig.json --noEmit` 0 오류. `npx vitest run` 19개 파일 **545개 전부 통과**(전: 17개 파일 506개, 새 39개 = room-core 18 + 전송 계층 7 + 시나리오 14), 약 20초.
- 반복: 새 시험 3파일(68개)을 8번 연속 모두 통과. CPU 4개 중 3개를 바쁜 루프로 채운 부하 아래에서 전체(545개)를 3번 모두 통과.
- 나중에 작업 트리 전체(클라이언트 트랙의 진행 중 파일 포함)에서도 `tsc` 0 오류, `npx vitest run` 22개 파일 578개 통과(그 시각 기준, 최종 합계는 통합 검증 기록).
- 실패를 덮지 않음: 시나리오 시험을 처음 쓸 때 실패 4건이 있었고 모두 시험 쪽 잘못이었다(제품 코드는 그대로).
  - 무작위 닫기 12번을 연결 하나로 확인해 운영 연결 버킷(20)을 넘음 → `RATE_LIMITED`. 9번(연결 하나에 18개)으로 줄임.
  - 진행 중에 정상으로 오간 원문까지 '종료 뒤 재전송'으로 셈 → 종료 뒤 받은 메시지만 보게 고침.
  - 로비에서 혼자 `ready`가 거절됨을 수락으로 단언 → commandId만 쓰게 고침. 키 노출 검사의 '키 주인 연결' 목록에서 recover 연결 하나를 빠뜨림 → 더함.
  - 공격자 시나리오에서 abandon 뒤 같은 추측 키가 `REQUEST_EXPIRED`인 것을 빠뜨림, 앉은 연결로 새 판 거절 코드를 확인함 → 기대값·연결을 고침.

### 7.7 남는 틈

- **요청 키 없이 보내는 예전 방식**(시험·직접 프로토콜)은 예전 그대로다(7.1의 R-2·R-3). 서버는 코드로 들어오는 사람이 누구인지 모르므로, '내가 연 판에 코드로 들어가지 않기'는 화면이 항상 키를 보내고 확인을 먼저 하는 것(R6)에 기댄다.
  - 2차 재현(7.8 C3b): 요청 키를 보내더라도 새 판을 연 사람이 그 기록을 확인하지 않고 **새 키로** 코드 입장하면 여전히 B에 앉는다. 서버가 받는 입력이 실제 상대의 입장과 같아서다. 서버 단독 차단은 계약 변경이 필요하다(7.8).
- abandon 창(IP당 10분 20개)이 차면 기록 없는 요청에 묘비를 남기지 못한다(`RATE_LIMITED`). 그동안 늦게 도착한 원래 요청은 실행될 수 있다. 실행되면 그 키로 되찾을 수 있으므로 좌석을 잃지는 않는다.
- 묘비가 지워진 뒤(삭제·포기 + 24시간) 같은 키는 '기록 없음'이라 다시 실행된다. 클라이언트가 보류 기록을 24시간 넘게 들고 있지 않는다는 R5 전제에 기댄다(지켜도 새 방이 하나 생길 뿐 남의 좌석은 얻지 못한다).
- done 기록은 방과 함께 산다(따로 만료 없음). 방 수명(로비 6시간, 진행 20분, 끝난 뒤 24시간)이 상한이다.
- 시작 전 좌석 반납(leave)은 범위 밖이다(R9). 되찾은 좌석에서 사용자가 떠나면 로비 6시간 뒤 삭제까지 남는다.
- 단일 프로세스 + 한 SQLite 파일 전제(8.2-17)는 그대로다. 같은 키의 동시 요청이 한 번만 실행되는 것도 이 전제 위에서다.

### 7.8 2차 재수정: 독립 검증의 열린 항목(8.2-1·8.2-22)

독립 검증(서버)은 8.2-1과 8.2-22를 '부분'으로 남겼다(서버 쪽은 고쳐졌고 남은 부분은 화면 몫이라는 판단).
서버 담당이 현재 작업 트리(`e9bf976` + 7단계 미커밋 변경)에서 다시 재현했다.

- 방법: `scratchpad/p7-server2/repro-c3b.ts`(tsx, 실제 언어 엔진, 운영 기본 제한값, `:memory:`, 가짜 시계, 경우마다 새 서버). 결과 `scratchpad/p7-server2/repro-c3b-cur.json`.
- '응답만 유실'은 끝난 방에 resume 한 연결이 새 판 create를 보내고, 같은 reqId의 응답이 오면 읽지 않고 `terminate()` 하는 것으로 흉내 냈다.

| 경우 | 관측 | 판단 |
|---|---|---|
| C3 새 판 응답 유실 → 같은 키 재전송·recover(화면이 R6를 지킬 때) | recover·같은 키 create 모두 새 판 A(`recovered`), 실제 상대 B, 방 2개 그대로 | 고쳐짐 |
| C3b1 새 판 응답 유실 → A가 묶이지 않은 새 연결에서 새 키로 코드 입장 | A가 **B**, 실제 상대 `ROOM_FULL` | 서버 단독으로는 구분할 수 없음 |
| C3b2 같은 상황에서 옛 방 A에 resume으로 묶인 연결이 코드 입장 | A가 **B**, 실제 상대 `ROOM_FULL` | 실제 화면은 이 모양으로 보내지 않음(아래) |
| R22 종료 화면 연결의 recover로 결과 확정 | 실행된 키 → 새 판 A(연결은 새 판으로 묶임), 실행 안 된 키 + abandon → `REQUEST_NOT_FOUND` + 묘비, 늦은 원래 요청 `REQUEST_EXPIRED`, 방 수 그대로 | 동작 |

- C3b1이 실제 화면의 경로다. 종료 화면의 [들어가기]는 `#/join/<코드>`로 옮기고, `main.ts`의 route가 앞 화면을 먼저 정리하며, 방 화면 정리(`room.ts` `mountRoom`의 반환 함수)가 다음 주소가 방이 아니면 `conn.release()` 한다.
  그래서 입장은 묶이지 않은 새 연결에서 간다. 서버가 받는 것은 실제 상대의 입장과 같은 모양이다:
  `{t:'join', reqId, gameId, code, requestKey(새 무작위 키)}`, 연결 묶음 없음, 원격 IP(두 사람이 같은 와이파이면 같다).
  새 판을 연 사람이라는 증명(옛 방 좌석 키나 새 판 요청 키)이 메시지에 없으므로 서버가 거절할 근거가 없다.
- 그래서 이 경로는 계약대로 화면의 R6가 막는다. 미확인 새 판 기록이 있으면 종료 화면이 [들어가기]를 보이지 않고, 입장 화면도 들어가기 전에 이 기기 기록을 먼저 확인한다. 이 확인의 시험은 클라이언트 트랙 몫이다.
  저장소를 못 쓰는 브라우저에서 새로 고치면 기록과 옛 방 좌석 키를 함께 잃는다. 그 사람이 상대에게서 새 판 코드를 받아 입장하면 B에 앉는다. 이것은 남는 틈이다.
- 묶인 연결만 막는 서버 방어(연결이 새 판을 연 옛 방 좌석에 묶여 있으면 그 새 판 코드 입장을 거절)는 넣지 않았다. 실제 화면 경로(C3b1)에서는 한 번도 작동하지 않기 때문이다.
- 서버 단독 차단에는 프로토콜 변경이 필요해 계약 변경 요청으로 남겼다(팀장 결정). 안: join에 옛 방 좌석 증명(선택 필드)을 싣고, 새 판 방의 남은 좌석은 옛 방에서 새 판을 열지 않은 좌석의 증명이 있을 때만 앉게 한다.
  대가: 옛 방 좌석 키를 잃은 상대(저장소 없음 + 새로 고침)는 그 새 판에 들어가지 못하고 새 방을 만들어야 한다. 새 판 코드를 제3자에게 줘도 들어가지 못한다.
- 8.2-22: 서버 쪽 결함은 없다. 대체 수단(보류 기록 + recover)이 결과를 확정하는 서버 흐름을 저장소 시험으로 고정했다(새 시험 1개).

새 시험: `tests/recovery.test.ts` › '새 판 결과 확인(8.2-22 서버 대체 수단)…'

1. 커밋 뒤 응답을 잃은 새 판. 새로 고친 종료 화면 연결(옛 방 A에 묶임)이 `recover{abandon}`을 보내면 새 판 A를 받는다(키 = 요청 키, `recovered`).
   묘비는 남지 않고 새 판 B 좌석은 빈 채다. 연결이 새 판으로 옮겨 묶여 실제 상대(옛 방 B 연결)의 코드 입장 알림을 받는다. 옛 방 A는 옛 키로 그대로 resume 되고 새 판 코드가 보인다.
2. 서버에 닿기 전에 끊긴 새 판. `recover{abandon}`은 `REQUEST_NOT_FOUND`와 abandoned 묘비를 남기고, 연결 묶음은 그대로다.
   늦게 온 원래 새 판 요청(옛 방 A에 묶인 연결)은 `REQUEST_EXPIRED`이고 방 수와 `wm_rooms.rematch_code`도 그대로다. 그 뒤 상대가 연 새 판에 코드로 들어가면 B에 앉는다.

감도: 스크래치 사본(`scratchpad/p7-server2/mut/`, `mutate2.py`, 기록 `mutate2.log`)에서 분기를 하나씩 되돌렸다. 네 가지 모두 새 시험이 실패했고, 되돌리지 않은 사본에서는 통과했다.

| 되돌린 것 | 새 시험 |
|---|---|
| MA abandon 묘비 없음 | 실패 |
| MB 새 판 create는 기록 조회를 건너뜀 | 실패 |
| MC recover 성공이 연결을 묶지 않음 | 실패 |
| MD recover가 done 기록에도 만료로 답함(실행된 새 판을 잃음) | 실패 |

실행(작업 트리 전체, 2026-12-01 03:29Z, `e9bf976`-dirty, Node v22.23.5, CPU 4):

- `npx tsc -p tsconfig.json --noEmit` 0 오류.
- `npx vitest run` 22개 파일 579개 통과. 실행 기록은 `test-results/vitest/20261201T032955Z_e9bf976-dirty/`이고 사본은 `scratchpad/p7-server2/vitest-full-1-archive/`에 있다.
- 문서를 고친 뒤 03:32Z에 tsc와 전체 Vitest를 다시 돌려 같은 결과를 얻었다(0 오류, 579개 통과, `test-results/vitest/20261201T033205Z_e9bf976-dirty/`).
- `tests/recovery.test.ts` 단독 15/15.
- 실패는 없었다.
