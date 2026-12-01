# 《악마의 편집》 구현 명세 (v1, 고정 계약)

> 최상위 요구사항은 `docs/original-brief.md`. 이 문서는 그 요구를 코드로 옮기며 내린 **구체 결정**이다.
> 타입 계약: `packages/devils-edit/src/types.ts`, 규칙 순수 함수: `packages/devils-edit/src/engine/rules.ts`,
> 상수: `packages/devils-edit/src/config.ts`, 방 서버 계약: `packages/room-core/src/contract.ts`.
> 이 네 파일과 이 문서는 **통합 책임자만** 바꾼다. 작업자는 바꾸지 말고, 필요하면 보고한다.

## 0. 저장소 구조

```
packages/room-core/      방 생성·입장·복귀·명령 중복 방지 (게임 무관, GameAdapter 등록)
packages/devils-edit/    규칙 엔진(engine/), 콘텐츠(content/), 좌석별 뷰(views/), 어댑터(adapter.ts)
apps/server/             Node HTTP + WebSocket(/ws) + SQLite, 클라이언트 정적 파일 서빙
apps/client/             Vite + Preact + TypeScript 브라우저 클라이언트
sim/                     E6 시뮬레이션 (봇 정책, 1,000판)
tests/acceptance/        E1~E6 인수 테스트
docs/                    명세·검수 기록
```

- 클라이언트는 `@de/devils-edit/client-safe`(config·text·rules·types)만 import 한다. **content/·engine/index·views/·adapter는 절대 클라이언트에서 import 금지** (사실표가 번들에 들어가면 누출).
- 런타임: Node ≥ 22.13 (내장 `node:sqlite` 사용), 테스트 vitest, 실행 tsx.

## 1. 전체 흐름

`lobby` → (방장 시작) → 판(round) 반복 [`briefing` → `debate` → `cut` → `jury` → `reveal`] → `ended`

- 방장 = 방을 만든 좌석. 방장이 끊겨 있으면(`connected=false`) 방장 동작(시작·다음 사건·재경기)을 누구나 할 수 있다(`hostActionsOpen`).
- 입장은 로비에서만, 최대 8명. 시작은 3~8명.
- 라운드 수: 기본 3(사건 3개 1회씩), 방장이 1~8로 설정. 사건은 `DEFAULT_CASE_ORDER`를 순환(`options.caseOrder`로 강제 가능).
- `rematch`: 종료 후 같은 인원으로 로비로 돌아감(totals·history 초기화, `match += 1`로 시드 분리). 끝난 판 서버 전용 보관(`archive`, 6절)은 유지한다(판마다 match 번호로 구분).

### 1.1 역할 배정·교대
- 판 r(0부터), 좌석 목록 p(입장 순): 후보 순서 `p[(2r) % N], p[(2r+1) % N], p[(2r+2) % N], …` 에서 **접속 중인 사람을 우선**해 앞의 두 명이 A, B. 접속자가 2명 미만이면 접속 여부 무시하고 순서대로.
- 나머지 모두 배심원(1~6명). 배심원이 끊겨 있어도 배심원이다.
- N=3 예(후보 순서 기준): r0 배역 p0·p1, J=p2 / r1 배역 p2·p0, J=p1 / r2 배역 p1·p2, J=p0 → 모두가 배역 두 번·배심원 한 번. 누가 A·B인지는 아래 첫 발언 공정 배정으로 정한다(모두 접속해 있으면 r0 A=p0·B=p1, r1 A=p0·B=p2, r2 A=p1·B=p2 — `engine/setup.ts` `assignRoles`).
- 첫 발언자: `firstSpeakerForRound(r)` = 짝수 판 A, 홀수 판 B (판마다 **배역 기준** 교대).
- A/B 라벨(누가 먼저 말하는가)은 **사람 기준**으로도 공정하게: 두 배역 후보 중 지금까지 첫 발언 횟수가 적은 사람에게 첫 발언 배역을 준다. 동률이면 직전 판에 먼저 말하지 않은 사람, 그래도 같으면 후보 순서 첫 사람이 A. (검수 발견: 배역 기준 교대만으로는 N=3에서 같은 사람이 연속 두 판 먼저 말했다.) N=3·3판이면 세 사람이 한 번씩 먼저 말하고, 각자 배역 두 번·배심원 한 번을 맡는다. A/B 라벨 균형(각자 A 한 번·B 한 번)은 이 배정 순서에서 첫 발언 공정성과 동시에 만족할 수 없어 포기했다(사건마다 인물이 달라 라벨 자체의 유불리는 없다).

