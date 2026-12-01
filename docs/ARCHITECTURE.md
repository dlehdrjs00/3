# 설계·계약·소유권 (팀 공용 브리프)

이 문서는 팀장(통합 책임자)이 고정한다. 모든 작업자는 이 문서와 두 계약 파일을 기준으로 일한다.

- `packages/room-core/src/contracts.ts` — 방 생성·입장·복귀·명령 중복 방지 계약, WebSocket 프로토콜
- `packages/word-mass/src/contracts.ts` — 사전 구조, 분석 결과, 명령, 영수증, 좌석별 뷰
- `packages/word-mass/src/ledger/pure.ts` — 순수 원장 계산(팀장 작성, 서버·클라이언트 공유)

계약을 바꿔야 하면 **고치지 말고** 보고서의 "계약 변경 요청"에 적는다. 팀장만 계약을 바꾼다.

## 0. 실행 환경

- Node 22(내장 `node:sqlite`의 `DatabaseSync` 사용, 네이티브 모듈 없음), TypeScript 5.9, `tsx`로 서버 실행
- 클라이언트: 바닐라 TypeScript + Vite 6 (프레임워크 없음), `apps/client`
- 테스트: Vitest 5.1.2 (`npm test`, 6단계에 3.2.7에서 올림, 9.4), E2E: 전역 설치된 `playwright`(Chromium만 있음, WebKit 없음)
- 단일 루트 package.json(작업공간 없음). 패키지 간에는 **상대 경로 + `.ts` 확장자**로 import 한다.
  예: `import { analyze } from '../../word-mass/src/analyzer/index.ts'`
- 새 npm 의존성 추가 금지(필요하면 보고). 이미 설치: ws, vite, vitest, tsx, typescript, concurrently.
  버전은 `package.json`에 정확히 고정한다. 운영 의존성은 `ws` 8.23.1 하나다(9.4 결정 3)

## 1. 디렉터리와 소유권

| 경로 | 소유 | 내용 |
|---|---|---|
| `packages/room-core/src/contracts.ts` | 팀장 | 계약 |
| `packages/room-core/src/*.ts` (그 외) | 방·원장 서버 담당 | SQLite 저장소, 코드 발급, 재접속 키, 중복 방지, 버전 검사, 뷰 발행 |
| `packages/word-mass/src/contracts.ts`, `ledger/pure.ts` | 팀장 | 계약, 순수 원장 |
| `packages/word-mass/src/analyzer/**` | 언어 엔진 담당 | 정규화, 한글 유틸, 활용 생성, 색인, 분석, 빌더 선택지 |
| `packages/word-mass/src/analyzer/rules/**` | 언어 엔진 담당 | 버전 있는 문법 표(조사·어미·보조용언·계사) |
| `packages/word-mass/src/dict/**` | 언어 엔진(1단계 핵심 어휘) → 사전·콘텐츠 담당(2단계 확장) | 이동·무료 어휘, 카드, 연습, 공개 무료 정책, 버전 등록부 |
| `packages/word-mass/src/adapter/**` | 방·원장 서버 담당 | 이 게임의 GameAdapter(SQLite 원장 트랜잭션, 타이머, 종료·삭제) |
| `apps/server/**` | 방·원장 서버 담당 | HTTP 정적 제공 + WebSocket 전송 + tick |
| `apps/client/**` | 클라이언트 UI 담당 | 화면 전체, 연습 모드 |
| `tests/**` | 검수 담당 (각 담당은 자기 모듈 단위 테스트를 `packages/**/X.test.ts`에 둔다) | M1~M6 |
| `e2e/**` | E2E·모바일 검수 담당(4단계부터 클라이언트 트랙이 이어받음) | Playwright 두 기기 시나리오 |
| `docs/ACCEPTANCE.md` | 팀장(문서 담당 위임) | 검수 색인: 검수 ID별 실행 환경·입력·관측 결과·구분, 알려진 틈 |
| `docs/acceptance/automated.md` | 검수 담당(M1~M6) · 방·원장 서버 담당(서버 트랙, 6장 서버 회귀) | 자동 인수 테스트 결과, 서버 회귀·재현 측정 |
| `docs/acceptance/e2e.md`, `docs/acceptance/devices.md` | 클라이언트 UI 담당(클라이언트 트랙) | E1~E16 두 기기 E2E 결과·클라이언트 결함 상태, 실기기 점검표 |
| `docs/acceptance/playtest.md` | 검수 담당 · 클라이언트 UI 담당(클라이언트 트랙) | 사람 대상 재미·균형 검증 인계 |
| `README.md` | 팀장 | 설치·실행·한 판 재현·테스트 명령 |

## 2. 규칙 요약

- 닫힌 입장 사전의 이동 표제어(뜻 단위 id)는 모두 A=1, B=1로 시작, 총량 2. 무료어는 잔액이 없다.
- 보낸 메시지의 이동어는 **쓴 횟수만큼** 보낸 사람 → 받는 사람으로 옮겨 간다. 부정·인용도 센다.
- 하나라도 부족하면 문장 전체 거절, 채팅도 움직이지 않고 초안은 남는다. 음수 잔액은 없다.
- 희소어 선점·일상어 4개 같은 변형은 넣지 않는다. 가입·현금·승패·사랑 점수 없음.
- 방은 참가 시점의 사전 버전·분석 규칙 버전·총량으로 고정된다.
- 서버 기준 20분. 남은 1분에 마지막 답장을 권하되 강제하지 않는다. 누구나 즉시 종료 가능. 만료 시 서버가 닫는다.
- 종료 즉시: 채팅 읽기·전송 닫음, 원문·원장 행 삭제, 집계 영수증만 남김. 24시간 뒤 방·영수증·중복 처리용 메타데이터까지 삭제.
- 원문을 로그·분석 기록으로 복제하지 않는다(서버 로그에 본문 금지).

## 3. 분석기 명세 (언어 엔진 담당)

### 3.1 공개 API — `packages/word-mass/src/analyzer/index.ts`

```ts
export const ANALYZER_RULES_VERSION: string;               // 'wm-rules-1'
export function compileDict(def: DictDef): CompiledDict;   // 결정론적, 브라우저에서도 동작(Node 모듈 금지)
export function analyze(text: string, dict: CompiledDict, opts?: AnalyzeOptions): Analysis;
export function formOptions(dict: CompiledDict, lexemeId: string): FormOption[]; // 빌더: 대표 활용형·조사 결합형
export function freePalette(dict: CompiledDict): Array<{ cat: FreeCategoryId; label: string; items: string[] }>;
export function lexemeLabel(dict: CompiledDict, lexemeId: string): string;       // '[사랑]', '사과(과일)'
```

`packages/word-mass/src/dict/registry.ts`:

```ts
export const CURRENT_DICT_VERSION: string;          // 새 방에 쓰는 버전
export function listDictVersions(): string[];
export function getDictDef(version: string): DictDef;      // 없으면 throw
export function getCompiledDict(version: string): CompiledDict; // 캐시
```

분석기는 순수 함수다. 같은 입력·같은 사전·같은 선택이면 서버와 브라우저에서 같은 결과가 나와야 한다.
`Intl.Segmenter` 등 환경 따라 달라질 수 있는 API를 쓰지 않는다(정규식 유니코드 속성 `\p{...}`는 허용).

### 3.2 정규화 → canonical

1. NFC 정규화(분해형 정상 한글 → 완성형). 바뀌면 notice `NFC_COMPOSED`.
2. 보이지 않는 문자 제거 → `INVISIBLE_REMOVED`: U+200B–200F, U+202A–202E, U+2060–2064, U+2066–2069, U+FEFF, U+00AD,
   U+034F, U+180E, U+FE00–FE0F, U+E0000–E007F, 한글 채움 문자 U+115F, U+1160, U+3164, U+FFA0.
   제거 뒤 이어 붙은 글자는 그대로 분석된다("사\u200B랑해" → "사랑해" → [사랑] 1개). 우회 불가.
3. 공백류(탭·줄바꿈·NBSP 등) 연속 → 공백 하나, 앞뒤 공백 제거 → `WHITESPACE_COLLAPSED`.
4. 그 밖의 제어문자 → 오류 `CONTROL`. 빈 결과 → `EMPTY`. `MAX_TEXT_LEN` 초과 → `TOO_LONG`.

NFKC는 쓰지 않는다(호환 자모가 반쯤 조합되는 우회 경로가 생김). 오프셋은 모두 canonical 기준.

### 3.3 문자 부류

- 한글 음절 U+AC00–D7A3: 분석 대상
- NFC 뒤에 남은 조합용 자모(U+1100–11FF, A960–A97F, D7B0–D7FF), 호환 자모(U+3131–318E), 반각 한글(U+FFA0–FFDC): `JAMO` 오류.
  단, 단독 토큰 `ㅋㅋ`, `ㅎㅎ`, `ㅠㅠ`(정확히 이 두 글자)는 무료 응답칩(`chip`). `ㅋㅋㅋ`, `ㅇㅇ`, `ㅅㄹㅎ` 등은 `JAMO` 오류 +
  제안(ㅋㅋ 칩, `ㅇㅇ`→'응', 초성이 일치하는 등록어 등)
