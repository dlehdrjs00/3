# 자동 인수 테스트 (M1~M6)

ARCHITECTURE 6장의 인수 테스트 M1~M6을 **실제 분석기·실제 사전·실제 어댑터·실제 room-core**로 자동화한 결과다.
가짜 엔진(`fakeEngine.testutil.ts`의 가짜 분석기·가짜 사전)은 쓰지 않는다. 필요한 항목은 실제 WebSocket 서버까지 통과시킨다.
화면 동작(IME 조합, 칩·버튼, 레이아웃)은 이 문서가 아니라 [e2e.md](e2e.md)가 다룬다(아래 4절 검증 등급 표).

## 1. 실행

```bash
npx vitest run tests/acceptance      # M1~M6만(약 15초)
npm test                             # 전체(인수 테스트 포함, 약 20초)
```

- 마지막 실행: 2026-11-30(4단계 서버 재수정 뒤, 6.5절), 6개 파일 **122개 테스트 전부 통과**, 인수 테스트만 벽시계 약 10초(파일별: M4 9~11초, M3 1.7~2.5초, 나머지 각 0.5초 안팎).
  전체 `npx vitest run`은 16개 파일 469개 테스트 전부 통과(4단계 회귀 테스트 파일 3개 추가: `review.test.ts`·`pure.test.ts`·`security.test.ts`, 재수정 회귀 6개 추가), 약 15~20초.
  CPU 4개를 다른 작업과 나눠 쓰는 환경이라 시간은 ±30% 흔들린다.
- 실패하는 테스트 없음. `it.skip`·`it.fails`·완화한 기대값 없음.
- 4단계(ARCHITECTURE 9.1)로 기대가 바뀐 곳과 새 회귀 테스트는 **6절**에 모았다(서버 독립 검토 S1~S14·C18).

### 1.1 실행 환경(모든 항목 공통)

| 항목 | 값 |
|---|---|
| Node | v22.23.5(내장 `node:sqlite`) |
| OS | Ubuntu 24.04.5 LTS, Linux 6.18 x86_64, CPU 4개(공유) |
| 테스트 도구 | Vitest 3.2.7(`environment: node`) |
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
| C18 보안 헤더 | `apps/server/src/http.ts`: 모든 응답에 `Content-Security-Policy`(9.1의 정확한 값)·`X-Content-Type-Options: nosniff`·`Referrer-Policy: no-referrer`(+ 기존 `X-Frame-Options: DENY`). 빌드 전 안내 페이지의 인라인 `<style>` 제거 | `security.test.ts` › C18(index·SPA 폴백·자산·404·healthz·/ws 426 모두 / 안내 페이지) | 아래 6.2 |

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
| N5 옛 Safari의 CSP `connect-src 'self'` | 고치지 않음(9.1의 정확한 값은 팀장 결정). 이 환경에는 Chromium만 있어 확인하지 못함 | — | 계약 변경 요청으로 넘김: WebKit 버그 201591은 235873(“CSP: Improve compatibility of source matching”, 2022년 1~4월 패치)의 중복으로 닫혔다. 어느 Safari에서 고쳐졌는지는 확인하지 못했다(bugs.webkit.org가 세션 네트워크 밖) |

- 운영 기본 제한값으로 도는 `apps/client/smoke.mjs --no-build`(클라이언트 트랙 소유, 확인만, `SMOKE_PORT=8843`, 그때의 `apps/client/dist`): **통과 61, 실패 0**(재접속·같은 commandId 재전송·콘솔 오류 없음 포함).
  검증 담당의 `s_normal_play`(운영 기본값, 20분 정상 대화·다시 붙기 9번): 양쪽 send 150건씩 수락, 늦게 수락된 send 0, 남은 대기 0. `s45_limits`: 결과 그대로(방 20개, join 대입 20건 뒤 1008, 51번째 연결 1013, ping 2만 건 모두 pong).

