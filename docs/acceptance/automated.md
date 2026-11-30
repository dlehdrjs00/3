# 자동 인수 테스트 (M1~M6)

ARCHITECTURE 6장의 인수 테스트 M1~M6을 **실제 분석기·실제 사전·실제 어댑터·실제 room-core**로 자동화한 결과다.
가짜 엔진(`fakeEngine.testutil.ts`의 가짜 분석기·가짜 사전)은 쓰지 않는다. 필요한 항목은 실제 WebSocket 서버까지 통과시킨다.
화면 동작(IME 조합, 칩·버튼, 레이아웃)은 이 문서가 아니라 [e2e.md](e2e.md)가 다룬다(아래 4절 검증 등급 표).

## 1. 실행

```bash
npx vitest run tests/acceptance      # M1~M6만(약 15초)
npm test                             # 전체(인수 테스트 포함, 약 20초)
```

- 마지막 실행: 2026-11-30, 6개 파일 **121개 테스트 전부 통과**, 인수 테스트만 벽시계 약 15초(파일별: M4 12~15초, M3 2.0~2.5초, 나머지 각 0.5초 안팎).
  전체 `npx vitest run`은 13개 파일 424개 테스트 전부 통과, 약 19~21초. CPU 4개를 다른 작업과 나눠 쓰는 환경이라 시간은 ±30% 흔들린다.
- 실패하는 테스트 없음. `it.skip`·`it.fails`·완화한 기대값 없음.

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
| WebSocket | `apps/server/src/main.ts`의 `startServer({port: 0, host: '127.0.0.1', dbPath: ':memory:', clock, tickMs: 0})`(실제 언어 엔진 연결). Node `ws` 클라이언트 2~4개 연결. tick은 `tickNow()`로 직접 |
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
    방 5개 끝마다 원장 행을 처음(1:1)부터 재생 = DB 잔액 = 모델, 영수증별 원장 행(표제어·개수·송수신·commandId·사전 버전) 일치, 영수증 이동 합 = 원장 합, 종료 집계 = 영수증 독립 계산.
- **판정**: 합격.

#### 고정 시드 1만 건의 구성

- 시드 `20261130`(mulberry32), 방 5개 × 2,000건 = 10,000건, `room-core.command`(in-process 서버 send 경로), 명령마다 시계 +20ms. 방마다 끝에 `end` 1건(집계 확인용, 1만 건에 넣지 않음).
- 명령 고르기: send 50% / 중복 commandId 재전송 14% / ack 12% / signal 10% / withdrawSignal 6% / hideSignal 5% / ready·selectCard 3%.
- send 문장: 사전 예문 36%(310문장), 골든 턴 20%(51턴, 정해진 choices), 무료 문장 12%(응·ㅋㅋ·ㅎㅎ·ㅠㅠ·그런 거 아니야·4랑 해·486 …12개), 거절 문장 14%(우회 표본 67개 + ㅅㄹㅎ·saranghae 등 6개), 동형어 18%(8문장).
  동형어는 70% 바른 뜻, 15% 뜻 없음(→ SENSE_REQUIRED), 15% 후보 아닌 뜻(→ SENSE_INVALID). 5%는 NFD로, 5%는 첫 글자 뒤에 U+200B를 넣어 보냄.
  6%는 미리보기 이동을 조작(→ PREVIEW_MISMATCH), 10%는 1~3 낮은 expectedVersion(→ STALE_VERSION).
- 중복 재전송: 앞서 보낸 명령 하나를 골라 같은 commandId에 다른 종류·다른 페이로드·낮은 버전으로 → 언제나 처음 outcome 그대로, 방 상태 그대로.
- 모델: 순수 원장(`ledger/pure.ts`의 checkMoves/applyMoves)과 같은 분석(`analyze`)으로 기대 코드(STALE → 분석 오류 → SENSE_INVALID → SENSE_REQUIRED → PREVIEW_MISMATCH → INSUFFICIENT → 수락)를 미리 정하고 서버 결과와 비교한다.

| 결과 | 건수 | 결과 | 건수 |
|---|---|---|---|
| send 수락 | 2,129 | 중복 재전송(처음 outcome) | 1,419 |
| send INSUFFICIENT | 1,352 | ack 수락 / UNKNOWN_SEQ | 590 / 626 |
| send ANALYSIS_ERROR | 608 | signal 수락 / SIGNAL_ACTIVE / UNKNOWN_LEXEME | 353 / 548 / 85 |
| send STALE_VERSION | 509 | withdrawSignal 수락 / NO_SIGNAL | 348 / 222 |
| send PREVIEW_MISMATCH | 217 | hideSignal 수락 / NO_SIGNAL | 154 / 323 |
| send SENSE_REQUIRED | 125 | ready·selectCard NOT_LOBBY / STALE_VERSION | 250 / 29 |
| send SENSE_INVALID | 113 | 합계 | 10,000 |

방별: 수락 send 432·422·410·441·424, 원장 행 593·571·561·591·585, 이동 개수 595·573·562·595·585, 집계 줄 146·144·140·143·139. 약 12~15초.

### M5 손 내밀기·즉시 종료·집계·원문 삭제·보관 — 통과