- 숫자 `0-9`: 정해진 형식만(3.7)
- 허용 문장부호(무료 `punct`): `. , ? ! ~ … ' " ‘ ’ “ ” ( )` — 따옴표·괄호는 어절 안에서 **투명**하다
  (`'사랑'이라고` → 따옴표를 건너뛰고 `사랑이라고`로 분석, [사랑] 1개). 나머지 부호는 어절 경계.
- 로마자·키릴·한자·가나·전각 영문 등: `FOREIGN`. 이모지·그 밖의 기호(^, ♡, ㅡ 제외 기호 등): `EMOJI`.

### 3.4 어절 분석 (형태 결합 + 동적 계획법)

어절 = 공백·경계 부호로 나뉜 한글 덩어리(투명 부호 제외). 어절은 **단어 1개 이상의 연속**이다(띄어쓰기 생략 허용:
`저녁먹었어` = [저녁] + [먹다]). 단어 = 아래 중 하나:

1. 체언류(이동 명사, 무료 대명사·지시어·의문어·진행어, 배역명) + 조사 사슬(0개 이상, 음운 조건 검사) 또는 + 계사(이다) 활용형
2. 하다 어근(`hada`) + 하다 활용형 → 그 어근의 표제어 1개(하다 부분은 무료 `ending/functional` 설명)
   형용사 어근 + `eoHada` → `해하다` 활용형(미안해하지 → [미안] 1개)
3. 용언 활용형(이동 동사·형용사, 무료 기능 용언) → 이어서 보조용언 사슬(허가된 꼬리 뒤에서만)
4. 부사·감탄사(조사 제한), 무료 응답·접속·부정 낱말, 응답칩, 숫자 토큰

모든 표면형은 **표(테이블)로 미리 생성**한다(compileDict 시점): 어간 이형태(어/아형, 과거형, 으-삽입형, ㄹ탈락형, 불규칙형)
× 버전 있는 어미 표. 어절 분석은 trie/해시 조회 + 동적 계획법이다.

**결정 규칙(순서대로 적용, 문서화된 결정론):**

- R1 완전 덮기: 어절의 모든 글자가 단어로 덮여야 한다. 일부만 인식하고 나머지를 무료로 흘려보내지 않는다.
  덮이지 않으면 그 어절 전체가 `error`(`UNREGISTERED`) 형태 하나가 된다. 오류 어절의 이동은 세지 않는다(어차피 전송 불가).
- R2 긴 표현 우선: 단어 수가 가장 적은 분해를 고른다. 같으면 앞 단어가 더 긴 분해를 고른다.
- R3 보조용언 자리: 앞 형태의 꼬리(TailTag)가 허가 조건이면(같은 어절 또는 바로 앞 어절의 마지막 형태) 보조용언 읽기(무료)를 고른다.
  `기다려 줘` → [기다리다] + 보조 주다(무료). `그거 줘` → [주다] (이동). 보조 전용 항목(`auxOnly`)은 허가 자리 밖에서 분석되지 않는다.
- R4 동형어: 같은 구간·같은 구조에서 이동 표제어가 둘 이상이면 `ambiguous` + `pendingSenses`. 선택(`choices`)이 구간·표면형과
  일치하고 후보에 있으면 그 표제어로 `move` 확정. 아니면 `invalidChoices`.
- R5 무료/이동 동형 충돌은 **명시한 예외 표**로만 해결한다(`analyzer/rules/<버전>.ts`의 `exceptions`, 문서 `docs/EXCEPTIONS.md`).
  예: 단독 `안` = 부정 부사(무료), `알다`의 관형형 `안`은 생성하지 않음. 단독 `아니` = 응답(무료), `알다+니`는 생성하지 않음.
  compileDict는 예외 표에 없는 무료/이동 표면형 충돌을 발견하면 개발 중 오류로 알린다(테스트로 고정).
- R6 대명사의 조사 결합형은 명시 목록으로만 만든다(`나`+`가`는 없음 → `나가`는 [나가다]).
- R7 호격 조사 `아/야`는 배역명 뒤에서만.

### 3.5 핵심 분석 기대값 (반드시 테스트로 고정)

| 입력 | 이동(표제어 id × 개수) | 비고 |
|---|---|---|
| 저녁 먹었어? | 저녁×1, 먹다×1 | `?` 무료 |
| 응, 방금 먹었어 | 먹다×1 | 응·방금 무료 |
| 조금만 더 기다려 | 조금×1, 기다리다×1 | 만(조사)·더 무료 |
| 내가 얼마나 더 기다려야 해? | 기다리다×1 | 내가·얼마나·해 무료 |
| 미안해 | 미안×1 | |
| 아직도 뭐가 미안한지 몰라? | 아직×1, 미안×1, 모르다×1 | 아직은 이동어, 뭐 무료 |
| 다 알아. 이리 와 | 다×1, 알다×1, 오다×1 | 다(부사)는 이동어, 이리 무료 |
| 사랑해 | 사랑×1 | |
| 사랑해, 진짜 사랑해 | 사랑×2 | 진짜 무료 |
| 더 기다려 | 기다리다×1 | |
| 기다려 / 기다려야 / 기다렸어 | 기다리다×1 각각 | |
| 미안해 / 미안했어 / 미안해하지 마 / 미안한지 | 미안×1 각각 | |
| 사랑하지 마 / 사랑 안 해 / '사랑'이라고 했어 | 사랑×1 각각 | 부정·인용도 센다 |
| 사과 먹자 | 사과(뜻 선택 필요) + 먹다×1 | 과일/사과 행위 |
| 사과할게 | 사과하다×1 | 하다 결합은 사과 행위만 |
| 나가 | 나가다×1 | |
| 꺼져 | 꺼지다(뜻 선택: 사람에게/불·전등이) | |
| 불이 꺼졌어 | 불×1 + 꺼지다(뜻 선택) | |
| 고마워 / 싫어 | 고맙다×1 / 싫다×1 | |
| 기다려 줘 | 기다리다×1 | 줘는 보조용언(무료) |
| 그거 줘 | 주다×1 | 본동사 |
| 사\u200B랑해(제로폭 포함) | 사랑×1 | 제거 후 분석 |
| ㅅㄹㅎ | 오류 JAMO | 우회 불가 |
| saranghae / 사랑해♡ | 오류 FOREIGN / EMOJI | |
| 사랑햏 | 오류 UNREGISTERED | |

### 3.6 무료 범주(공개 표, 작게 유지)

조사·어미·보조용언 / 대명사·지시어·의문어 / 기능적 하다·되다·있다·없다 / 응·아니 등 응답 / 부정(안·못·않다·말다·아니다)·접속
(그리고·근데·그래서·그러니까·하지만·그래도·그럼·아니면·또) / 진행 표현 **오늘·지금·방금·더·정말·진짜**(이 여섯 개만) /
응답칩 ㅋㅋ·ㅎㅎ·ㅠㅠ / 숫자·시각·날짜(정해진 형식) / 배역명 / 문장부호.
이 밖의 낱말(예: 아직, 다, 내일, 빨리, 잠깐)은 등록된 이동어이거나 미등록이다.

### 3.7 숫자·시각·날짜 형식

- 정수 1~4자리 + 선택 단위(시, 분, 초, 시간, 일, 월, 년, 개, 번, 명, 살, 주, 층, 원, 정거장) + 선택 조사: `3`, `10시`, `5분만`, `2번이나`
- 시각 `H:MM`/`HH:MM`(0:00~23:59): `11:40`
- 날짜는 `12월 25일`처럼 단위로 쓴다. 5자리 이상, `3.14.15`처럼 이어 붙이기 등 형식 밖 → `NUMBER_FORMAT`

### 3.8 배역명

`DictDef.roleNames`(1단계: A=서진, B=하람). 이름 + 호격(서진아, 하람아) + 받침 뒤 접사 이(서진이, 서진이가, 서진이랑) + 조사.
그 밖의 이름은 미등록(`UNREGISTERED`, 안내 문구에 "이름은 배역명 서진·하람만 쓸 수 있어요").

### 3.9 오류 안내

모든 오류는 구간·한국어 안내·제안(최대 3개)을 준다. 미등록 한글은 자모 편집거리로 가까운 등록 표면형 제안.
초성 문자열은 초성이 같은 등록 표면형을 제안. 로마자·이모지는 "등록어 고르기"를 안내.

## 4. 방·원장 서버 명세 (방·원장 서버 담당)

### 4.1 room-core (`packages/room-core/src/roomCore.ts` 등)

`createRoomCore({ db: DatabaseSync, clock: Clock, codeAlphabet?, random? }) : RoomCoreApi`

- 테이블(접두사 `core_`): `core_rooms(room_id PK, game_id, code, version, created_at, UNIQUE(game_id, code))`,
  `core_seats(room_id, seat_id, key_hash, joined_at, PK(room_id, seat_id))`,
  `core_commands(room_id, seat_id, command_id, type, outcome_json, created_at, PK(room_id, seat_id, command_id))`
- 코드: 혼동 문자 없는 대문자·숫자 6자(예 `K7QX2M`), 게임별 네임스페이스에서 유일. roomId는 무작위 128비트 이상.
- reconnectKey: 무작위 256비트 base64url, 저장은 sha256 해시. 비교는 상수 시간.
- 명령 처리 순서는 계약 주석 그대로. 중복 → 저장된 outcome 반환(`duplicate: true`) + 최신 뷰.
  어댑터 예외 → 전체 롤백, 저장 안 함, `error`(INTERNAL) 응답.