### 1.2 사실표 변형 선택 (균등)
- 시드 `rngFor(seed, \`m${match}:r${r}:variant\`)`로 먼저 쟁점 조합 4종(TT, TF, FT, FF) 중 하나를 균등 선택, 그 조합의 변형 중 하나를 균등 선택. (`options.variantOverride[r]`가 있으면 그 변형)
- "누가 사과해야 하는지"는 사실표에 없다.

## 2. 브리핑 (`briefing`)

- 모두에게: 사건 제목, 공개 상황, 쟁점 두 개(A/B 귀속, 배역 이름), 역할 배정(누가 A·B·배심원), 규칙 요약.
- 두 배역에게만: 서버가 고른 **비공개 사실표**(모든 사실의 참/거짓 문장), 자기 질문 카드(4개, 중립 질문 표시), 상대 질문 카드(상대가 물을 수 있는 질문 목록 — 공개해도 되는 정보이므로 배역 둘에게 보임).
- 배심원에게는 사실표·질문 카드를 보내지 않는다.
- 접근성 모드: 각 배역이 `setAccessibility{want}`. **둘 다 true**일 때만 25초/턴. 값을 바꾸면 양쪽 `ready`가 풀린다.
- `ready{ready:true}`를 두 배역이 모두 하면 공방 시작. 또는 브리핑 마감(`BRIEFING_MS`, 첫 판은 `+TUTORIAL_EXTRA_MS`)에 자동 시작.
- 첫 판(`roundIndex === 0`)은 `tutorial = true`: 클라이언트가 튜토리얼(연타로 질문 두 개 → 첫 ‘응’은 첫 질문에 답함, FIFO)을 보여 준다. 튜토리얼 예시는 실제 사건 데이터가 아닌 **별도 가상 예시**를 쓴다(실제 사실표 단서 금지).
- 공방 시작 시 `debate.startedAt = now + DEBATE_LEAD_MS`(3초 카운트다운). 턴 t 창: `[startedAt + t·turnMs, startedAt + (t+1)·turnMs)`. 12턴 × 15초 = 정확히 180초 (접근성 300초).

## 3. 공방 (`debate`)

### 3.1 턴·제출
- 턴 t의 발언자 `speakerOf(t, firstSpeaker)`. 각자 6턴.
- `submitTurn{turnIndex, lines}`: 발신 좌석이 그 턴 발언자 배역이어야 함(`not-your-turn`), `turnIndex === debate.turnIndex`(`wrong-turn`), `now ≥ 턴 시작`(`turn-not-open`), `now < 턴 마감`(`turn-closed`), 이번 턴 미제출(`already-submitted`).
- 먼저 제출하면 **그 턴 입력만 잠기고**(`submitted = true`) 다음 턴은 정해진 시각에 열린다(앞당기지 않음).
- 다음 초안 미리 작성은 클라이언트 기능(서버 무관).
- 묶음 검증·커밋은 `evaluateBundle()`이 한다(임시 상태에서 줄 순서대로 검증 → 전부 통과해야 함께 커밋, 아니면 묶음 전체 거절·상태 불변·토큰 청구 없음).
- 커밋 시: 줄마다 seq 부여(1부터 연속), `lines` 추가, 양쪽 대기열 갱신, 2줄이면 토큰 1 차감, `questionsAsked += questionsAdded`, `manualLines[speaker] += 줄 수`, `turns`에 기록.

### 3.2 줄 종류
| 종류 | 입력 | 선서 | 내용 |
|---|---|---|---|
| question | `{kind:'question', questionId}` | 예 | 카드 질문 원문. 질문자 = 발언자, 받는 사람 = 상대 |
| answer | `{kind:'answer'}` | 예 | 내 대기열 맨 앞 질문에 서버가 사실표대로 ‘응’/‘아니’ |
| free | `{kind:'free', text}` | 아니오 | 15자(NFC 정규화한 입력을 글자 단위로, **앞뒤 공백·부호까지 포함**해 센다. 허용되면 앞뒤 공백을 포함해 그대로 저장·표시. 공백만 있는 입력은 거절), 줄바꿈·숨은 문자(Cc·Co·Cs·Cn·Cf·기본 무시 문자, 이모지 ZWJ·VS16만 예외) 거절, 한 글자 안 비정상 겹쳐 쓰기(코드 포인트 8개 초과, 한글 초성 2개 이상 등) 거절, 거짓말 허용 |
| silence | (클라이언트 입력 불가) | 아니오 | ‘…’ 서버 자동 확정 전용 |