- **환경**: in-process(실제 엔진, 테스트 시계) + 실제 WebSocket 서버(`log` 옵션 없이 띄워 기본 `console.log`를 쓰게 하고 `console.log/info/warn/error/debug`를 가로챔).
- **입력·관측**
  - 손 내밀기: A [미안]에 손 내밂(버전 4 그대로) → B 무시하고 "고마워"(버전 5, [고맙다]만 2:0) → B 숨김(B 화면에서만 사라짐, A는 자기 요청을 계속 봄, A 뷰에 숨김 여부 없음, 버전 5) → A 거둠(버전 5).
    [미안] 끝까지 1:1, 바뀐 표제어는 [고맙다] 하나, 원장 1행. 손 내민 채 20분 만료 → 집계 줄은 [고맙다]뿐(강제 양도 없음).
  - 몰아서 반환: A가 세 메시지로 저녁·먹다·조금·기다리다·미안을 보낸 뒤 B가 "미안해, 저녁 먹고 조금만 기다려" 한 메시지로 다섯 개를 되돌림 → 수락, 155개 모두 1:1.
    집계 5줄 모두 A→B 1·B→A 1·반환 1·왕복, 한 방향 목록 비어 있음.
  - 즉시 종료: B end → 이후 send(양쪽)·ack·signal·end 모두 `ROOM_CLOSED`, 양쪽 뷰 phase ended·메시지 0, `ended {reason: manual, by: B, purgeAt = 종료 + 24h}`.
    WebSocket: A end → B에게 ended 뷰가 발행되고(메시지 0, by A) B의 send `ROOM_CLOSED`.
  - 경합(커밋 순서): in-process — end 먼저면 send 거절(옛 버전이면 STALE_VERSION, 최신 버전이면 ROOM_CLOSED)·집계 0줄, send 먼저면 집계에 [사랑] B→A 1.
    WebSocket 8판(end·send를 거의 동시에, 시작 순서 번갈아): `send→end` 4판(send versionAfter v+1, end v+2, 집계에 포함), `end→send` 4판(end v+1, send는 같은 옛 버전이라 STALE_VERSION, 최신 버전으로 다시 보내면 ROOM_CLOSED, 집계 제외).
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
  - 서버 로그: WebSocket 시나리오에서 보낸 원문 17개(수락·거절·깨진 JSON 프레임 안의 글 포함)를 가로챈 콘솔 출력에서 검색 → 0건.
    로그가 실제로 나오는 오류 경로도 지나가게 했다(시험용으로 방의 사전 버전을 없는 값으로 바꿔 send → `[ws] 처리 오류 t=cmd code=INTERNAL`, tick → `[word-mass] 만료 처리 실패(다음 tick에 다시 시도)`).
    가로챈 줄 2개 모두 코드만 있고 원문 없음.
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
| SQLite 파일 바이트 수준 삭제(WAL·빈 페이지) | 미검증(합격 기준 밖) — 5절 관찰 1 | 테스트는 `:memory:`와 테이블 열만 본다 |
| 여러 서버 프로세스가 한 DB를 쓰는 배치 | 미검증 | 서버 커밋 순서는 단일 프로세스(동기식 node:sqlite)를 전제로 한다(ARCHITECTURE 4.1) |

## 5. 관찰(합격 기준 밖, 제품 코드는 고치지 않음)

1. **SQLite 파일에 지운 원문 바이트가 남는다.** 실제 서버 설정(`apps/server/src/app.ts` `openDb`: 파일 DB, `journal_mode=WAL`, `secure_delete` 꺼짐)과 같은 파일 DB에서
   메시지를 보내고 `end`한 뒤 파일 바이트를 UTF-8로 검색하면, 행은 지워졌지만 원문이 `-wal` 파일에 남고, 체크포인트 뒤에는 본 DB 파일의 빈 페이지에 남는다(파일을 닫은 뒤에도).
   `PRAGMA secure_delete = ON`을 켜고 `PRAGMA wal_checkpoint(TRUNCATE)`를 하면 두 파일 모두에서 사라지는 것을 확인했다(체크포인트 전에는 WAL에 여전히 남음).
   합격 기준(모든 테이블 TEXT 열)은 만족하므로 테스트로 고정하지 않았다. 보고서 bugsForOthers에 재현과 제안을 적었다.
2. **거절 상세가 클라이언트가 보낸 표제어 id를 그대로 저장한다.** `SENSE_INVALID`의 `invalid[].lexemeId`와 손 내밀기 `UNKNOWN_LEXEME`의 `lexemeId`는 클라이언트 입력(최대 128자)을 검증 없이 되돌려 주고
   `core_commands.outcome_json`에 24시간 남는다. 정상 클라이언트는 사전 id만 보내므로 메시지 원문이 들어갈 일은 없지만, 고친 클라이언트는 임의 글을 종료 뒤까지 남길 수 있다(재현: choices의 lexemeId에 글을 넣어 send → end → outcome_json에서 그 글 검색 1건).
3. **end와 send가 거의 동시이고 end가 먼저 커밋되면** send는 `ROOM_CLOSED`가 아니라 `STALE_VERSION`을 받는다(계약 2번: 버전 검사가 어댑터 판단보다 먼저). 판정(집계 제외)은 맞고,
   최신 버전으로 다시 보내면 `ROOM_CLOSED`다. 클라이언트가 이때 "상대가 먼저 보냈어요"류 안내를 띄우더라도 곧 ended 뷰로 바뀌는지는 e2e 쪽에서 볼 일이다.