- `node:sqlite`는 동기식이므로 단일 프로세스에서 트랜잭션이 자연히 직렬화된다. 이 순서가 "서버 커밋 순서"다.

### 4.2 word-mass 어댑터 (`packages/word-mass/src/adapter/`)

`createWordMassAdapter({ getDict(version): CompiledDict, analyze: (text, dict, opts) => Analysis, currentDictVersion: string,
allowDictOverride?: boolean, presence?: (roomId) => ReadonlySet<Seat> }) : GameAdapter<WMView, WMReceipt>`

- 분석기는 주입받는다(테스트에서 가짜 주입 가능). 실제 서버는 `analyzer/index.ts`의 `analyze`와 `dict/registry.ts`를 연결.
- 테이블(접두사 `wm_`, 모두 `STRICT`, 정의는 `adapter/schema.ts`):
  - `wm_rooms(room_id PK, dict_version, rules_version, card_id, phase, ready_a, ready_b, joined_a, joined_b, created_at, started_at, ends_at, ended_at, end_reason, ended_by, purge_at, next_seq, aggregate_json, rematch_code, rematch_room_id)`
    — `joined_a/b`는 어댑터가 입장 상태를 직접 알기 위한 열(7장), `rematch_room_id`는 새 판 방 id(9.1 S8, 옛 개발 DB에는 migrate가 멱등으로 열을 더함).
    색인: `(phase, ends_at)`, `(phase, purge_at)`, `(phase, created_at)`, `(rematch_room_id)`.
  - `wm_balances(room_id, lexeme_id, a, b, PK(room_id, lexeme_id), CHECK(a>=0 AND b>=0 AND a+b=2))` — DB 수준 불변식
  - `wm_messages(room_id, seq, sender, text, moves_json, at, command_id, acked, PK(room_id, seq))`
  - `wm_ledger(room_id, seq, command_id, dict_version, lexeme_id, count, from_seat, to_seat, PK(room_id, seq, lexeme_id))`
    (채팅 ID·명령 ID·사전 버전·표제어/뜻 ID·개수·송수신자·순번)
  - `wm_signals(room_id, seat, lexeme_id, at, hidden, PK(room_id, seat))`
  - `wm_signal_hides(room_id, seat, lexeme_id, PK(room_id, seat, lexeme_id))` — 받은 사람이 숨긴 (요청자 좌석, 낱말). 그 판 동안 같은 낱말 손 내밀기는 숨긴 채로 둔다(9.1 S9)
- `send` 처리(room-core가 중복 확인 → 방 존재 → 좌석당 명령 상한 → `isClosed` → 버전 검사를 마친 뒤, 어댑터에서 이 순서로):
  phase(종료·서버 시각 만료 → `ROOM_CLOSED`, 로비 → `NOT_ACTIVE`) → 방당 메시지 상한(`MAX_MESSAGES_PER_ROOM` 300 → `MESSAGE_LIMIT`)
  → 정규화 전 원문 길이(`MAX_RAW_TEXT_LEN` 2000 초과 → `ANALYSIS_ERROR` `TOO_LONG`) → 페이로드 형식(`INVALID_PAYLOAD`) → 빈 문장(`EMPTY_MESSAGE`)
  → **서버가 원문을 다시 분석**(방의 사전 버전) → 분석 오류(`ANALYSIS_ERROR`) → 잘못된 뜻 선택(`SENSE_INVALID`) → 뜻 미선택(`SENSE_REQUIRED`)
  → 사전에 없는 이동 id(`UNKNOWN_LEXEME`, detail 없음) → `preview.moves`와 서버 moves 비교(다르면 `PREVIEW_MISMATCH`, detail에 서버 moves)
  → `checkMoves`(부족하면 `INSUFFICIENT`) → 전부 충분할 때만 잔액 갱신·원장 행·메시지·영수증을 한 트랜잭션에서 기록. 메시지 본문은 canonical.
  거절 detail에는 코드·구간·사전에 있는 표제어 id만 담는다(7장, 9.1 S12).
- `end`(누구나, 로비 포함, 버전 검사 없음)와 만료(tick): 집계 영수증 계산·저장 → 같은 트랜잭션에서 `wm_messages`, `wm_ledger`,
  `wm_signals`, `wm_signal_hides`, `wm_balances` 행 삭제 → phase ended, purge_at = ended_at + 24h. 이미 ended면 `ROOM_CLOSED`.
  `end`는 `closesRoom: true`로 커밋하고, tick은 만료로 닫은 방을 `closed`로 돌려준다(room-core가 결과 축소·체크포인트, 9.1 S1·S2).
  사전을 불러오지 못해도 집계(표제어 이름 = id)와 삭제는 한다(9.1 S7).
- `isClosed`: 종료됐거나 서버 시각으로 만료됐으면 true(room-core가 새 버전이 필요한 명령을 버전 검사 전에 `ROOM_CLOSED`로 거절, 9.1 S10).
- tick: active & ends_at ≤ now → expired 종료. ended & purge_at ≤ now → purge. 시작하지 않은 로비는 생성 6시간 뒤 purge.
  지우는 방을 새 판으로 가리키던 옛 방은 새 판 정보(`rematch_code`·`rematch_room_id`)를 비우고 changed로 돌려준다(9.1 S8).
- `bumpVersion:false`: ack, signal, withdrawSignal, hideSignal.
- 뷰: 상대 주머니는 수량만. 상대가 숨긴 정보(상대의 숨김 여부 등)는 내 뷰에 없다. 종료 뒤 messages는 항상 빈 배열. 사전 내용 지문 `dictHash`(8장).
- 새 판: `create` 옵션 `rematchOf`(요청 연결이 그 방 좌석이고 방이 ended일 때) → 새 방 생성 + 옛 방 `rematch_code`·`rematch_room_id` 기록(뷰 재발행).
  새 판 방이 아직 있으면 `REMATCH_EXISTS`. 새 방은 빈 이력·새 지급(1:1).

### 4.3 서버 (`apps/server/src/main.ts`, `app.ts`, `ws.ts`, `http.ts`)

- 환경변수: `PORT`(기본 8787), `HOST`(기본 0.0.0.0), `WM_DB`(기본 `data/word-mass.sqlite`, `:memory:` 허용),
  `WM_ALLOW_DICT_OVERRIDE`(테스트용, `1`·`true`·`yes`, 대소문자 무시). 전송 계층 제한값·HTTP 시간 제한을 바꾸는 환경 변수는 없다(9.3, 9.4 결정 8).
- HTTP(`http.ts`, `app.ts`): `apps/client/dist` 정적 제공(SPA 폴백), `GET /healthz`. 앱은 GET·HEAD만 받는다(본문 없는 그 밖의 메서드는 405).
  WebSocket 경로 `/ws`(프로토콜은 room-core 계약, 다른 경로의 업그레이드는 404).
  앱이 만드는 응답(정적 파일·SPA 폴백·`/healthz`·404·405·413·429)에 보안 헤더(9.1 C18, CSP `connect-src`는 요청 Host로 만듦 9.3 N5).
  Node가 직접 쓰는 408·400·431과 업그레이드 거절 응답(404·429)에는 보안 헤더가 없다(본문 없음).
  처리 순서(9.4): TCP 연결을 받을 때 그 IP가 벌점 중이거나 IP당 업그레이드 전 HTTP 연결 수가 상한이면 요청을 읽기 전에 끊는다
  → 요청마다 IP당 1초 요청 창에 센다(업그레이드 제외) → 본문 있는 요청(`Transfer-Encoding` 헤더가 있거나 `Content-Length` ≠ 0)은
  그 IP에 벌점을 주고 413 + `Connection: close`를 쓴 뒤 본문을 읽지 않고 바로 끊는다(`Expect: 100-continue`도 100 없이 413)
  → 창을 넘었으면 429(`Connection: close`, `Retry-After`) + 벌점 → 정적 처리기.
  HTTP 시간 제한(`app.ts` `DEFAULT_HTTP_TIMEOUTS`): 머리 10초·요청 15초(넘으면 Node가 408로 닫음)·keep-alive 5초·검사 주기 1초.
  keep-alive로 쉬는 시간은 머리·요청 시간에 세지 않고, WebSocket이 된 연결은 영향이 없다.
- WebSocket(`ws.ts`, `app.ts`): `WebSocketServer({ noServer: true, maxPayload: limits.maxPayloadBytes, autoPong: false })`.
  전송 계층 제한은 `TransportLimits`(운영 기본값 `DEFAULT_LIMITS`, 테스트·E2E용 `RELAXED_LIMITS`). 값과 뜻은 README '배치 전제와 제한', 현행 동작 요약은 9.4.
  IP 상태(1초 창·벌점·버킷 잔량·방 생성·join 실패 기록·업그레이드 전 HTTP 연결 수)는 같은 IP의 연결이 모두 닫혀도 다 지난 뒤에만 지운다
  (마지막 연결이 닫힐 때나 30초 생존 확인 때, 9.4 결정 1).