### 3.3 순서 규칙 (evaluateBundle)
1. 줄 수 1 또는 2. 2줄이면 토큰 ≥ 1 필요(`no-token`).
2. 내 대기열이 비어 있지 않으면 **첫 줄은 반드시 answer**(`must-answer-first`).
3. 강제 질문 턴(`isForcedQuestionTurn`: 내가 아직 질문 0회 + 내 대기열 빔 + 상대 미래 턴 ≥ 1)이면 **첫 줄은 반드시 question**(`must-ask-question`). 밀린 답 처리가 항상 우선이다(2가 먼저).
4. 둘째 줄: 다음 밀린 질문에 답(answer), 새 질문(question), 자유 줄(free) 중 자유.
5. question: 내 카드 질문만(`not-your-question`), 1인당 5회(`question-budget`, 두 개 내면 2회 소비), **추가 직후 상대 대기열 길이 > 상대의 남은 미래 턴 수(현재 턴 제외)** 이면 불가(`queue-capacity`). 상대의 연타를 가정하지 않는다.
6. 같은 질문을 다시 물어도 된다(각 1회 소비).
- 따름정리: 마지막 턴 발언자의 상대는 미래 턴 0 → 마지막 턴 새 질문 불가. 대기열 길이 ≤ 남은 미래 턴이 항상 유지되므로 종료 시 미답 0.
- 어느 연속 세 줄도 한 사람이 독점 불가: 턴당 최대 2줄 + 매 턴 최소 1줄(자동 확정) + 교대이므로 구조적으로 보장. 엔진은 커밋 후 불변식으로 검사한다.

### 3.4 마감 자동 확정 (`evaluateAuto`)
턴 마감 시각에 그 턴 제출이 없으면 1줄 자동 확정(토큰 청구 없음, `auto: true`, 수동 줄 수에 미포함):
1. 밀린 질문이 있으면 → 가장 오래된 질문의 선서 답
2. 강제 질문 턴이면 → 카드의 중립 질문(`neutralQuestion[speaker]`)
3. 그 외 → ‘…’ (silence)
그 후 `turnIndex += 1`, `submitted = false`. `turnIndex === 12`가 되면 공방 종료 → 발췌.

### 3.5 공방 종료 판정
- 어느 배역이든 `manualLines === 0` → `unrankedReason = 'no-manual-line'` (연습 판). 흐름은 계속, 끝나면 `status = 'practice'`.

## 4. 발췌 잠금 (`cut`)
- 30초(`CUT_MS`). 각 배역은 `sealCut{start}`로 연속 3줄 `[start, start+2]` 봉인. `isValidWindow` 위반 시 `bad-window`. 봉인 후 변경 불가(`already-sealed`).
- 같은 창 허용. 선택 중 상대 선택 비공개(상대에게는 `opponentSealed` 여부만).
- 둘 다 봉인 → 즉시 배심 단계. 마감에 미봉인이 있고 유예 미사용 → `deadline += GRACE_MS`, `graceUsed = true` (1회만, 재접속해도 재시작 안 함). 유예 후에도 미봉인 → 판 `incomplete('cut-missing')` → 공개 단계로.

## 5. 비밀 배심 (`jury`)
- 45초(`JURY_MS`). 시작 시 `leftCut`을 시드로 섞는다(`rngFor(seed, \`m${match}:r${r}:left\`)`).
- 배심원 뷰: 좌우 섞인 두 장(㉠/㉡, 선택자 정보 없음), 줄마다 **seq·화자·선서 여부·종류·원문만**. 자동 침묵('silence')은 손으로 쓴 '…'과 구별되지 않게 종류를 'free'로 보낸다(자동 확정 여부는 숨김). 두 장에 모두 있는 줄은 `overlapSeqs`로 같은 번호 연결. 가려진 줄의 내용·`answersSeq`·`questionId`·`auto`·`turn`은 보내지 않는다. 총 줄 수도 보내지 않는다.
- `submitBallot{issueA, issueB, apology}`: 배심원만(`not-a-juror`), 세 항목 모두 유효해야(`bad-payload`), 1회만(`already-voted`). 두 쟁점 모두 보류도 유효표.
- 모든 배심원 제출 → 즉시 공개. 마감에 미제출 있고 유예 미사용 → +30초 1회. 최종 마감에 유효표 ≥ 1이면 그 표로 계산, 0이면 `incomplete('no-ballots')`.