- DB(`app.ts`): `openServerDb(dbPath) => { db, checkpointPending, scrubPending }`, `openDb(dbPath) => DatabaseSync`(DB만 돌려주는 얇은 포장, 테스트·파일 잔존 검사용으로 export).
  `busy_timeout 5000`, `secure_delete = ON`, 파일 DB면 `journal_mode = WAL`·`synchronous = NORMAL`.
  서버 수준 표시 테이블 `srv_meta(key TEXT PRIMARY KEY, value TEXT NOT NULL)`(접두사 `srv_`): `secure_delete_scrubbed = '1'`이 없으면 `VACUUM` → 체크포인트(기다리지 않음)
  → 둘 다 끝났을 때만 표시. 체크포인트가 끝나지 못하면 `checkpointPending`을 `createRoomCore` 옵션으로 넘겨 첫 tick부터 다시 시도하고,
  `onCheckpointed`가 올 때 표시를 남긴다(9.3 N3·V2).
- tick 1초 간격(`tickMs`, 0이면 자동 tick 없음). 접속 상태 변화 시 같은 버전으로 뷰 재발행(연결마다 직전 발행과 serverNow만 다르면 보내지 않음, 9.1 S3). 로그에 메시지 본문을 남기지 않는다.
- `startServer({ port, host?, dbPath, clock?, tickMs?, allowDictOverride?, staticDir?, log?, limits?, httpTimeouts?, deps? }) => Promise<{ port, close(), tickNow(), core, transport, db }>`(`main.ts`).
  `limits`는 `Partial<TransportLimits>`이고 빠진 항목은 운영 기본값이다. `httpTimeouts`는 `Partial<HttpTimeouts>`(시험에서 짧게 줄일 때만). `deps`를 넘기면 그 분석기·사전을 쓴다.
  `app.ts`의 `startAppServer({ ...같은 옵션, deps })`는 엔진 주입을 필수로 받는 조립 함수다(가짜 엔진으로 서버 전체를 띄울 때).

## 5. 클라이언트 명세 (클라이언트 UI 담당)

- 화면: 홈(방 만들기·코드 입장·60초 연습·무료/이동 예시·종료/삭제 시점) → 로비(초대 코드, 좌석, 시작 카드 3종, 무료 정책 표,
  이동어 예시, 세션 종료·삭제 시점, 둘 다 "시작" 누르면 서버 기준 20분) → 대화 → 종료 영수증.
- 작성기: 원문 밑에 형태별 칩 `○ 무료` `● 1개 사용` `✕ 부족` `? 뜻 선택` `! 수정 필요`(색 + 글자 + 기호). `ledger/pure.ts`의 `annotate` 사용.
  IME 조합 중(`compositionstart`~`compositionend`, `isComposing`, keyCode 229) 분석은 "입력 중·참고용"으로 표시하고 Enter로 발송하지 않는다.
- 발송 버튼 앞에 정확한 이동 내역("저녁 1개 · 먹다 1개 → 하람")을 보인다. 서버 수락 뒤에만 칩이 내 주머니→상대 주머니로 날아간다.
  움직임 줄이기(`prefers-reduced-motion` 또는 설정 토글)에서는 잔량 변동 숫자("저녁 1→0")로 대체.
- 받은 낱말 칩: 한 번 누르면 그 낱말의 기본형을 답장 초안에 넣는다(잔액 불변).
- 빌더: 등록어 + 활용·조사 선택(`formOptions`), 무료 팔레트(`freePalette`)로 타이핑 없이 문장 완성.
- 손 내밀기: 낱말 하나 요청(무음), 내가 거두기, 상대 것은 숨기기.
- 남은 1분 안내(강제 없음), 즉시 종료 버튼(확인 한 번), 종료 영수증(표제어별 송신·반대 방향 반환·한 방향만 이동), 원문 없는 낱말/숫자 카드 로컬 저장,
  "새 판". 평가 문구(화해·용서·승패) 금지.
- 60초 1인 연습: `DictDef.practice`의 미리 쓴 답장. 상대는 "연습용 미리 쓴 답장(사람 아님)"으로 표시. 본편에서는 봇을 쓰지 않는다.
- 재접속: reconnectKey를 localStorage에 방별 저장, 끊기면 지수 백오프로 resume, 보내던 명령은 **같은 commandId**로 재전송.
  중복 탭은 대기 중 버튼 비활성 + 같은 commandId. commandId는 `crypto.getRandomValues` 기반(비보안 컨텍스트 대비).
- 터치·키보드 모두 조작 가능, 터치 대상 44px 이상, 세로/가로 레이아웃(태블릿 가로는 대화 | 주머니 2열).

## 6. 인수 테스트(M1~M6) 요약 — `tests/`

| ID | 실행 | 합격 기준 |
|---|---|---|
| M1 | 3.5표 여섯 단계와 대안 문장을 독립 초기 상태에서 재생 | 표 잔액과 표제어별 합계 2 일치. `미안해하지 마`도 [미안] 1개 반환 |
| M2 | [사랑] 하나로 두 번 / 두 개 수령 후 두 번 / 일부 단어만 부족 | 거절 시 전체 무변경, 성공 시 정확히 2개, 음수 없음 |
| M3 | IME, 동음이의어, 하다 결합, 초성, 분해형 정상 한글, 제로폭 | 표시한 분석 = 실제, 조합 중 오발송 없음, 미등록 우회 불가 |
| M4 | 동시 송신, 두 탭, 응답 유실 후 같은 명령 재전송, 종료 직전 재접속 | 단일 영수증, 고정 시드 1만 건 원자성·합계 |
| M5 | 반환 요청 무시·거부, 몰아서 반환, 한쪽 즉시 종료 | 강제 양도 없음, 종료 뒤 전송 거절, 영수증=기록, 테스트 시계로 보관 만료·삭제 |
| M6 | 카드별 8왕복 골든 대화, 처음 온 두 사람의 2회차 | 예문이 입력부터 전송까지 끝까지 감. 의미를 바꿔 쓴 순간·부족해서 포기한 순간을 따로 기록 |

기준 대화 잔액(초기 1:1, "거래 뒤 A:B"):

1. A "저녁 먹었어?" → 저녁 0:2, 먹다 0:2
2. B "응, 방금 먹었어" → 저녁 0:2, 먹다 1:1
3. A "조금만 더 기다려" → 조금 0:2, 기다리다 0:2
4. B "내가 얼마나 더 기다려야 해?" → 기다리다 1:1, 조금 0:2 (이제 A는 "더 기다려" 가능)
5. A "미안해" → 미안 0:2, 이어 B "아직도 뭐가 미안한지 몰라?" → 미안 1:1 (대안: B "다 알아. 이리 와" → 미안 0:2 유지)
6. B "사랑해" → 사랑 2:0, 이어 A "사랑해, 진짜 사랑해" → 사랑 0:2. (A가 1개일 때 두 번 쓰면 문장 전체 거절)

## 7. 1단계 통합 결정 (팀장)

1단계 보고서의 계약 변경 요청을 다음과 같이 확정한다.

- **R2 보강**: 단어 수 최소 → 동률이면 **이동어 단어가 더 많은 분해** → 그다음 앞 단어가 긴 분해. (`나만나`가 나만+나로 읽혀 [만나다]가 무료로 빠지는 우회를 막음)
- **R4 구조 우선순위**: 용언·하다 활용 > 기본형 > 계사 결합 > 조사 결합 > 등록 표면형. 같은 우선순위 안에서 이동 표제어가 둘 이상일 때만 뜻 선택.
  (`사과하고 싶어` → [사과하다] 확정, `사과를`·`사과`·`꺼져` → 뜻 선택)
- **뜻 선택 구간**: 체언+조사는 체언 부분, 용언은 어절 전체. `choicesFor(analysis, lexemeId)`(analyzer/index.ts)가 표면형→구간 변환을 해 준다.
  빌더에서 동형어 선택지를 고르면 클라이언트가 choicesFor로 뜻을 자동으로 채운다.
- **wm_rooms**에 `joined_a`, `joined_b` 열 추가(어댑터가 입장 상태를 직접 안다).
- **RoomCore**는 계약 `RoomCoreApi`에 `snapshot(gameId, roomId, seatId): {version, view} | null`, `seatsOf()`를 더한 타입을 반환한다(전송 계층용).
- **rematchOf** = 끝난 옛 방의 roomId. 요청 연결이 지금 그 방 좌석에 묶여 있어야 한다. 새 판이 이미 있으면 `REMATCH_EXISTS`(메시지에 코드).
- **방 생성·전송 계층 오류 코드**: initRoom `INVALID_OPTIONS`, `UNKNOWN_DICT`, `REMATCH_FORBIDDEN`, `REMATCH_NOT_ENDED`, `REMATCH_EXISTS` /
  join `ROOM_NOT_FOUND`, `ROOM_FULL`, `ROOM_CLOSED` / resume `BAD_KEY` / 전송 `BAD_JSON`, `BAD_REQUEST`, `UNKNOWN_TYPE`, `NOT_BOUND`, `WRONG_ROOM`, `CLOSED`, `INTERNAL`.
- **거절 detail 형식**(원문·표면형 없음, 코드·구간·표제어 id만):
  `ANALYSIS_ERROR {errors:[{code,start,end}]}`, `SENSE_REQUIRED {pending:[{start,end,candidates}]}`, `SENSE_INVALID {invalid:[{start,end,lexemeId}]}`,
  `PREVIEW_MISMATCH {moves}`, `INSUFFICIENT {shortages}`, `UNKNOWN_LEXEME {lexemeId}`, `STALE_VERSION {expectedVersion,currentVersion}`.
- **버전**: 생성 1, 상대 입장 +1, 준비·준비 → active(보통 4). ack·signal·withdrawSignal·hideSignal·접속 변화는 같은 버전으로 뷰 재발행.
- **만료 직후 ≤1초**: tick 전이라도 send는 `ROOM_CLOSED`, 뷰의 messages는 이미 숨김.
- **서버 시작**: `startServer({port:0, host:'127.0.0.1', dbPath:':memory:', clock, tickMs})` → `{port, close(), tickNow(), core, transport, db}`.
  가짜 엔진으로 전체 서버: `apps/server/src/app.ts`의 `startAppServer({..., deps})`.
  테스트 도우미: `packages/word-mass/src/adapter/testHarness.testutil.ts`(FakeClock, makeHarness, activeRoom …).
- **소스의 보이지 않는 문자 금지**: 파일 쓰기 도구가 `\uXXXX` 이스케이프를 실제 문자로 바꿀 수 있다. 정규식·테스트의 제로폭 문자는 반드시 ASCII 이스케이프로 쓰고, 끝나면 점검한다.

## 8. 3단계 결정 (팀장)

3단계 앞부분(분석기 보강·E2E) 보고서의 계약 변경 요청을 다음과 같이 확정한다. 세부 근거는 `docs/EXCEPTIONS.md` 2절·6절.

- **분석 규칙 보강(3.4에 더함)**
  1. *조사 닫기*: 조사·서술격 조사로 끝난 낱말 뒤에는 같은 어절에서 다른 낱말이 오지 않는다(`너랑해`, `밥은먹었어` → `UNREGISTERED` + 띄어 쓴 제안).
  2. *용언 닫기*: 활용형 뒤(관형형·-기 명사형 제외)에는 같은 어절에서 용언만 온다(`사이`, `사일`, `가전`을 [사다]·[가다]+체언으로 세지 않음).
  3. *숫자 토큰*: 숫자는 단위·조사만 받는 한 낱말이다. 숫자로 시작한 어절 뒤에 다른 말이 붙거나(`4랑해`), 한글 바로 뒤에 숫자가 붙으면(`사1랑`) `NUMBER_FORMAT`.
  4. *문맥 규칙*: 맨형 `전`은 대명사(예외 표). -기형·시간 단위 숫자·`몇 분`·`조금/아까/하루/시간` 뒤에서는 [전]. `자기`+[전]은 [자다]+[전].
  5. *무료 관형어 뒤 의존 명사*: `그런 거`, `무슨 거야`, `내 거야` → 무료.
  6. 성능 상한: 편집거리 제안은 메시지당 앞 4개 오류 어절에만, 200자 초과 본문에는 계산하지 않는다.
- **3.5 기대값 추가**: `4랑해` → `NUMBER_FORMAT` / `자기 전에` → 자다×1·전×1 / `일요일에 보자` → `UNREGISTERED` + 보다×1 / `그런 거 아니야` → 이동 없음.
- **띄어쓰기 전용 오류 코드(`SPACING`)는 만들지 않는다.** 붙여 쓴 어절은 `UNREGISTERED`(숫자 뒤면 `NUMBER_FORMAT`)로 두고, 안내 문구와 띄어 쓴 제안으로 구분한다.
- **버전 이름**: 아직 공개 전이므로 규칙은 `wm-rules-1`, 사전은 `wm-dict-1`·`wm-dict-1.1`을 유지한다(이동 표제어 151·155개). **공개 시점부터 버전 내용은 불변**이고, 바꾸면 새 버전 이름을 쓴다.
  개발 중 사전을 바꾼 뒤에는 영속 개발 DB(`data/`)를 지운다(옛 방 잔액 행에 새 표제어가 없어 `UNKNOWN_LEXEME`).
- **사전 내용 지문**: `WMView.dictHash`(= `dict/fingerprint.ts`의 `dictFingerprint(def)`, 키 정렬 JSON의 FNV-1a 두 줄, 16자 16진수).
  클라이언트는 방 뷰의 `dictHash`가 자기 번들의 지문과 다르면 "화면의 사전이 서버와 달라요. 새로 고침해 주세요" 안내를 띄운다(서버가 최종 권한이므로 발송은 막지 않는다).
- **허용 정책(우회 아님)**: 한 글자 무료어를 띄어 늘어놓은 쪼개기(`마 음`, `어 제` …), 띄어 쓴 숫자 말장난(`4랑 해`, `1004`), 기능 용언 뒤 보조용언(`해 줘`). `tests/bypass.test.ts`가 정확히 이 목록만 허용함을 고정한다.

## 9. 4단계 결정: 독립 검토 반영 (팀장)

서버 독립 검토(S1~S14), 클라이언트 독립 검토(C1~C18), 인계 문서 담당 발견(H1~H11)을 받아들인다.
계약 변경은 `packages/room-core/src/contracts.ts` 핵심 규칙 2·7, `MAX_COMMANDS_PER_SEAT`, `AdapterResult.closesRoom`, `GameAdapter.isClosed`·`tick().closed`,
`packages/word-mass/src/contracts.ts`의 `MAX_MESSAGES_PER_ROOM`·`MESSAGE_LIMIT`에 반영했다.

### 9.1 서버

- **S1 파일 잔존 원문**: `openDb`에서 `PRAGMA secure_delete = ON`. room-core는 방을 닫거나(종료·만료) 지운(purge) 트랜잭션을 커밋한 뒤, 트랜잭션 밖에서 `PRAGMA wal_checkpoint(TRUNCATE)`를 실행한다(WAL일 때).
- **S2 종료 뒤 명령 기록 축소**: `AdapterResult` commit에 `closesRoom?: boolean`, 어댑터 `tick` 반환에 `closed?: string[]`를 더한다.
  room-core는 같은 트랜잭션에서 그 방의 `core_commands.outcome_json`을 `{commandId, type, status, code, versionAfter, at}`로 줄인다(receipt·detail·message 제거).
  닫는 명령 자신의 outcome은 그 뒤에 저장한다(영수증=집계, 24시간 뒤 삭제). 종료 뒤 같은 commandId 재전송은 축소된 outcome을 돌려준다(receipt 없음).
- **S3 숨김 부채널**: 전송 계층(ws.ts)은 연결마다 마지막으로 보낸 뷰의 지문(serverNow 제외)을 기억하고, 같으면 재발행하지 않는다. cmdResult의 뷰는 그대로 보낸다.
- **S4·S5 대입·자원 고갈**(전송 계층, `startServer` 옵션 `limits`로 조정 가능, 기본값):
  - IP당 동시 연결 50, 연결당 명령·요청 토큰 버킷(용량 20, 초당 5) → 넘으면 오류 `RATE_LIMITED`(저장 안 함, 클라이언트는 잠시 뒤 같은 commandId로 재시도).
  - IP당 방 생성 10분에 20개 → `RATE_LIMITED`.
  - join 실패(ROOM_NOT_FOUND·ROOM_FULL·ROOM_CLOSED)는 IP당 1분에 10회까지. 넘으면 그 IP의 join은 창이 지날 때까지 조회 없이 `RATE_LIMITED`, 연결당 실패 20회면 연결을 닫는다.
  - room-core: 좌석당 저장 명령 2000개 상한(`MAX_COMMANDS_PER_SEAT`) → 넘으면 오류 `TOO_MANY_COMMANDS`(저장 안 함).
  - 역방향 프록시 뒤에서는 IP가 하나로 보이므로 README에 한 호스트·LAN 배치 전제를 적는다.
- **S6 메시지 폭주**: 방당 메시지 300개 상한 → send 거절 `MESSAGE_LIMIT`(새 WMRejectCode). 위 토큰 버킷이 빈도를 막는다.
- **S7**: 종료 처리(finalize)는 사전을 불러오지 못해도 원문·원장·손 내밀기·잔액 행을 반드시 지운다(집계는 id 대체).
- **S8**: 옛 방에 새 판 방 id를 저장한다(`rematch_room_id`). 새 판 방이 지워지면 옛 방의 새 판 정보를 비우고 뷰를 다시 발행하며, `REMATCH_EXISTS`는 새 판 방이 아직 있을 때만 낸다.
- **S9 숨김 정책**: 받은 사람이 숨긴 (요청자, 낱말)은 그 판 동안 숨김이 유지된다(거두고 같은 낱말로 다시 내밀어도 숨김). 다른 낱말로 내밀면 보인다. 숨김 기록도 종료 때 지운다.
- **S10**: `GameAdapter.isClosed?(tx, meta, now): boolean`. room-core는 중복 확인 뒤·버전 검사 전에 이것이 true이고 새 버전이 필요한 명령이면 `ROOM_CLOSED`로 거절한다.
- **S11**: 같은 좌석의 같은 commandId인데 저장된 type과 다르면 오류 `COMMAND_ID_REUSED`(저장 안 함).
- **S12**: 거절 detail에는 사전에 있는 표제어 id만 담는다(없으면 생략).
- **S13**: `ledger/pure.ts`는 자기 속성으로만 잔액을 읽고(`Object.hasOwn`, 없으면 같은 뜻의 `Object.prototype.hasOwnProperty.call` — 클라이언트 빌드 대상 es2020·Safari 15.4 미만 대비), 잔액 객체는 null-prototype이다.
- **S14**: create·join·resume의 gameId·code·roomId·reconnectKey가 문자열이 아니면 `BAD_REQUEST`.
- 전송 계층 오류 코드 목록에 `RATE_LIMITED`, `TOO_MANY_COMMANDS`, `COMMAND_ID_REUSED`를 더한다. 클라이언트는 각각 한국어 안내를 보이고 초안을 유지한다.
- **보안 헤더(C18)**: 서버 정적 응답에 `Content-Security-Policy: default-src 'self'; connect-src 'self'; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`,
  `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`. Vite 개발 서버에는 걸지 않는다(개발 중 인라인 스타일 주입).