## 6. 공개·점수 (`reveal`)
- `scoreRound(ballots, issueTruth)`: 배역 A는 표마다 ‘A 쟁점 거짓’ +1, ‘B 쟁점 참’ +1, B는 반대. 보류는 양쪽 0. 배역 판 점수 = 유효표 평균(0~2). 배심원 = 사실과 일치한 쟁점 수(0~2).
- 예: 두 쟁점 모두 거짓인 변형에서 배심원이 A=거짓, B=참 → A 2, B 0, 배심원 1. 사과표와 무관.
- 공개 뷰(모두에게): 전체 원문(`answersSeq` 포함), 두 창(누가 고른 창인지, ㉠/㉡이 누구였는지), 두 쟁점 진위, 전체 사실표, 개별 배심표, 1차 사과표 집계, 점수, 순위 반영 여부.
- 공개 후 배심원은 `reviseApology{apology}`로 사과표만 바꿀 수 있다(`not-voted`: 1차 표가 없으면 불가). 점수는 고정.
- 판 상태 확정: `forfeit/absence/cut-missing/no-ballots` → `incomplete`, 아니면 `no-manual-line` → `practice`, 아니면 `ranked`. `ranked`일 때만 totals에 더한다(배역: 자기 배역 점수, 배심원: 자기 점수). history에 요약 추가.
- 끝난 판 서버 전용 보관(`GameState.archive`, `engine/archive.ts`): 공개 단계 진입(공통 함수 `enterReveal` — 정상·연습·미완료 모든 경로)의 마지막에 그 판의 `RoundState` 깊은 복사본을 `{match, round, closedAt}`로 추가한다. 상한 32판(`ARCHIVE_MAX`), 넘으면 가장 오래된 판부터 버린다. 공개 후 사과표 변경(`reviseApology`)이 성공하면 같은 판(match·판 번호)의 보관본을 최신 상태로 다시 쓴다(`ended`의 마지막 판 포함). `rematch` 때 지우지 않는다. 흐름·판정·뷰는 이 필드를 읽지 않으며 **어떤 뷰·내보내기에도 넣지 않는다**(원문·연결키·변형 id·개별 배심표·사과표가 모두 들어 있다). 관찰자 도구 `npm run playtest:report`(`tools/playtest-report.ts`)가 서버 DB에서 읽는다. 보관 기능 이전에 저장된 방에는 없다(선택 필드) — 그런 방의 보고서는 현재 판과 history 요약만 낸다. 방 보관 기한(10절, 6시간)이 지나 방이 지워지면 보관도 함께 사라진다.
- `nextRound`(방장/누구나): 다음 판 브리핑. 마지막 판이면 `ended`.
- 사후 결과를 미리 정하거나 번복을 연출로 강요하지 않는다(서버는 표를 그대로 집계만).

## 7. 접속·이탈
- 끊겨도 공방 시계와 자동 확정은 계속된다. 복귀하면 같은 좌석·역할의 최신 뷰.
- 배역이 판 진행 중(briefing~cut) **연속 `LONG_ABSENCE_MS`(60초) 이상** 끊겨 있으면 그 판 `unrankedReason = 'absence'` (흐름 계속, 최종 `incomplete`). tick에서 판정.
- `forfeit`(배역, briefing/debate/cut): 즉시 판 `incomplete('forfeit')` → 공개 단계로(그때까지의 원문 공개).
- 배역 미복귀로 창 미봉인 → `incomplete('cut-missing')`. 배심원 일부 미복귀 → 제출된 유효표로 계산.

## 8. 정보 공개 범위 (좌석별 뷰)

| 정보 | 로비 | 브리핑 | 공방 | 발췌 | 배심 | 공개 |
|---|---|---|---|---|---|---|
| 공개 상황·쟁점·역할 배정 | – | 모두 | 모두 | 모두 | 모두 | 모두 |
| 비공개 사실표 | – | 배역 | 배역 | 배역 | 배역 | 모두 |
| 질문 카드 | – | 배역 | 배역 | 배역 | 배역 | 모두(`RevealView.questions`) |
| 원문(줄) | – | – | 배역 | 배역 | 배역 + 배심원은 두 창 허용 필드만 | 모두 |
| 답변 연결키(answersSeq) | – | – | 없음 | 없음 | 없음 | 모두 |
| 내 대기열(답 미리보기) | – | – | 본인 배역 | – | – | – |
| 토큰·질문 수 | – | – | 배역 | – | – | 모두(`RevealView.resources`) |
| 상대 봉인 여부 | – | – | – | 배역(여부만), 배심원(개수만) | 모두 | 모두 |
| 배심표 | – | – | – | – | 본인 것만 + 제출 수 | 모두 |
| 변형 id | 없음 | 없음 | 없음 | 없음 | 없음 | 없음(사실값만) |

- 배심원 공방 대기 화면: 시작·종료 시각만.
- `variantId`는 어떤 뷰에도 넣지 않는다.
- 단계별 뷰는 그 단계에서만 채운다(예: 발췌 단계의 배역 원문은 `cut.lines`, `debate`는 null).
- 공개 전 배심원 뷰의 `unrankedReason`에는 'no-manual-line'을 넣지 않는다(공방 내용에서 나온 정보). 'absence'는 접속 상태라 공개 정보다.
- 공개 후 개별 배심표는 쟁점 판정(점수 근거)만 이름과 함께 보이고, **사과표는 집계만** 보인다(사과표 변경의 자율성 보호).
- `FactView.text`는 그 변형에서 성립하는 문장(값이 참이면 trueText, 거짓이면 falseText), `value`는 참/거짓.
- 자유 줄 판정(`checkFreeLine`)은 클라이언트 작성기와 서버 엔진이 같은 함수를 쓴다. 닉네임과 고정 질문 검사는 지금처럼 앞뒤 공백을 잘라 낸 뒤 센다 — 자유 줄만 `preserveEdges`. 닉네임의 클라이언트 사전 검사(`checkText` 기본값)와 서버 판정(`normalizeNickname`)은 앞뒤 공백을 잘라 낸 뒤 세는 점은 같다. 숨은 문자·이모지 판정은 서로 다른 함수라 일부 다르다(`tests/review/text-edges.test.ts`의 기존 불일치 기록: 탭·BOM·U+3164 등은 서버만 통과, ZWJ 이모지·키캡은 클라이언트만 통과).
- `ComposerConstraints` 기준 턴: 내 턴이면 현재 턴, 아니면 **나의 다음 턴**(상대 턴 동안 초안 사전 검증용).

### 8.1 구현 중 확정한 세부 결정
- `applyCommand`는 내부에서 tick을 돌리지 않는다(호출자 room-core가 먼저 tick). 대신 마감을 방어적으로 검사한다(턴 마감 뒤 `turn-closed`, 유예까지 끝난 단계 `wrong-phase`).
- 장기 이탈 판정 시각 = max(끊긴 시각, 브리핑 시작) + 60초. `absence`는 `no-manual-line`보다 우선한다.
- `ended`에서도 `round`는 마지막 판의 공개 상태로 남긴다(마지막 공개 화면·사과표 변경 허용). `rematch`에서 null.
- 내보내기 실패는 `{t:'export', reqId, data: null}`.
- 연결 수준 오류 코드는 `ServerErrorCode`(contract.ts), 입장 실패의 서버 내부 오류는 `JoinErrorCode 'internal'`.

## 9. 내보내기 (`exportFor`)
- 원문 공개 전: 사건 제목·공개 상황·쟁점·배역 이름·규칙 요약·(두 창이 모두 봉인되었으면) 두 장의 허용 필드만. 배역이 요청해도 같다.
- 공개 후: `full`에 전체 원문·진위·창·점수 추가.