### 9.2 클라이언트

- **C1** 보내지 못한 create·join은 화면을 떠나면 취소하고(`Connection.cancel`), 15초 안에 연결되지 않으면 실패로 알려 다시 누르게 한다. 홈·입장 화면에도 연결 상태를 보인다. 입장은 화면이 살아 있을 때만 좌석을 저장한다.
- **C2** 새 메시지를 넣기 전에 '맨 아래 근처였는가'를 잰다. **C3** 열린 대화상자는 화면 해제·라우팅 때 모두 닫는다. **C4·C11** 서버 시각으로 시간이 끝나면 연결이 끊겨 있어도 원문 목록과 손 내밀기를 화면에서 지우고 "연결되면 집계 영수증을 보여 드려요"로 바꾼다.
- **C5** 화면 해제 때 리스너를 모두 떼고, 원문을 키로 쓰는 캐시는 방 화면이 끝나거나 종료되면 비운다. **C6** 키보드 조작 뒤 포커스를 잃지 않는다(전송 중에는 `aria-disabled`, 보낸 뒤 입력칸).
- **C7** 고칠 수 있는 칩은 버튼으로 노출하고 상태 글자가 접근 가능한 이름이 된다. **C8** 연결 배너는 상태가 바뀔 때만 읽히고, 다시 연결 버튼은 재사용한다. `announce`는 앞선 알림을 버리지 않고 잇는다.
- **C9** 백오프 횟수는 resume이 성공(joined)하거나 몇 초 안정적으로 열려 있을 때만 초기화한다. **C10** 자동 확인은 메시지가 길어도 화면의 충분한 부분을 차지하면 본 것으로 친다.
- **C12** 저장된 낱말 카드는 줄 단위로 검증하고 틀린 카드는 버린다. **C13** 시작 전에 지워진 방은 그에 맞는 문구. **C14** IME 조합 중에 보내기 버튼을 누르면 먼저 조합을 확정한다.
- **C15** 새 판 요청 중 연결이 끊기면 "새 판이 열렸는지 확인 중"으로 두고, 다시 연결된 뒤 내 좌석 키가 없는 새 판을 '상대가 연 것'으로 단정하지 않는다. **C16** 좌석이 없는 방 화면에서는 연결을 놓는다. **C17** 비대화형 요소의 aria-label 대신 보이는 글자·sr-only.
- **H1** `<dialog>` 대체 경로에서도 닫기·close 이벤트가 동작한다. **H8** 종료 화면에 대화 시작 시각과 대화 시간을 보인다. **H9** 홈 문구는 실제 버튼 위치와 맞춘다.
- **새 오류 코드**: `RATE_LIMITED`(잠시 뒤 같은 commandId로 자동 재시도), `TOO_MANY_COMMANDS`, `COMMAND_ID_REUSED`, `MESSAGE_LIMIT`에 한국어 안내, 초안 유지. STALE_VERSION 안내에는 서버 문구를 덧붙이지 않는다.
- **받은 낱말 칩**은 `formOptions[0]`(대화용 기본 선택지, 예: 먹어)을 넣는다. 5장의 '기본형'은 이 뜻으로 읽는다.
- **H5** 비보안 컨텍스트(LAN IP 접속과 같은 조건)에서 E2E 한 판(만들기·입장·보내기·링크 복사 대체 경로)을 돌린다.

### 9.3 4단계 재검증 뒤 결정 (팀장)

1차 수정 → 독립 검증 → 재수정 → 재검증에서 나온 계약 변경 요청과 새 결함을 다음과 같이 확정한다.

- **N4 상한 예외**: 좌석당 명령 상한에 닿아도 방을 닫는 명령(closesRoom 커밋)은 처리·저장한다. 나머지는 전체 롤백 뒤 `TOO_MANY_COMMANDS`(room-core 계약 핵심 규칙 2). 좌석당 저장 수는 최대 상한+1.
- **N1 IP 공용 토큰 버킷**: 같은 IP의 모든 연결이 버킷 하나(용량 60, 초당 20, ping 제외)를 나눠 쓰고, 끊긴 연결의 잔량은 같은 IP의 새 연결이 이어받는다(다시 붙기 우회 차단).
  limits 필드 이름은 `ipBucketCapacity`, `ipRefillPerSecond`. 제한값을 바꾸는 환경 변수는 두지 않는다. 한 NAT IP나 역방향 프록시 뒤의 여러 사용자는 이 버킷을 함께 쓴다(한 호스트·LAN 배치 전제).
- **N2·N3 체크포인트**: 체크포인트는 기다리지 않는다(그동안 busy_timeout 0). 끝나지 못하면 tick마다 다시 시도한다.
  `openDb`는 파일 DB를 처음 열 때 한 번 `VACUUM` 하고 서버 수준 표시 테이블 `srv_meta(key, value)`에 `secure_delete_scrubbed='1'`을 남기며, 기동 때마다 `wal_checkpoint(TRUNCATE)`를 한다.
  테이블 접두사는 `core_`·`wm_`에 서버 수준 `srv_`를 더한다. 이전 버전으로 쓰던 `data/` DB는 지우지 않아도 된다(사전을 바꿨을 때 지우라는 8장 지침은 그대로).
- **V2(N3의 남은 틈)**: 표시(`srv_meta`)는 정리가 실제로 끝났을 때만 남긴다. `VACUUM`을 표시 테이블 생성보다 먼저 하고, 기동 체크포인트가 끝나지 못하면 room-core가 첫 tick부터 다시 시도한다.
- **V1 처리 비용 폭주**: 빈도 제한이 메시지 처리 비용까지 막아야 한다. 전송 계층은 (1) ping도 별도의 작은 버킷으로 센다(정상 클라이언트의 ping 주기는 절대 막지 않음),
  (2) `JSON.parse` 전에 연결당 프레임 수를 세어 정상 클라이언트가 결코 닿지 않는 수준의 홍수가 이어지면 close 1008로 끊는다,
  (3) WebSocket `maxPayload`를 정상 최대 메시지의 몇 배 수준으로 낮춘다. 정상 놀이(같은 IP 두 사람, 다시 붙기 반복, 재연결 직후 확인 몰림)는 영향받지 않아야 한다.
- **N5 CSP connect-src**: 옛 Safari(15.4 미만)가 같은 호스트 `ws:`를 `'self'`로 막는 문제에 대비해 요청 Host로 만든 `connect-src 'self' ws://<Host> wss://<Host>`를 쓴다.
  Host는 `^[A-Za-z0-9.-]+(:\d{1,5})?$` 또는 대괄호 IPv6로 검증하고, 맞지 않으면 `'self'`만 쓴다. 나머지 지시어는 9.1 그대로다. 실기기 확인 항목은 `docs/acceptance/devices.md`에 둔다.
- **클라이언트 N5**: 새 판 결과를 '열리지 않음'으로 판정한 뒤 코드가 생기면 상태 줄을 상자 내용과 맞춘다. 결과를 잃은 create가 있었던 화면에서는 이 기기에 좌석이 없는 새 판을 '상대가 열었다'고 단정하지 않는다.
- **미루는 항목(알려진 틈)**: create 멱등 키(새 판 응답을 잃었을 때 그 좌석으로 돌아오기), 시작 전 좌석 반납(leave), `X-Forwarded-For` 처리, 제한값 환경 변수. 지금 범위에서는 안내 문구와 문서로 다룬다.

### 9.4 6단계 마무리 결정 (팀장)

6단계(서버·클라이언트 마무리, 의존성 갱신)의 결정을 다음과 같이 확정한다. 9.3 본문은 그때의 결정 기록으로 그대로 두고,
구현과 달라진 곳은 이 절 끝의 '현행: 9.3 V1을 대신하는 요약'이 대신한다. 측정과 회귀 테스트는 `docs/acceptance/automated.md` 6.8·6.9절,
클라이언트 쪽은 `docs/acceptance/e2e.md` 5.8절, 판정과 알려진 틈은 `docs/ACCEPTANCE.md`에 있다.

1. **V1-R1 IP 1초 창 유지**: IP 1초 창(프레임·바이트·HTTP 요청)은 같은 IP의 연결이 모두 닫혀도 그 창이 끝날 때까지 유지한다.
   직렬 다시 붙기(연결을 하나씩 열고 닫기)로 IP 상한을 새로 시작할 수 없다.
   구현: 진행 중인 창이 있는 IP 상태는 마지막 연결이 닫혀도 지우지 않고, 30초 생존 확인이 창이 끝난 뒤 정리한다(4.3).
2. **V1-R2 요청 본문**: 앱은 GET·HEAD만 쓰므로 본문이 있는 HTTP 요청(`Transfer-Encoding` 헤더가 있거나 `Content-Length` > 0)은
   본문을 읽지 않고 413 + `Connection: close`로 끊는다.
   구현: 응답이 다 나가길 기다리지 않고 바로 소켓을 끊고, 그 IP에 홍수 벌점(`floodPenaltyMs` 5초)을 주며, IP 요청 창에도 센다.
   끊기 직전 그 연결 파서의 본문 콜백을 비워 이미 받은 읽기(최대 64KiB)의 남은 청크를 JS로 넘기지 않는다(Node 내부 모양이 다르면 건너뜀).
   `Expect: 100-continue` 요청에도 `100 Continue` 없이 413이다.
   HTTP 시간 제한(서버 담당 보고값, `app.ts` `DEFAULT_HTTP_TIMEOUTS`): 머리 10초(`headersTimeout`, 요청의 첫 바이트부터),
   요청 15초(`requestTimeout`), keep-alive 대기 5초(`keepAliveTimeout`, Node 기본값 그대로), 검사 주기 1초(`connectionsCheckingInterval`, Node 기본 30초에서 줄임).
   넘으면 Node가 408로 답하고 닫는다. keep-alive로 쉬는 시간은 세지 않고, WebSocket이 된 연결은 영향이 없다.
3. **의존성**: `ws` 8.18.3 → 8.23.1(운영 의존성, 보안 권고 GHSA-58qx-3vcg-4xpx·GHSA-96hv-2xvq-fx4p 해소), `concurrently` 9.2.5, `vitest` 5.1.2(개발 의존성).
   `npm audit` 0건(전체). ws를 올린 뒤에도 `autoPong: false`, 소켓 `'data'` 단계 계량, `maxPayload`가 그대로 동작함을 `security.test.ts`로 확인했다.
4. **CN5-R2 새 판 요청 표시**: 새 판 요청 표시는 요청마다 nonce를 담고, 각 탭은 자기 nonce만 정리한다.
   결과를 모르는 다른 요청이 남아 있으면 '누가 열었는지 확인하지 못했어요'로 둔다. 근본 해결(서버 멱등 create)은 계속 미룬다(결정 8).
   구현: 요청 하나마다 키 하나 `wm:rematchAsk:<방 ID>:<요청 토큰>` = `{s: 'pending' | 'lost', at}`(토큰은 무작위 base64url 12자).
   한 값에 토큰 목록을 담으면 같은 기기 두 탭이 동시에 읽고-고쳐-쓸 때 한쪽 쓰기를 잃으므로 키를 나눴다.
   토큰 없는 옛 키 `wm:rematchAsk:<방 ID>`도 같은 뜻으로 읽되, 어느 요청의 것인지 모르므로 결과를 알아도 지우지 않는다(48시간 만료·좌석 잊기로만 지움).
   `REMATCH_EXISTS` 거절을 받았는데 상자가 '모름'이면 상태 줄도 상자와 같은 문장을 쓴다.
5. **처리 비용 방어의 범위**: 한 호스트·LAN 전제에서 '한 IP의 실수·장난이 다른 IP 사용자의 대화를 수십 ms 넘게 멈추지 않게' 하는 데까지다.
   분산(다수 IP) 공격, 커널 단계 TCP 연결 홍수, IP 수 × 쓰기 버퍼 상한 합 같은 것은 범위 밖이며, 공개 인터넷에 둘 때는 역방향 프록시·방화벽이 맡는다(README '배치 전제와 제한').
6. **지원 브라우저 목표**: 최근 Chrome·Edge·Firefox와 Safari 15 이상(빌드 대상 es2020, `Object.hasOwn` 대체 포함 9.1 S13).
   실제 자동 확인은 Chromium 에뮬레이션뿐이며, 나머지는 `docs/acceptance/devices.md` 실기기 항목으로 남긴다.
7. **e2e/out**: `e2e/out/`은 커밋하지 않는 산출물이다(실행할 때마다, `--only`로 일부만 돌려도 통째로 지우고 새로 쓴다).
   검수 문서는 명령과 수치를 적고, 근거 실행 시각은 '마지막 확인'으로만 적는다.
8. **계속 미루는 항목**: create 멱등 키, 시작 전 좌석 반납(leave), `X-Forwarded-For`, 제한값 환경 변수, iOS 실기기 IME 확인(C14). 9.3의 '미루는 항목'을 이 목록으로 바꾼다.

**6단계 2차(서버 트랙, V1-R2-잔여)**: 결정 2를 넣은 뒤 재검증에서, 한 IP가 요청 없이 TCP 연결을 많이(1,000~5,000개) 미리 열어 둔 뒤 한꺼번에 본문을 쓰면
연결마다 이미 받은 읽기 한 번씩을 파싱하느라 합이 수백 ms~1초가 된다는 것이 드러났다(결정 5의 범위를 넘음).
서버 트랙은 IP당 업그레이드 전 HTTP 연결의 동시 수 상한 `maxHttpConnectionsPerIp`(운영 32, `TransportLimits`)를 더했다.
TCP 연결을 받을 때부터 닫히거나 업그레이드 요청을 받을 때까지 세고, 상한이면 새 연결을 요청을 읽기 전에 끊는다(벌점 없음, 로그는 IP당 1초에 한 줄, IP 없음).
WebSocket이 된 연결은 `maxConnectionsPerIp`(50)로 센다.

9. **6단계 2차 확정(팀장)**: `maxHttpConnectionsPerIp` 32를 운영 기본값으로 확정한다. 독립 재검증에서 V1-R2와 V1-R2-잔여 모두 고침으로 판정됐다
   (`pre_body_1000`·`pre_body_5000` 다른 IP 피해자 최대 지연 수백 ms~1초 → 수 ms~20ms, 회귀 0). 대가로 같은 IP(NAT) 뒤에서 동시에 페이지를 여는 브라우저는
   약 16대까지다(20대가 한꺼번에 열면 일부 CSS·WebSocket 연결이 끊김, WebSocket은 다시 붙음). LAN에서는 기기마다 IP가 달라 영향이 없으므로 이 값을 유지하고,
   README '배치 전제와 제한'과 알려진 틈에 적는다. `HOST`를 IPv6로 열면 /64 안의 여러 주소로 IP 단위 제한이 약해지므로 기본값 `0.0.0.0`(IPv4)을 권한다.

**현행: 9.3 V1을 대신하는 요약**(5단계 V1 재수정 V1-B1~B3, 6단계 V1-R1·V1-R2·2차까지). 9.3 V1의 (1)~(3)과 다르면 이 목록을 따른다.

- **ping**: 연결당 ping 버킷(10개, 초당 1개). 앱 `{t:'ping'}`이 넘으면 error `RATE_LIMITED`(연결 유지).
  WebSocket 제어 ping(opcode 9)도 같은 버킷을 쓴다. `autoPong: false`로 두고 버킷 안에서만 pong 하며, 넘치면 답하지 않는다(9.3에는 제어 프레임이 없었다).
- **계량 위치**: 9.3의 '`JSON.parse` 전에 연결당 프레임 수'는 ws가 메시지를 조립해 넘긴 뒤(`'message'` 사건)가 아니라 **소켓 `'data'` 단계**에서 센다
  (`socket.prependListener('data')`, ws 수신기보다 먼저). 프레임 머리를 따라가며 앱 메시지뿐 아니라 제어 ping·pong·close,
  FIN 없는 프레임 뒤의 이어짐 프레임(길이 0 포함), 업그레이드 요청과 함께 온 바이트까지 모든 프레임과 바이트를 센다.
  창은 1초 고정 창이고 연결(2000프레임·1MiB)과 IP 전체(4000프레임·2MiB) 두 겹이다. 넘으면 오류 응답 없이 close 1008(`flood`), 읽기를 멈추고 250ms 뒤 끊으며,
  그 IP에 벌점 5초를 준다. IP 창은 결정 1대로 연결이 모두 닫혀도 이어진다.
- **벌점**: 원인은 프레임 홍수, HTTP 요청 창 초과, 본문 있는 HTTP 요청이다. 벌점 중인 IP의 새 TCP 연결은 요청을 읽기 전에 끊고(브라우저에는 close 1006으로 보임),
  이미 열린 HTTP 연결의 업그레이드 요청은 429로 거절한다. 이미 열린 WebSocket은 그대로 둔다.
- **`maxPayload` 32KiB**(정상 최대 send 프레임 약 11KB): 넘으면 ws가 1009로 닫고 전송 계층이 곧 끊는다.
- **쓰기 버퍼 상한**(9.3에 없음, V1-B2): 상대가 읽지 않아 서버에 쌓인 보낼 데이터가 연결당 8MiB, 또는 자기 버퍼가 쌓인 연결에서 그 IP 연결들의 합이 16MiB를 넘으면
  그 연결을 바로 끊는다(close 프레임 없음). 보낼 때와 생존 확인 때 검사한다.
- **생존 확인**(9.3에 없음, V1-B2): 30초마다 연결마다 무작위 8바이트(nonce)를 실은 제어 ping을 보내고, 같은 값의 pong이 다음 확인 전에 오지 않은 연결은 끊는다
  (읽지 않으면서 요청 없는 pong만 보내 연결을 붙잡아 두지 못하게).