## 10. 방 서버 계약 요약 (room-core)
- WebSocket 경로 `/ws`, JSON 메시지(`ClientMessage`/`ServerMessage`).
- `create`/`join`(방 코드)/`resume`(seatId+reconnectKey) → `joined{result: JoinResult}`.
- 명령 처리 순서: 세션 확인 → 봉투 검사 → **중복 영수증 조회** → `adapter.tick(now)` 커밋 → **버전 검사**(불일치 시 stale + 최신 뷰) → `adapter.command` → 커밋(version+1, SQLite 트랜잭션에 상태+영수증) → 모든 접속 좌석에 각자의 뷰 발행.
- 타이머: 방마다 `nextWakeAt`에 setTimeout → tick → 변화 시 커밋·발행.
- 발행: 좌석의 뷰가 직전에 보낸 것과 같으면(최상위 serverNow 제외) 보내지 않는다. 공방 중 배심원은 메시지를 받지 않아, 배역의 제출 시각·수동/자동 여부가 메시지 수·시각으로 새지 않는다. **잔여 한계**: 다음에 받는 메시지의 version 증가 폭으로 커밋 총수(= 공방 중 수동 제출 횟수의 총계)는 추정 가능하다. 완전히 막으려면 좌석별 버전 체계가 필요하다(후속 과제).
- SQLite 테이블: rooms(state JSON, version), seats(key_hash), receipts. 서버 재시작 시 방 복원·타이머 재개.
- 보관 기한: 어댑터 `retentionMs`(6시간) 지나면 삭제(마지막 활동 기준, 방 상태 안의 끝난 판 보관 `archive`도 함께). 플레이테스트 기록은 끝난 직후 `npm run playtest:report`로 저장한다(`docs/human-playtest.md` 9절).
- 끊김 커밋 지연(`presenceGraceMs`, 실서버 2초): 끊긴 좌석이 2초 안에 돌아오면 끊김·복귀를 커밋하지 않는다(순간 끊김 깜빡임과 끊기·복귀 반복의 커밋 증폭 방지). 지연 커밋 때 어댑터에는 실제 끊긴 시각을 넘긴다.
- 한도: 좌석당 명령 초당 20, 연결당 기타 메시지 초당 20, IP당 동시 연결 64, IP당 방 만들기 분당 10, 서버 전체 방 2,000. IP 한도는 루프백(같은 컴퓨터)에 기본 적용하지 않는다.
- 다른 출처(Origin)의 WebSocket 업그레이드는 403. HTTP 응답에 CSP(`script-src 'self'` 등)·`X-Frame-Options: DENY`. `/healthz`의 방 수는 루프백 요청에만.
- 같은 연결에서 새 입장(create/join/resume)이 성공했을 때만 이전 세션을 정리한다.

## 11. 클라이언트 요구
- 한국어 UI, 터치·키보드 모두 조작 가능(탭 순서, Enter/Space, 포커스 표시), 터치 대상 ≥ 44px.
- 색·음향 외에도 글자·형상으로 상태 구분(예: 선서 = ⚖ 아이콘 + “선서” 글자, A/B = 이름 + 모양 배지, 창 = 테두리 실선/점선 + “A의 캡처” 글자).
- IME 조합 중(`compositionstart`~`compositionend`, `isComposing`, keyCode 229)에는 Enter 전송 금지.
- 입력 길이 표시는 `graphemeLength()`(서버와 같은 함수).
- 서버 시계 보정(ping/pong)으로 턴 타이머 표시. 펄스 시계: 12칸 타임라인, 현재 칸 강조.
- stale 영수증을 받으면 최신 뷰로 갱신하고, 의도가 여전히 유효하면 **새 commandId**로 1회 자동 재시도.
- 재접속: localStorage에 `{gameId, roomId, seatId, reconnectKey}` 저장, 연결 끊기면 지수 백오프로 resume.
- Android Chrome·iPad Safari 세로/가로 레이아웃.

## 12. 인수 테스트 매핑
- E1: `tests/acceptance/e1-reference-scene.test.ts` — 엔진 직접 구동, 기준 5줄 vs 준호 조기 연타.
- E2: `e2-ordering.test.ts` — 도배, 마감 직전 중복(같은 commandId/다른 commandId), 턴 뒤집힌 패킷, 4번째 연타.
- E3: `e3-capacity.test.ts` — 턴 11 두 문항 거절, 마지막 턴 새 질문 거절, 1문항 → 12턴 자동 답, 미답 0.
- E4: `e4-text.test.ts` — 15자 통과, 16자 거절, 분해형 동일 길이(클라이언트 함수 = 서버 함수), 침묵 자동 확정이 선서 답·새 쟁점을 만들지 않음.
- E5: `e5-reveal-security.test.ts` — 서버(room-core+어댑터) 수준: 같은 창·겹친 창·보류·배역별 득점·공개 직전 재접속, 배심원 소켓으로 나간 모든 메시지에 누출 없음, 투표·점수 1회 확정, 공개 후 answersSeq로 질문·대답 복원.
- E6: `sim/` — 1,000판, 정책 조합, 보고서 `docs/sim-report.md`.

## 13. 문자열 이스케이프 주의 (작업자 필독)
- 소스에 유니코드 이스케이프를 쓸 때는 **`\u{XXXX}` 형식만** 쓴다. 작업 도구가 4자리 형식(백슬래시+u+16진 4자리)을 실제 문자로 바꿔 버려 정규식·문자열이 깨진 사례가 있다.