- **HTTP 요청 창**(9.3에 없음, V1-B3): IP당 1초 창 요청 200개(WebSocket 업그레이드 제외, 본문 있는 요청 포함). 넘으면 429(`Connection: close`, `Retry-After` 5) + 벌점.
- **HTTP 본문·시간 제한·업그레이드 전 연결 수**: 결정 2와 위 '6단계 2차'.
- 정상 놀이(같은 IP 두 사람, 다시 붙기 반복, 재연결 직후 확인 몰림, 느린 회선, 같은 IP의 브라우저 프로필 6개 × 탭 2개)는 운영 기본값에서 영향받지 않았다(automated.md 6.6~6.9).

## 10. 7단계 결정: 생성·입장 응답 유실과 좌석 복구 (팀장)

7단계의 목표는 통신 실패에도 자기 좌석으로 돌아오는 것과 실제 두 사람이 시험할 빌드를 확정하는 것이다.
계약 원문은 `packages/room-core/src/contracts.ts` 머리의 **좌석 복구 계약 v2(R1~R9)** 이고, 이 절은 그 요약과 이유다.
계약 소유자는 팀장 한 명이다. 구현 담당은 계약을 바꾸지 않고, 바꿔야 하면 '계약 변경 요청'으로 보고한다.

유지하는 계약: 단어별 1+1, 서버 기준 20분, 방 사전 버전 고정, 원장 한 트랜잭션, 종료 즉시 원문 삭제·집계 24시간 보관.
범위 밖: 사전 확대, 무료 정책 변경, 외부 AI, 공개 배포, 시작 전 좌석 반납(leave).

### 10.1 고칠 틈 (ACCEPTANCE 8.2의 1·2·22)

- **1 create 멱등 키 없음**: 서버가 reconnectKey를 만들고 해시만 저장하므로 joined 응답을 잃으면 그 좌석으로 돌아올 방법이 없다.
  새 판에서는 화면이 '누가 열었는지 확인하지 못했어요'로 남고, 그 상자의 [들어가기] (코드 입장 단추)가 내가 연 판의 상대 몫 B 좌석을 차지할 수 있다.
- **2 시작 전 좌석 반납 없음**: 이번 범위 밖이다. 다만 입장 응답을 잃은 좌석은 이제 되찾을 수 있으므로 '떠나지 않았는데 잃은 좌석'은 없어진다.
  사용자가 의도적으로 떠난 경우(화면 이동)는 응답 유실과 구분한다: 자동 재전송을 멈추고, 이미 실행됐으면 되찾을 수 있게 기록만 남긴다.
- **22 새 판 요청 표시의 한계**: 요청 토큰 표시는 '결과를 모른다'만 알 뿐 결과를 되찾지 못한다. 이번에는 표시 대신 보류 요청 기록과 recover로 결과를 확정한다.

### 10.2 결정

1. **요청 키 = 좌석 키**: 클라이언트가 보내기 전에 만든 256비트 비밀값(requestKey)이 그 요청으로 얻은 좌석의 reconnectKey가 된다.
   응답을 잃어도 클라이언트는 이미 키를 갖고 있고, 서버는 원문 없이 해시로만 찾는다. 초대 코드·roomId·reqId로는 되찾을 수 없다.
2. **실행은 한 번, 결과는 여러 번**: 같은 키로 다시 오면 처음 배정한 방·좌석을 돌려준다(`recovered: true`). 다른 내용이면 `REQUEST_KEY_REUSED`.
   기록 조회와 실행이 한 SQLite 트랜잭션 안이므로 동시 요청도 한 번만 실행된다.
3. **되살리지 않는다**: 방을 지우면 그 요청 기록은 해시만 남은 묘비(`purged`)가 되어 24시간 동안 `REQUEST_EXPIRED`로 답한다.
   클라이언트는 보류 기록을 24시간 넘게 들고 있지 않으므로, 지워진 방의 요청이 새 요청처럼 다시 실행되는 일이 없다.
4. **확인과 실행을 나눈다**: 화면이 응답을 기다리는 동안의 유실은 같은 요청을 다시 보낸다(실행될 수 있음).
   그 화면이 사라진 뒤(떠남·새로 고침·탭 닫힘)에는 `recover`로 확인만 하고, 실행되지 않았으면 `abandon`으로 묘비를 남겨
   늦게 도착한 원래 요청이 나중에 실행되지 않게 한다. 사용자가 포기한 방 만들기·입장이 몰래 실행되지 않는다.
5. **내가 연 판에 코드로 들어가지 않는다**: 이 기기에 확인되지 않은 새 판·입장 기록이 남아 있으면 코드 입장보다 확인이 먼저다.
   종료 화면은 확인이 끝날 때까지 [들어가기]를 보이지 않는다.
6. **기기 단위 키 공유**: 끝난 방 하나의 새 판 요청 키와 초대 코드 하나의 입장 요청 키는 같은 기기의 탭들이 저장소에서 함께 쓴다.
   두 탭이 동시에 눌러도 같은 키라 좌석이 하나다. 두 참가자의 동시 새 판은 서버가 하나만 만들고 진 쪽은 코드 입장으로 B 좌석에 앉는다.
7. **저장소를 못 쓰는 브라우저**: 보류 기록은 탭 메모리에만 있다. 같은 탭에서 연결이 끊겼다 돌아오는 것은 복구되지만,
   새로 고침·탭 닫힘 뒤에는 복구할 수 없다고 화면에서 미리 안내한다.
8. **전송 계층**: 복구(재실행 없음)는 방 생성 수·join 실패 수에 세지 않는다. 묘비를 남기는 abandon은 IP당 10분 20개까지다.
   키와 해시는 로그에 남기지 않는다.

### 10.3 검증 기준

서버·클라이언트 각각에서 다음을 재현하고, 방·좌석 중복 생성, 상대 좌석 획득, 재접속 키 노출, 삭제된 원문 재전송이 없음을 확인한다:
서버 처리 전 끊김, 커밋 뒤 응답만 유실, 같은 요청 반복, 응답 전 탭 닫기·새로 고침·재접속, 같은 브라우저 두 탭 동시 요청,
두 참가자 동시 새 판, 같은 키에 다른 내용, 다른 참가자의 복구 시도, 서버 재시작, 복구 기간 만료.
사전 고정·원장·타이머·삭제 동작의 기존 시험은 그대로 통과해야 한다.

### 10.4 구현·독립 검증 뒤 결정 (팀장)

구현 담당과 독립 검증 담당이 올린 계약 변경 요청과 남은 관찰을 다음과 같이 정한다. 계약 원문(`contracts.ts` R4·R6·R7·R8)은 설명만 보강했고 타입은 바꾸지 않았다.

1. **받아들임(설명 보강)**: R8 — 방 생성 창·join 실패 창이 찼어도 같은 키의 이전 결과는 실행 없이 돌려준다. R4 — 묘비 창이 찼으면 확인만 하고,
   다른 게임 키에는 묘비를 남기지 않는다. R6 — 보관 기준 `at`과 주인 표시 `touchedAt`(5초 갱신, 20초·released면 주인 없음)을 나눈다.
   R7 — 같은 코드 입장은 Web Locks로 기록 열기를 차례로 하고, 그래도 키가 둘이면 진 탭이 ROOM_FULL 뒤 이 기기의 좌석·남은 키를 recover로 확인한다(최대 1.5초).
2. **팀장 수정(클라이언트)**: 24시간이 지난 보류 기록(기기 시계가 크게 바뀐 경우 포함)을 말없이 지우면 종료 화면이 '상대가 새 판을 열었어요'로 잘못 판단해
   8.2-1 경로가 다시 열렸다(클라이언트 검증 S17). 이제 그런 기록은 '확인만'(stale) 하고 다시 보내지 않으며, 7일을 넘긴 것만 지운다.
   저장소를 못 쓰는 브라우저 안내에 '새로 고친 뒤에는 내가 연 새 판이라도 초대 코드로 들어가면 상대 자리에 앉게 되니 상대가 먼저 들어가게' 하라는 문장을 더했다.
3. **미룸 — 새 판 방 입장에 옛 좌석 증명(join prior)**: 서버 2차가 제안했다. 이 기기가 보류 기록까지 잃은 경우(저장소 없는 브라우저의 새로 고침, 다른 기기)에도
   서버가 '새 판을 연 사람의 코드 입장'을 거절하게 하는 방법이다. 대가로 옛 방 좌석 키를 잃은 상대나 제3자는 그 새 판에 들어가지 못한다.
   이번 범위에서는 기록을 가진 기기(대부분의 경우)를 클라이언트 R6으로 막고, 기록을 잃은 경우는 화면 안내와 알려진 틈으로 둔다.
4. **미룸 — recover의 '묶지 않고 확인만'(bind:false)**: 지금은 화면 연결의 방 묶음을 깨지 않으려고 잠깐 쓰는 확인 연결을 따로 연다.
   그 사이 상대 화면에 그 좌석의 접속 표시가 잠깐 켜졌다 꺼질 수 있고 연결을 하나 더 쓴다(IP 연결 상한·버킷 안). 알려진 틈으로 둔다.
5. **간헐 실패**: 실행 기록 리포터로 이름을 잡았다(`analyzer.test.ts` › `compileDict < 500ms…`, CPU 경합에서 벽시계 502~1954ms).
   상한은 그대로 두고 세 번 잰 최솟값으로 비교하도록 시험을 고쳤다. 6단계의 이름 없는 1건과 같은지는 확정할 수 없다(가장 유력).
