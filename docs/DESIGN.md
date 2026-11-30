# 《학계에서는 이것을 새장으로 본다》 — 규칙·상태 명세 (팀장 고정)

> 타입은 `packages/game-cage/src/contract.ts`, 데이터는 `packages/game-cage/src/content/*`, 방 계약은
> `packages/room-core/src/{protocol,adapter,store,service}.ts`. 이 문서는 그 위의 **행동**을 정의한다.
> 충돌하면 contract.ts > 이 문서 > 그 밖의 문서 순으로 따른다.

## 0. 한 줄 요약

과거(광부)는 유물에 흔적을 남기고 현장에서 기능을 실제로 써서 관문을 연다. 미래(고고학자)는 과거의 화면을 볼 수 없고,
유물을 조사해 과거형 문장으로 학설을 쓴다. 심사를 통과한 학설만 **유한한 기능 1개**를 과거에게 부여한다.
같은 새장 + 안쪽 그을음에서 **어둠 담기** 와 **불의 혼 나르기** 두 학설이 모두 성립하고, 두 학설은 과거에게 서로 다른
조작을 요구하며 서로 다른 빚·일기를 남긴다.

## 1. 결정론·상태 원칙

- 엔진은 순수 함수. `Date`/`Math.random` 금지. 시간은 `state.tick` (커밋되는 명령마다 +1 — 엔진이 올린다).
- 난수는 `state.seed` 로 만든 mulberry32 하나로 `createInitialState` 에서 `secrets` 를 한 번에 뽑는다.
  `secrets.mark ∈ {tri,cir,sq}`, `latch ∈ {'1','2','3'}`, `pattern ∈ {star,diamond,cross}`, `posts` = 세 방향에 세 문양 순열.
- 상태는 불변 갱신(구조 복제). 실패한 명령은 상태를 바꾸지 않는다 (`ok:false`).
- 모든 ID 는 카운터 기반: 흔적 `tr.{n}`, 맥락 `ctx.{n}`, 논문 `paper.{n}`, 힌트 `hint.{n}`, 전시 `ex.{n}`.
  되감기로 사라진 흔적을 다시 만들면 **새 ID**.
- 유물 `version`(지층 버전)은 흔적 추가 시 +1, 되감기 시 스냅숏 값으로 복원. `stamp` 는 단조 증가(되감기도 +1).
  심사서는 `artifactStamp` 를 기록하며 현재 `stamp` 와 다르면 **낡음**.

## 2. 장 진행과 단계

```
explore ──placeOnStand──▶ excavate ──첫 draftPaper──▶ review ──submitPaper(승인)──▶ trial ──pressGate(성공)──▶ gate ──advance──▶ 다음 장 explore
                                                       ▲                              │
                                                       └──────requestRevision(되감기)──┘          (마지막 장/연습: gate 대신 ended)
```

- `explore`: 과거만 활동. 이동, 흔적 남기기, 빚 회수(2장), 받침대 배치.
- `excavate`/`review`: 미래 조사·작성·심사. **과거는 계속 이동·흔적 남기기 가능**(새 흔적 → 유물 stamp 상승 → 미제출 심사서 낡음).
- `trial`: 기능이 부여된 상태. 과거가 기능 사용·이동·흔적 추가·되감기. 미래는 조사·힌트·가설 수정 요청 가능.
- `gate`: 지층 기록 고착 완료. 두 역할 모두 결과 열람. 어느 쪽이든 `advance`.
- `ended`: 도록. 연습 모드는 1장 관문 후 바로 `ended`.

## 3. 장 초기화 (`createInitialState` / `advance`)

- `world.position = chapter.start`, 각 노드 `darkness = def.darkness ?? 0`, `flags = {}`.
- 자원: mine `{embers: 2}`, belfry `{}`, garden `{well_water: 3}`. 1장에서 차감된 불씨는 `layers[].resourcesAfter` 로 남는다.
- 새 유물(`newArtifacts`)은 `excavated:false, placedAt:null, version:1, stamp:1, traces:[], contexts:[]`.
- **이월 유물**(`carriedFrom`): 이전 장의 유물은 다음 장 `artifacts` 로 복사되어 `excavated:true` 로 전시실에 바로 보인다(읽기 전용 증거).
  - 2장: `cage` 이월(어둠 경로면 `state.darkness=1`), 3장: `plate` 이월(2장 시험 흔적 `vibration@rim` 또는 `light_mark@inner` 포함 — **다음 층의 증거**).
  - 이월 흔적은 그대로 유지(source 'carryover' 로 표시 가능). 이월 유물로는 새 논문을 쓸 수 없다(`paper_locked`).
- **빚 회수 사건**(2장 진입 시, 1장 LayerRecord.debts 에서 생성) — §6 참조.
- `knowledge = {investigated:{}, partSeenStamp:{}}`, `papers=[]`, `grant=null`, `trial=null`, `hints=[]`.

## 4. 과거 명령

모든 과거 명령은 `phase ∈ {explore, excavate, review, trial}` 에서만 (gate/ended 는 `wrong_phase`). 역할이 다르면 `wrong_role`.

| 명령 | 조건 | 효과 |
|---|---|---|
| `move {to}` | `to` 가 현재 칸의 neighbors | position 이동. 피드 문장. |
| `makeTrace {actionId}` | 현재 장 `traceActions` 의 ID, `requiresFeature` 시설이 현재 칸에 있어야(`not_here`). 대상 유물이 현재 장의 새 유물이어야. **같은 흔적 키마다 8개(`TRACE_PER_KEY`)까지** — 넘으면 `invalid_payload` "같은 흔적이 이미 짙게 남았다…"(listActions 도 비활성 + 이유). | 흔적 생성(`partId`, `key`, `location`=key 의 @ 뒤, `label`=traceLabel, `createdTick`, `layerVersion`=증가 후 version, `source` 'past' 또는 trial 중이면 'trial'). 유물 version+1, stamp+1. 2장 `hangAndStrike` 은 `state.hung=true` 도 설정. 사건·과거 피드 문장은 `TRACE_EVENT_TEXT`(과거형 — "등잔 심지를 새장 안쪽에 문질렀다"), 버튼 라벨은 `traceActions[].label`("…문지르기")이다(4차, §13). 상한은 키마다 따로 세므로 한 동작을 아무리 눌러도 다른 흔적(필수 근거인 안쪽 흔적 등)을 남길 자리는 남는다. 기능 사용이 남기는 효과 흔적(`dark_residue`·`ember_scorch`·`vibration`·`light_mark`)은 이 상한과 무관하다. 유물 전체 총량 30(과거 동작)·46(효과 포함, `TRACE_HARD_LIMIT`)은 도달할 수 없는 안전장치다(2차 BUG-trace-softlock: 예전 총량 30 상한이 기능 사용을 영구히 막았다). |
| `placeOnStand {}` | `explore` 에서만, 현재 칸에 `stand`. | 새 유물 `excavated=true, placedAt=칸`, 맥락 항목 생성(`ctx.{n}`, key=stand.contextKey, label=contextLabel, partId 'site'). stamp+1. phase→`excavate`. |
| `useFunction {op, target?}` | `trial` 이고 grant 있음(`no_function`). op 는 grant 기능의 ops(`invalid_payload`). | §5 기능별 표. 사용 시 `trial.events` 기록. |
| `resolveDebt {op:'releaseDarkness'}` | 2장, 열린 `release_darkness` 빚, cage.state.darkness ≥ 1 | §6. |
| `resetTrial {}` | `trial` | 스냅숏 복원(world·artifacts·debts) — 자원·위치·내용물·드러난 정보·흔적·맥락 모두 시험 시작 상태로. 복원된 유물 stamp 는 (현재 stamp+1) 로 올려 낡음 판정. grant.chargesLeft = 기능 charges. trial.events=[], trial.resets+1. **빚·보상은 적립되지 않는다**(관문 통과 때만 확정). |
| `pressGate {choice?}` | `trial`(아니면 `no_function` — "과거만 문을 누름"은 여기서 막힘) + 장별 조건(§7) | 성공 시 §8 고착. 실패 시 `gate_locked` + 구체적 이유, 상태 불변. |

## 5. 기능별 실행 규칙 (거리·충전·대상은 `FUNCTIONS` 표)

공통: `grant.chargesLeft` 는 시험 시작 시 `charges`. 그릇형(용량) 기능은 chargesLeft 를 "용량" 으로 쓰지 않고 `world.vessel` 로 관리하며 chargesLeft 는 표시용 용량 그대로 둔다. 소모형(공명·반사·거르기)은 사용할 때마다 chargesLeft−1, 0 이면 `no_charge`.
효과를 엉뚱한 곳에 써도 오류가 아니라 **낭비**(상태 변화 + 경고 피드) — 그래서 막힐 수 있고, `resetTrial` 로 회복한다.
칸의 인물 태그(`person:*`, §12·§15)는 시설 판정에 쓰지 않는다 — `hasFeature` 는 인물 태그면 항상 거짓이고, 인물은 기능의 대상·작용·관문 조건 어디에도 들어가지 않는다.

### 1장 갱도
- **dark_contain** (`op:'capture', target`): target ∈ {현재 칸, 인접 칸}(`out_of_range`), target.darkness ≥ 1 (아니면 `invalid_payload` "어둠이 없다"), `vessel.darkness < 1`(`vessel_full`).
  효과: target.darkness−1, vessel.darkness+1, cage 에 흔적 `dark_residue@inner`(source 'trial'), 시설 사용 기록.
  target 이 `crossroads` 이면 `revealed.mark = secrets.mark` + 사건 `markRevealed`. (`tunnel` 을 담으면 새장이 차서 갈림길을 못 담는다 → 되감기 필요.)
- **fire_spirit**
  - `op:'takeEmber'`: 현재 칸에 `furnace`(`not_here`), `resources.embers ≥ 1`(`no_resource`), vessel 비어 있음(`vessel_full`). 효과: embers−1, vessel.ember=1, 흔적 `ember_scorch@inner`, 시설 '화로'.
  - `op:'releaseBird'`: vessel.ember ≥ 1(`vessel_empty`). 효과: vessel.ember=0, 사건 `birdFlew{node}`. 현재 칸이 `crossroads`(mark 시설)면 `revealed.mark` + `markRevealed`. 아니면 낭비("빛새가 엉뚱한 곳에서 날아갔다"). 불씨 2개 → 한 번 낭비해도 한 번 더 가능, 두 번 낭비하면 되감기.

### 2장 종루
- **resonate** (`op:'resonate'`): chargesLeft ≥ 1. 현재 칸에 `frame` 이면 판을 매달고 추로 친다 → `revealed.latch = secrets.latch` + 사건 `resonated`, plate 흔적 `vibration@rim`, 시설 '종틀과 추'. 다른 칸이면 낭비("연결된 시설이 없어 울림이 흩어졌다"). 어느 쪽이든 chargesLeft−1.
- **reflect** (`op:'reflect', target`): 현재 칸 lighting 이 'sun' 이고 어둠 효과가 없어야(아니면 `not_here` "햇빛이 없다", 충전 소모 없음). target 은 인접 칸(`out_of_range`). chargesLeft−1. target 에 `slit` 이면 `revealed.latch` + 사건 `reflected`, plate 흔적 `light_mark@inner`, 시설 '창턱 햇빛'·'관측 틈'. 아니면 낭비.

### 3장 정원
- **water_carry**
  - `op:'scoop'`: 현재 칸 `well`, `resources.well_water ≥ 1`, vessel.water < 1. 효과: well_water−1, vessel.water=1, 시설 '우물'.
  - `op:'pour'`: vessel.water ≥ 1. 효과: vessel.water=0. 현재 칸이 `buoy` 면 node.flags.water+1, 2 가 되면 `flags.buoyUp=true`, `revealed.pattern = secrets.pattern`, 사건 `buoyFloated`, 시설 '부표'. 아니면 낭비(물이 흙에 스며든다). 우물물 3 → 한 번 낭비 가능.
- **water_filter** (`op:'filter', target`): target ∈ {현재, 인접}. chargesLeft−1. target 에 `filter_gate` 이고 막힘이면 `flags.flowing=true`, `revealed.pattern`, 사건 `channelOpened`, 시설 '거름판'·'수차'. 아니면 낭비.

## 6. 빚 회수 사건 (2장 진입 시)

1장 LayerRecord.debts → 2장 `chapter.debts` (status 'open'). **방출·탄 자국은 어느 경로에서도 다음 장을 막지 않는다.**
관문 통과 전까지 반드시 회수(`debt_open`)하되, 회수 행동은 언제나 가능하다.

- **release_darkness** (어둠 경로): 과거가 `resolveDebt {op:'releaseDarkness'}` 를 **원하는 칸에서** 실행.
  - 효과: cage.state.darkness=0, 빚 resolved, resolution `{node, lighting}`.
  - 칸이 'sun'(마당·창턱): "정오에 잠깐 밤이 왔다" — 어둠은 **잠깐** 머물다 흩어진다(지속 효과 없음 → 반사를 막지 않음).
  - 칸이 'dim': 그 칸 darkness=1 (지속). 2장 기능은 어둠에 막히지 않는다(공명은 소리, 반사는 햇빛 칸에서 쏘며 'dim' 칸 표적 판정에 어둠 무관).
  - 어느 경우든 plate 의 출토 맥락(site)에 맥락 항목 추가: key `ctx.belfry.black_band`, label `"같은 층 {칸 이름} 자리에서 한낮의 그을음 없는 검은 띠"` — **이전 결과의 실제 참조**. (plate 가 아직 출토 전이면 출토 때 함께 보인다.)
  - 시험 중 방출 후 되감기 → 스냅숏대로 되돌아가 다시 고를 수 있다(빚은 관문 통과 때 한 번만 확정).
- **burn_mark** (빛새 경로): 2장 시작 시 `brick` 유물이 `excavated:true` 로 등장. 윗면(`top`)에 흔적 `burn_arrow@top`
  (label: `"화살 모양 탄 자국 — {동쪽|북쪽|서쪽} 면을 가리킨다"`; 면 = `BURN_ARROW_FACE[1장 mark]`), 가리키는 면 파트에
  맥락 `ctx.brick.flight` (label: `"그을린 깃털 자국과 갱도 갈림길 흙 — 1장의 빛새가 {표식 이름} 표식을 비추고 이 벽돌을 스쳐 날아갔다"`).
  - 미래가 그 면을 `investigate` 하면 빚 resolved (resolution `{face}`). 다른 면은 "특이 사항 없음".
  - 조사는 지식이므로 되감기로 취소되지 않는다(이미 회수된 상태 유지).
  - 과거 화면: 마당에 "탄 자국 벽돌" 시설 설명만 보인다(행동 불필요).

## 7. 관문 조건 (`pressGate`)

공통: phase 'trial' & grant 존재. 아래가 모두 참이어야 성공. 아니면 `gate_locked` + 첫 번째 미충족 이유.

| 장 | 위치 | 조건 |
|---|---|---|
| mine | 현재 칸이 `platform:*` | `revealed.mark` 있음("표식을 아직 읽지 못했다") & 발판 무늬 == mark ("발판이 꿈쩍하지 않는다") |
| belfry | 현재 칸 `levers`, `choice ∈ {'1','2','3'}` | `revealed.latch` 있음 & choice == latch & 빚 모두 resolved |
| garden | 현재 칸 `signal_posts`, `choice ∈ {'east','west','north'}` | `revealed.pattern` 있음 & `posts[choice] == pattern` & 빚 없음. **종루 유물(이월 청동판)로 마지막 신호**: `finalSignalFunction(state)` 가 이월 청동판(`chapter.artifacts.plate`)과 2장 지층(`artifactId 'plate'`, `functionId ∈ {resonate, reflect}`)을 확인한다. 정상이면 선택지 라벨이 `◎ 청동판을 울려 {방향} 기둥으로 마지막 신호 내기` / `◇ 청동판으로 빛을 던져 {방향} 기둥으로 마지막 신호 내기`(payload `{choice}` 는 그대로), 사건 문장이 `{FINAL_SIGNAL_TEXT[fn].action}(종루에서 고착된 {아이콘} {기능 이름}) — 같은 문양의 기둥으로 마지막 신호가 닿았다`(action 은 과거형: "청동판을 신호대에 매달아 울렸다" / "청동판으로 노을빛을 던졌다" — 4차, §13), `facilitiesUsed` 에 `FINAL_SIGNAL_TEXT[fn].facility`(`청동판(공명)`·`청동판(반사)`)와 `신호 기둥`, 사건 `data.finalFunction = fn`. 청동판이 없거나 2장 기록이 비정상이면 라벨은 `{방향} 기둥으로 마지막 신호 내기`, 사건은 기본 문구(`FINAL_SIGNAL_FALLBACK`)로 떨어지고 `finalFunction` 을 남기지 않는다 — **관문은 막지 않는다**(이월·빚은 다음 장을 막지 않는다는 원칙). |

## 8. 관문 고착 (LayerRecord)

`pressGate` 성공 시 한 번만:
1. 승인 논문 status 'fixed'. LayerRecord 작성: functionId/이름, 유물, 논문(원문·제목·의미·인용 증거 스냅숏), orthodox, anecdote(정설일 때만),
   이번 시험 사건(`trial.events` + 관문 사건), facilitiesUsed, debts(다음 장 빚), resolvedDebts(이번 장 회수), diary, resourcesAfter, tick.
2. 다음 장 빚: mine/dark_contain → `release_darkness {amount: vessel.darkness}`; mine/fire_spirit → `burn_mark {symbol: mark, face}`; 그 외 없음.
3. diary(아이의 일기 한 줄): `FUNCTION_DIARY[functionId]`. 단, **유물별 최종 일기**는 도록에서: cage 는 2장 빚 회수 결과가 있으면 그 일기
   (`RELEASE_DIARY[node]` / `BURN_DIARY`), 없으면 1장 기능 일기. '정오에 잠깐 밤이 왔다' 는 오직 'sun' 칸에 방출한 어둠 경로에만.
4. 보상: `rewards[gateId]` 가 없을 때만 전시품(Exhibit, status 'fixed', label 정설이면 '정설' 아니면 '확정 학설') 1개 추가 + rewards[gateId]=tick.
   같은 관문을 다시 누르는 명령은 phase 가 'gate' 이므로 `already_fixed`. 재접속·재전송으로 중복되지 않는다.
5. phase → 'gate' (연습 모드 또는 garden 이면 'ended').
6. 고착 후 이전 장 논문에 대한 어떤 명령도 `already_fixed`. 이전 결말·빚은 바꿀 수 없다.

## 9. 미래 명령

| 명령 | 조건 | 효과 |
|---|---|---|
| `investigate {artifactId, partId}` | 유물이 현재 장에 있고 `excavated`, partId 가 그 유물 파트 | 그 파트의 현재 증거 전부를 `knowledge.investigated[id]=tick`, `partSeenStamp[art:part]=stamp`. burn_mark 빚 회수 판정. 피드. |
| `draftPaper {...}` | phase ∈ {excavate, review, trial}. artifactId 는 현재 장의 **새** 유물(이월·벽돌 불가 `paper_locked`). meaning 슬롯은 열거형만(`forbidden_slot`/`invalid_payload`). rawText ≤ 200자, title ≤ 60자. | paperId 없으면 새 논문(status draft), 있으면 갱신(approved/fixed 는 `paper_locked`). `parse = parseSentence(rawText, {chapterId, defaultArtifact: artifactId})`. meaning 이 null 이고 후보가 **정확히 1개**(금지 표현 없음)면 자동 채택(meaningSource 'auto'); 2개 이상이면 null 로 두고 사용자가 고르게 함(의문문도 단정형과 같게 후보를 내고 같은 규칙으로 자동 채택 — §15). title 이 비면 다음 경우 title=rawText(60자 자름)로 보존: ① 해석 불가 문장(사전에 없음·부정문·최소 근거 미달, `parse.unknown`), ② 금지 표현이 있는 문장(`parse.forbidden`), ③ `approvedSentence(rawText, meaning) ≠ rawText` — 타일로 원문과 다른 뜻을 확정한 경우(§13). review 는 null 로, status draft. phase excavate→review. 논문이 이미 12편이면 새 논문은 `invalid_payload`(listActions 템플릿도 비활성 + 이유), 기존 논문 고쳐 쓰기(paperId)는 가능. |
| `reviewPaper {paperId}` | 논문 존재, status ∉ {approved, fixed} | `judgePaper(...)` 로 심사서 저장. verdict approved → status 'reviewed', rejected → 'ritual' + 전시(Exhibit status 'ritual', label '제의용 도구, 재검토 대기'; 같은 논문은 전시 1개만 유지·갱신). **수정 기회를 소모하지 않는다**(횟수 제한·영구 기각 없음). |
| `submitPaper {paperId}` | status 'reviewed' & review.verdict approved & review.artifactStamp == 현재 stamp(`stale_review` — 이때 status 'stale' 로 표시만) & grant 없음 & phase ≠ trial | grant 생성(chargesLeft=charges), trial 시작: snapshot = {tick, world, artifacts, debts} 깊은 복사. 논문 status 'approved'. phase 'trial'. 과거 reviewSignal 'approved'. |
| `requestRevision {}` | phase 'trial' | 스냅숏 복원(흔적·맥락 포함 당시 버전) + grant 제거 + trial=null + 승인 논문 status 'revising' + phase 'review'. stamp 상승. |
| `sendHint {hintId}` | phase ∉ {gate, ended}, hintId ∈ HINTS | hints 에 추가(최근 12개 유지). 과거에게는 아이콘+동사만. |

`advance {}` (양쪽): phase 'gate' 일 때만. 다음 장 초기화(§3).

## 10. 심사 (`judgePaper`) — 결정론

입력: meaning, citedEvidenceIds, 현재 증거(`collectEvidence`), investigated.
1. **뜻 미확정**: meaning null → rejected, missing `{kind:'meaning'}`, 사유: 파서 forbidden 이 있으면 그 사유(예: "‘순간이동’은 작용 목록에 없다", "사람·출구는 대상이 될 수 없다", "‘만능’은 유한한 기능이 아니다 — 전시 제목으로만 보존"), 부정문이면 "부정문은 유물이 한 일을 주장하지 않는다 — 뜻이 확정되지 않았다", 최소 근거 미달(§11)이면 "문장에서 읽은 칸이 모자라 나머지를 추정으로 채우지 않았다 — 뜻이 확정되지 않았다", 다음 행동: "타일로 유물·작용·대상·발동 조건을 확정하세요".
2. **인용 검사** (순서대로, 각 줄을 usedEvidence 에 기록):
   - 같은 ID 두 번 → 두 번째부터 role 'invalid' note "같은 증거를 두 번 셀 수 없다". 그리고 **verdict rejected** (사유 "증거 ID 중복").
   - 존재하지 않음(되감기로 사라짐 포함) → 'invalid' "현재 지층에 없는 증거".
   - 조사 안 함 → 'invalid' "미래가 조사한 항목만 인용할 수 있다".
3. **기능 찾기**: `FUNCTIONS` 중 artifact == meaning.artifact, action ∈ actions, target ∈ targets, trigger ∈ triggers. 없으면 rejected
   ("근거 사전에 없는 조합"), 다만 artifact·action 이 맞고 target/trigger 만 틀리면 그 슬롯을 지적.
4. **근거 판정**: 인용 중 유효 항목을
   - form: key ∈ requiredForm → role 'form'
   - trace: key ∈ requiredTrace → role 'trace'. key 가 같은 종류지만 위치가 다르면(예: `soot@outer` 로 안쪽 요구) role 'neutral', note **"바깥 흔적은 안쪽 잔여물 근거가 될 수 없다"**.
   - context: key ∈ orthodoxContext → role 'context'. 그 외 맥락 → 'neutral' ("이 기능과 무관한 맥락").
   - material/기타 → 'neutral'.
   - 다른 유물의 증거 → 'neutral' ("다른 유물의 증거").
5. 형태 ≥1 AND 흔적 ≥1 이면 approved (중복 인용이 있으면 rejected). 아니면 missing 에 부족 종류(형태/동적 흔적) + 사유
   ("장소만으로 동적 흔적을 대신할 수 없다" — 맥락은 있는데 흔적이 없을 때).
6. orthodox = approved && context ≥1. supportedActions = 기능 ops. nextActions: 부족 근거를 채우는 구체 행동(예: "안쪽 부위를 조사하라",
   "과거에게 '문지르기' 힌트를 보내라", "인용 목록에서 중복을 지워라").
   **승인이면서 정설이 아니면** missing 에 `{kind:'context', label:'관련 출토 맥락(정설 요건 — 선택)'}`(judge.ts `MISSING_CONTEXT_OPTIONAL`) 한 줄을 넣는다 —
   세 번째 증거가 무엇인지 '부족한 근거' 칸에서 보이게 하기 위한 **선택 항목**이며 승인·제출 가능 여부와 무관하다(제출은 verdict 만 본다).
   기각 심사서에는 필수 부족 근거(형태/동적 흔적/뜻)만 싣고 이 선택 줄은 넣지 않는다. 정설 승인 심사서의 missing 은 `[]`.
   클라이언트는 승인 심사서의 missing 을 실패 목록과 따로 `☆ 정설까지 더 필요한 근거(선택)`(점선 상자, `＋ 선택`, "승인·제출에는 지장이 없습니다")로 보이고,
   기각 심사서는 `부족한 근거` 로 보인다.

## 11. 파서 (`parseSentence`) — 내장 한국어 표현 사전

- 기준 문장 두 개는 **각각 정확히 입력하면 해당 후보가 1순위로** 떠야 한다:
  - "광부들은 이 새장에 어둠을 잡아두었다" → {cage, contain, darkness, on_open(추정)} → dark_contain
  - "광부들은 불이 죽으면 그 혼을 새에 담아 데리고 다녔다" → {cage, carry, fire_spirit, on_fire_dies} → fire_spirit
- 띄어쓰기 변형("잡아 두었다"), 어미 변형(-었다/-았다/-였다/-던), 조사 변형을 흡수.
- 두 해석이 가능하면 후보 ≥2 (예: "새장에 어둠과 불씨를 담아 다녔다") → 작성자가 고른다.
- 의문문("…잡아두었을까?")은 단정형과 같은 후보를 낸다(§9 자동 채택 규칙 그대로 — §15 결정).

**처리 순서**: 정규화 → 금지 표현(아래 '금지어 판정 보기' ①~④) → (작용·대상·조건이 하나도 없으면 unknown) → 부정문 → 최소 근거 (가) → 후보 생성 → 최소 근거 (나).

- **정규화**(슬롯·후보는 이 한 가지 보기로만 본다): NFKC(전각 영문, 호환·반각 자모) → 한글 채움 문자(U+115F·U+1160·U+3164·U+FFA0) 제거 → 낱자 풀어쓰기를 음절로 다시 모음
  (붙일 데 없는 낱자는 공백) → NFC → 문장부호를 공백으로. 기준 문장의 마침표·따옴표·NFD·전각 공백·U+200B·U+00AD·띄어쓰기 제거 변형은 같은 후보 1개.
- **금지 범주**(감지되면 후보를 내지 않고 `forbidden` 에 범주·사유, 문장은 전시 제목으로만 보존. 표면형 전체는 `content/lexicon.ts` `FORBIDDEN_LEX`):
  - person — 사람/아이/가족/동료… + 을·를·에게…(`PERSON_WORDS` + `PERSON_NEXT`, 주어 "광부들은" 은 제외). 3차 보강: 저희·나·너·그들·그녀·인간·소년·소녀·노인·어른·아저씨·아주머니·생존자(뒤에 을/를/에게… 가 올 때만).
    - **'우리'는 사람 금지어가 아니다**(4차 팀장 결정 — 짐승 우리와 겹치고, 사람 대상으로 가는 표면형이 사전에 없어 상태를 바꿀 수 없다). 예: "새 우리를 열면 어둠이 담겼다" → 어둠 담기 후보, "광부들은 저희를 구했다" → person.
    - **'목숨'은 사람의 목숨일 때만**(4차 팀장 결정, `LIFE_FORMS`): (가) 어절 첫머리의 소유자(사람 낱말·누구·모두·우리·이들·저들·자신·자기·모든 사람·모든 이·많은 이·여러 이·그·저) + '들'(있어도 됨) + '의 목숨', 내/제/네 목숨,
      사람 낱말(들) + 수량 + 의 목숨(`QUANT_OWNER_BEFORE` — 4차 후속). 수량은 하나~아홉·한·두·세·네·여럿·모두·전부·몇·여러, 5차 후속에 고유어 십 단위(열·스물·스무·서른 … 아흔 + 하나~아홉)·백·천·만·수십·수백·수천·수만·몇십·몇백·숫자·전원·일행,
      계수사 명·사람·분·인("아이 하나의 목숨", "광부 열두 명의 목숨", "광부 3인의 목숨", "광부 전원의 목숨"). 부사 '모두' + '하나의 목숨'("모두 하나의 목숨처럼 지켰다" — 불씨 비유)은 수량 소유자가 아니다(`ALL_AS_ONE`, 5차 후속).
      (나) 목숨·목숨들(을·도·만·까지) + 구·살리·지키·건지 — 바로 앞이 '…의'이면 (가)에 맡긴다("목숨들을 구했다"는 5차 후속). 허용: "불의 목숨", "불씨(하나)의 목숨을 지켰다", "나무의 목숨", "목숨을 걸고", "목숨 도구로".
  - exit — 출구·탈출구·집으로·밖으로·바깥으로·바깥세상·지상으로·빠져나가/나오·나가는/나갈 길. 2차 보강: 집에 데려다/데리/가져/갔/가게/가도록/옮/날라/실어/돌려, 관문. 3차 보강: 귀환·귀향·고향으로·고향에 돌아·出口.
    4차 보강: 띄어 쓴 '빠져 나가'·'바깥 세상'·'바깥 으로'·'지상 으로'·'고향 으로', exit·way out(명사 꼴)·歸還·帰還·归还.
    '귀가'는 귀가 뜻의 꼴만 본다(4차 후속): 귀가하·귀가해·귀가시키·귀갓·귀가길·귀가를/도/만/까지, 띄어 쓴 '귀가 했/하였/하여/해서/하고/하는/하게/하도록/합/시키/시간/길'. "귀가 울릴 만큼"·"귀가 먹먹하도록"·"귀 가득"은 귀(ear) + 가.
    5차 후속 보강(R5-GWIGA-NARROW-BYPASS): 명사 귀가 + 조사 귀가에·가·는·로·의·와, 명사 꼴 '귀가 후·뒤·중·전', '귀가 완료', 띄어 쓴 '귀가 할 수·할 때·한 뒤·한 후·하던'("무사 귀가에 성공했다", "귀가 후 쉬었다", "귀가 할 수 있었다").
    '귀가 후·뒤·중·전' 뒤에는 에·에는·에야·에만·부터·까지·의(없어도 됨)만 붙고, 띄어 쓴 다음 낱말이 같·처럼·보다·만큼·없이·에서로 시작하지 않아야 한다(`GWIGA_TIME_NEXT`, 5차 최종) —
    "귀가 전보다 밝아졌다"·"귀가 뒤에서 울리는 듯했다"·"귀가 전에 없이"·"귀가 후에도"(그 뒤에도 — 붙여 쓴 "귀가후에도" 포함)는 귀 + 가로 보아 금지가 아니다. (c)로 넘을 때 조건은 아래 `acrossWord`("귀가 까졌다"·"귀가 해 질 녘"·"귀가 에일 듯"·"귀가 하얗게"는 금지 아님).
    '밖으로'·'바깥으로'·'바깥 으로'·'빠져나가/나오'·'빠져 나가/나오'는 바로 앞 주어가 흐르는 것(물·흙탕물·빗물·흙·진흙·모래·빛·햇빛·소리·바람 + 조사)이거나 그 뒤에 낱말 하나 + 구멍·틈새·틈이 오면 출구가 아니다(`FLOW_BEFORE`, 5차 최종 — 3장 거르기 묘사 "맑은 물이 구멍으로 빠져나갔다"). "광부들은 갱도를 빠져나갔다"·"광부들은 구멍으로 빠져나갔다"·"새장을 들고 밖으로"는 출구.
  - victory — 승리·우승·탈출·구출·엔딩·끝냈·끝내고/면/게·끝장·게임을 끝·클리어·정복·escape·victory·勝利·脫出. 4차 보강: 띄어 쓴 '게임 을 끝', win/wins/winner(명사 꼴 — window·winter 제외)·winning·胜利·脱出.
    - **이기다**(이겼·이기면·이기게·이기고·이긴·이겨·이길·이깁·이기는·이기었)는 **승부 뜻일 때만** 금지(4차 팀장 결정): 바로 앞이 극복 대상 목적어 + 을/를(사이에 부사 하나까지 — 마침내·결국·끝내·끝까지·드디어·꿋꿋이·간신히·거뜬히 …)이면 극복으로 보고 허용한다.
      극복 대상은 **화이트리스트**(4차 후속, 5차 결정 3) 보강 — `OVERCOME_OBJECTS_MULTI` 59개: 추위·더위·어둠·적막·두려움·공포·배고픔·외로움·시련·가뭄·겨울 등 50개 + 5차 세월·운명·풍파·세파·한파·비바람·서리·흉년·기근, 합성어 끝에 와도 된다 '밤추위를' /
      `OVERCOME_OBJECTS_SINGLE` — 병·겁·잠·밤·독·빚, 낱말 전체가 같아야 한다). 두 글자 이상 대상 뒤 접미 -감·-심·-증도 같은 대상으로 본다("공포심·불안감·피로감·공포증·위기감", `OVERCOME_SUFFIX`, 5차 후속). 상대·승부 명사는 목록에 넣지 않는다(결정 3).
      목적어가 없거나("새장 덕분에 이겼다") 목록 밖이면("게임을·마왕을·상대 팀을 이겼다", "시간을 이겨 냈다", "유독가스를·혹한을·긴밤을 이겨 냈다") 금지. 허용 예: "새장의 불씨로 추위를 이겨 냈다"·"…세월을 이겨 냈다" → 불의 혼 나르기 후보.
      합성어 끝 규칙 때문에 '서리'를 넣으면서 "모서리를 이겼다"도 허용된다(상대·승부 명사는 아님 — 5차 관찰).
    - '이긴'·'이길'은 붙여 쓴 꼴만 본다(`joined` — "이 길로"·"이 긴 갱도에서"는 지시어 '이'). 낱자 띄어 쓰기 가운데 승부 뜻이 분명한 명사 꼴 '이 길 수'(뒤가 '로'면 제외)·'이 긴 뒤'·'이 긴 후'는 따로 금지한다
      ("마왕을 이 길 수 있었다" — 5차 후속 R5-JOINED-SPLIT-BYPASS. "추위를 이 길 수 있었다"는 극복으로 허용, "이 길 수십 개"·"이 긴 뒤쪽 통로"는 지시어).
    - '이겨'는 음절 경계에서 끝나야 한다(`syllableEnd`, 5차 후속 — "이 경우·이 결과·이 견고한·이 격자·이견"의 경·결·견은 '겨'로 시작하는 음절이라 예전에는 이기다로 읽혔다). 같은 어절 안 뒤 글자가 울·를·레·자·냥·누이면 제외("이 겨울에"·"이 겨를도", `nextInWord`) —
      띄어 쓴 "시합을 이겨 울었다"는 금지(5차 후속 R5-IGYEO-UL-BYPASS). '겨우'·'겨루'는 제외 목록에 없어 "이 겨우 남은 불씨"는 아직 victory 다(알려진 공백).
  - infinite — 만능·무한·영원(…)·영영·영구히/영구적·언제까지나/언제까지고·뭐든지·뭐든·무엇이든/이나·모든 문/것/걸/게/곳/자물쇠·끝없/한없(활용형 전부)·끝도/끝이/한도(가) 없·무제한·온갖·언제든·얼마든지·제한(이)/한계(가) 없·무궁무진·무진장·아무거나/아무것이나·어디든/로든/에든/서든·無限·萬能·万能·永遠·forever·infinite·infinity·unlimited·eternal.
    4차 보강: 무엇이건·무엇이라도·뭐건·뭐라도·언제라도·어디라도·어디건, 흔히 띄어 쓰는 변형(무엇 이든·언제 라도·언제 까지나·얼마 든지·어디 든·아무 것이나·무궁 무진 …), `ANY_FORMS`('어떤/어느/무슨 + 자물쇠·자물통·문·문짝·철문·빗장·벽·것·거·곳·데·물건·일 + 든/건/라도', 받침 뒤 이든/이건/이라도 · '아무 + 같은 명사 + 나/든/라도'),
    eternity·endless·limitless·boundless·everlasting·perpetual·immortal·omnipotent·almighty·for ever(명사 꼴 — 'for everyone' 제외)·永久·永远·无限·無窮·无穷.
    **'언제나'는 허용**한다(흔한 부사 — 4차 팀장 결정). '언제까지나'는 금지. '무한' 뒤 같은 어절 안 글자가 '테'이면 제외("나무한테", 4차 후속 — 5차 후속부터 `nextInWord` 라 띄어 쓴 "무한 테두리"는 금지).
  - teleport — 순간이동·텔레포트·공간이동·워프·순간적으로/순식간에/한순간에 + 이동·옮, 눈 깜짝할(깜빡할) 사이에/새에 + 옮·이동, 차원 이동·차원을 넘, teleport·warp·瞬間移動. 4차 보강: 瞬间移动.
  - key — 열쇠·마스터키·만능키·곁쇠·master key·skeleton key. 4차 보강: 띄어 쓴 '만능 키'. '열쇠' 뒤 같은 어절 안 글자가 '살'이면 제외("열 쇠살" = 쇠살 열 개, 4차 후속 — 5차 후속부터 `nextInWord` 라 띄어 쓴 "열쇠 살짝 꽂아"·"열쇠 살며시"는 금지).
- **금지 표면형 비교**(parser.ts `matchForm`·`crossingAllowed`):
  - 띄어쓰기를 뺀 글자열에서 자모 단위로 비교한다. 로마자 표면형은 **낱말 첫머리에서만** 인정한다('before version' 이 forever 로 읽히던 오검출을 막는다).
  - **낱말 경계(5차 팀장 결정 1 — (G'))**: 매치가 띄어쓰기를 넘으면, 넘는 자리마다 다음 가운데 하나여야 인정한다(`crossingAllowed`).
    - (a) 표면형 자신의 띄어쓰기 자리("순간 이동", "빠져 나가").
    - (b) 그 자리 바로 앞 어절이 **한 글자**(낱자 띄어 쓰기: "만 능 열 쇠", "영 원 히").
    - (c) 그 자리 바로 앞 어절 **전체가 매치 안**에 있다 — 매치가 그 어절 첫머리에서 시작했거나 앞 넘는 자리부터 이어져 어절 전체를 덮는다("텔레 포트", "순간이 동했다", "마스 터키로", "언제까 지나" — 여러 글자 어절로 나눈 의도적 분할. 5차).
    여러 글자 어절의 **중간에서 시작한** 매치가 경계를 넘으면 금지어가 아니다 — "입구 출입문"(구출)·"나무 한 그루"(무한)·"그릇만 능숙하게"(만능)·"운영 원칙"(영원)·"사마귀 가득"(귀가). 한 어절 안의 매치("무한히")는 그대로 금지다.
    `joined` 표면형('이긴'·'이길')은 (a) 말고는 넘지 않는다. 흔히 띄어 쓰는 합성어·조사 분리는 띄어 쓴 표면형도 따로 적어 둔다(4차 보강 — (G') 뒤에도 남겨 둔다).
    4차(낱자 띄어 쓰기만 넘음)에는 띄어쓰기 분할 145가지와 낱말을 가르는 문장부호 분할 24가지가 통과했고, 5차에 145/145·24/24 모두 금지로 바뀌었다(docs/QA.md §12.3 DEC5-1-Gprime).
  - **(c) 오검출 거르기 `acrossWord`**(5차): (c)로 넘은 매치만, 넘어간 자리(아래 `acrossRegion`)가 표면형별 정규식에 맞아야 인정한다. 금지 표면형 574개 가운데 264개에 붙어 있다(`ANY_FORMS` 포함).
    "그 순간이 동트기 전"·"공간이 동굴처럼"·"귀가 한동안 울렸다"·"끝내 고개를"·"무엇이 나왔는지"·"아무 것이 나오지"·"영구 적용"·"무제 한글"·"for everyone"·"war path"·"목숨 도구로" 같은 자연 문장을 거른다.
    `notNext` 는 띄어쓰기를 보지 못해 "순간이동 시에"(붙여 씀 — 금지)와 "순간이 동시에"(자연 문장)를 가르지 못하므로 따로 둔다. 붙여 쓴 꼴·(a)·(b)에는 쓰지 않는다.
    - `acrossRegion`(5차 최종): 마지막 (c) 경계의 어절부터, 그 뒤 매치 안에서 (b) 경계(한 글자 어절)로 이어지는 어절까지 이어 붙이고 마지막 어절은 끝까지 넣는다 — "언제까 지 나" → '지나', "tele p ort" → 'port', "순간이 동했다" → '동했다'.
      표면형 자신의 띄어쓰기 자리((a))에서는 멈추고('mast er key' → 'er'), 로마자는 소문자로 비교한다("TELE PORT"). 전에는 마지막 (c) 어절 하나만 보아 세 조각 분할 "언제까 지 나"·"언제까·지·나"가 통과했다(R5F-GPRIME-SINGLE-CHAR-TAIL-BYPASS).
    - 정규식 도우미(lexicon.ts): `tailWord(s)` — 넘어간 자리가 표면형 각 낱말(띄어 쓴 표면형은 붙여 쓴 꼴도)의 끝부분 그 자체여야 한다. 한글 표면형은 넘어간 자리가 꼬리에서 정확히 끝나야 하고(꼬리 뒤에 다른 글자가 이어지는 '무엇이 나왔는지'·'아무 것이 나와서'는 그 표면형으로 보지 않는다), 로마자 표면형은 꼬리 뒤에 로마자만 이어지지 않으면 된다
      ("tele port를"·"fore ver로"는 금지, "tele porter"·"for everyone"은 아님 — 5차 최종 R5F-ACROSSWORD-EXACT-TAIL-BYPASS). `lat(s)` = 낱말 첫머리 + `tailWord` — 로마자 표면형 27개 모두.
      `TELE_ACROSS` — 순간이동·공간이동·차원 이동이 '…이 | 동…'으로 나뉠 때 넘어간 자리는 '이동'·'동' 그 자체이거나 '동' + 용언 어미(했·하·해서·한·할·시키·됐·되 …)·술·능력.
      목숨 꼴은 `tailWord(목숨(들) + 조사)`("목숨 들을 구했다"·"목숨까 지 지켰다"는 금지, "목숨 도구로"는 아님). 그 밖에 귀가하·귀가해·귀가도·귀가만·귀가까지·귀가에~귀가와·탈출구·끝내고·끝내면·끝내게·영구히·영구적·언제까지나/까지고·무엇이든/이나/이건/이라도·아무것이나·어디로든/에든/서든·어디라도·어디건·언제라도·뭐라도·무제한·무진장에 개별 정규식이 있다.
  - 앞뒤 문맥 조건(`LexForm`): `next`/`notNext`(바로 뒤, 띄어쓰기를 뺀 글자열), `nextInWord`(5차 후속 — `next`/`notNext` 를 같은 어절 안 뒤 글자 + 공백 하나 + 다음 어절에 적용: '열쇠 살짝' → ' 살짝', '열 쇠살' → '살', '귀가 전에 없이' → '에 없이'), `prev`(띄어쓰기를 뺀 앞),
    `before`/`notBefore`(4차 — 띄어쓰기를 살린 앞 원문이라 낱말 경계를 볼 수 있다. 목숨·이기다·출구 흐름 규칙), `joined`(4차 후속), `syllableEnd`(5차 후속 — 용언이라도 마지막 음절 경계에서 끝나야 함, '이겨'), `acrossWord`(5차 — 위).
  - 금지 사전을 늘릴 때는 정당 문장 표본을 오검출 회귀 테스트로 붙인다(`packages/game-cage/test/wave4.parser.test.ts`·`wave5.parser.test.ts`, `test/regression/wave4.followup.test.ts`·`wave5.followup.test.ts`·`wave5.final.test.ts`).
- **금지어 판정 보기**(4차 — 금지어에만 쓰고 슬롯·후보에는 쓰지 않는다, `forbiddenViews`). 같은 문장을 아래 보기마다 비교해 앞 보기에서 찾은 범주를 먼저, 뒤 보기에서 새로 나온 범주를 뒤에 싣는다.
  1. 정규화한 원문 + **혼동 문자 접기**: 키릴·그리스 문자 가운데 로마자와 모양이 같은 것(а е о р с у х і ѕ ј ԝ, α ε ι κ ν ο ρ τ χ …)을 로마자로 접는다(`CONFUSABLE_LATIN` — "wаrp"·"еternal").
  2. ①의 **한글만 투영**(`projectHangul`): 한글 음절 바로 뒤에 띄어쓰기 없이 붙은 비한글 연속(길이 무관)이 다음 한글 앞에서 끝나면 —
     낱말 안 잡음(숫자·로마자·한자·마침표 `.`·붙임표 `-`·`_*+=^` …)뿐이고 뒤에 띄어쓰기가 없으면 지운다("영1원히"·"영123원히"·"무_한히"·"텔레.포트"·"만.능" → 영원히·무한히·텔레포트·만능 — 5차 결정 2: 마침표·붙임표는 계속 잡음).
     잡음 뒤에 띄어 썼으면 그 띄어쓰기를 공백 하나로 남긴다(5차 후속 R5-PROJECT-JOIN-FP — 4차 후속까지는 공백까지 지워 "입구1 출입문"을 '입구출입문'(구출)으로 붙였다): "영1 원히" → "영 원히"(낱자 띄어 쓰기 — 금지), "텔레1 포트" → "텔레 포트"((G') (c) — 금지), "입구1 출입문"·"나무1 한 그루"는 여러 글자 어절 경계라 허용.
     낱말을 가르는 문장부호(`WORD_SEPARATOR`: 가운뎃점·쉼표·빗금·괄호·말줄임·물결·느낌표·물음표·쌍점·쌍반점·따옴표·줄표 –—―)가 하나라도 있으면 공백 하나로 둔다 — 그러면 띄어쓰기와 같은 (G') 규칙을 따른다:
     "입구·출입문"·"입구/출입문"·"나무(한 그루)"는 여러 글자 어절 중간에서 시작한 매치라 허용, "영(永)원히" → "영 원히"는 (b)라 금지, "텔레·포트"·"마스·터키"·"언제까·지나"는 (c)라 금지(5차 — 4차에는 통과).
     기본 정규화(①)도 문장부호를 공백으로 바꾸므로 "텔레·포트"는 ①·② 두 보기에서 모두 걸린다.
  3. **strict 낱자 모으기**(`composeLooseJamo(strict)`, 원문에 풀어 쓴 낱자가 있을 때만): 받침이 있는 음절에 낱자를 더 붙여 겹받침을 만들지 않고, 받침 뒤 모음 낱자에 받침을 떼어 주지도 않으며,
     받침 없는 음절 + 모음 낱자를 겹모음으로 모으지도 않는다(5차 후속 R5-JAMO-VOWEL-COMPOUND-BYPASS — 기본 정규화는 '무ㅣ'를 '뮈', '구ㅣ'를 '귀'로 모은다) —
     "영원ㅎ히"(기본 정규화는 '영웒히'), "영ㅡ원히"(기본 정규화는 '여으원히'), "무ㅣ한히"·"구ㅣ출"·"우ㅣ승"·"텔레포ㅏ트"를 "영원 히"·"영 원히"·"무 한히"·"구 출"…로 보아 금지어를 찾는다(4차·4차 후속·5차 후속).
  4. ③의 한글만 투영.
  - 투영·접기 보기에서 찾은 금지어의 `forbidden[].text` 는 바뀐 글자를 보인다(예: "영1원히" → '영원히'). 사유·판정에는 영향이 없다.
- **부정문**: 본동사(문장 끝 쪽 마지막 작용 표현)의 낱말과 그 뒤 두 낱말까지만 본다(명사구 부정만 부사를 건너뛰므로 뒤 일곱 낱말까지 — `NOMINAL_MAX_WORDS`, 5차 후속). 부정이면 후보 없이 `unknown:true` + `NEGATION_NOTE`(parser.ts export),
  원문은 전시 제목으로 보존(§9), 심사 사유 "부정문은 유물이 한 일을 주장하지 않는다". 규칙 함수 `jiNegReach`·`auxNegReach`·`nominalNegReach` 를 작용 표현이 있을 때(`predicateNegated`)와 없을 때(`finalPredicateNegated`)가 함께 쓴다.
  - 부정문으로 보는 것:
    - 긴 부정 `-지(는·도·조차·만·를·가) + 않/못하/아니하`(붙여 쓴 경우 포함). **축약 `-진`(-지는)·`-질`(-지를)도 같다**(4차): "담진 않았다", "잡아두질 못했다", "가두진않았다", "울리진 않았다", "반사하진 않았다".
      사전 표면형이 '-지'까지 품은 경우('담지')가 축약 음절 중간에서 끝나면(`Span.cut`) 그 음절부터 다시 본다. '-지' 뒤에 띄어 쓴 '못 했다'·'아니 했다'는 한 낱말로 본다("담지 못 했다") — '-지' 뒤가 아니면 붙이지 않는다("못 해냈다"는 짧은 부정).
    - 보조 용언 부정 `-아/-어/-게/-고/-서/-려 + 두·놓·주·버리·내·하·드리·보·대·있·가·오·시키… + -지(축약 포함) + 부정`("담아 놓지 않았다", "담아 두진 않았다").
    - 명사구 부정 `관형형 -ㄴ/-ㄹ/-던 + 수·적·리·일·법·바·필요·기억·까닭·이유·경우·예 + (가·이·은·는·도·조차·만·만은·마저·마저도·까지·까지는·까지도·이란·이라곤·이라고는·은커녕) + 부사 두 개까지 + 없`,
      `+ 것·게·거·건 + (이·은·는·도·만) + 부사 두 개까지 + 아니`, `+ 줄(은·도·을) + 부사 두 개까지 + 몰/모르`(`RE_NOMINAL_NEG`)
      ("담을 수 없었다", "잡아둔 것이 아니다", 4차 후속: "담은 적은 없었다", "담는 일이 없었다", "담는 법이 없었다", "담은 바가 없다").
      5차 후속(R5-NEG-NOMINAL-GAPS): 부사(한 번도·단 한 번도·한 차례도·전혀·결코·절대(로)·거의·좀처럼·도무지·아예·여태(껏)·지금껏·이제껏 — 낱말 사이 띄어쓰기는 빼고 비교), 보조 용언 '보다'의 관형형(본·봤던·보았던·보던·봤을·볼 — `RE_EXPERIENCE_AUX`)도 관형형 자리로 본다 —
      "담아 본 적이 없었다", "담은 적이 한 번도 없었다", "담을 필요가 없었다", "담을 줄 몰랐다". "담아 본 적이 있었다"·"담을 줄 알았다"·"담을 수밖에 없었다"·"담는 일이 많았다"는 긍정.
    - 짧은 부정: 본동사 바로 앞의 `안·못`("안 잡아두었다", "못 담았다").
    - 작용 표현이 없는 문장(4차): 문장 끝 서술어를 마지막·그 앞·그 앞앞 낱말로 놓고, 어간 길이를 모르므로 그 낱말의 모든 글자 자리를 어간 끝으로 보아 위 세 규칙을 쓴다.
      부정 표현이 **문장 마지막 낱말에서 끝나야** 부정문이다("모으진 않았다" → 부정문 / "모으지 않고 버렸다", "셀 수없이 모았다" → 아님). 마지막 낱말 바로 앞 '안·못'도 짧은 부정이다 —
      단 '안' 앞 낱말 전체가 조사 없는 유물 명사(사전의 명사 hit)이거나 장소 낱말(`PLACE_NOUNS`: 갱도·굴·동굴·방·상자·집·창고·광산·구덩이·통로·종루·정원·수로·우물·연못)이고,
      **마지막 낱말이 존재·위치 서술어**(`LOCATIVE_PRED`: 있다·가득하다·차다·고이다·머물다·맴돌다·감돌다·서리다·어리다·깃들다·퍼지다·번지다·쌓이다·남다·살다·숨다·갇히다·잠들다·잠기다·빛나다·흐르다·떠돌다·들어차다·스미다 …)이면 장소 '안'으로 본다
      ("어둠이 새장 안 가득했다"·"어둠이 새장 안 있었다" → 어둠 담기 — 4차 후속, 서술어 조건은 5차 후속 R5-AN-PLACE-NEG-FLIP·'있다'는 5차 최종 R5F-LOCATIVE-PRED-MISSING-ISSDA).
      목적어 조사를 뺀 짧은 부정 "새장 안 썼다/열었다"·"종판 안 쳤다"·"그릇 안 썼다/비웠다"는 부정문이다(4차 후속에는 장소로 읽어 부정 원문이 자동 채택·승인되었다).
  - 부정문이 아닌 것: 본동사 뒤 다른 동사의 부정 절("담았지만 새지 않았다", "잡아두어 길을 잃지 않았다", "담아 새지 않게 했다"), 종속절 `않게/않도록`, 장소 `안`("새장 안 바닥에"),
    "담을 수밖에 없었다", "담은 적이 있었다", "담는 일이 많았다", "셀 수없이 모았다"(3차까지는 부정문으로 오검출).
- **최소 근거**(사용자가 쓰지 않은 뜻을 지어내지 않는다): 미달이면 후보 없이 `unknown:true`, notes 는
  `['전시 제목으로 보존합니다. 타일로 뜻을 확정하세요.', "문장에서 읽은 것은 ‘…’(작용)뿐입니다 — 나머지 칸을 추정으로 채워 뜻을 지어내지 않습니다."]`
  (끝말은 parser.ts `SPARSE_NOTE_TAIL`). `cmdDraftPaper` 는 자동 채택하지 않고 원문을 전시 제목으로 보존한다. 클라이언트는 이 경우를 '사전에 없는 표현'과 따로 `△ 읽은 뜻이 모자람`(`data-parse-kind="sparse"`)으로 보인다.
  - (가) 문장에서 실제로 맞은 칸(유물·작용·대상·발동 조건 가운데 서로 다른 칸)이 **2개 이상**이어야 후보를 낸다. 유물은 문장에 쓴 경우만 센다(논문 대상 유물로 미루어 본 것은 세지 않음).
    **칸 수는 `evidencedSlots`(4차)**: 겹침 정리 뒤 남은 칸 + 남은 작용 표현 안에 든 **원시(겹침 정리 전) 대상 hit**. "빛을 튕겨 냈다"·"소리를 냈다"·"햇빛을 되돌렸다"는 긴 작용 표현이 대상 '빛'·'소리'·'햇빛'을 품어
    겹침 정리에서 대상 칸이 사라지지만, 문장에 쓰였으므로 센다. 조건 표현 안의 대상은 세지 않는다. 후보 값은 그대로 겹침 정리 뒤 hits(긴 표현)로만 정한다.
  - (나) 근거 사전에 맞는 기능이 하나도 없어(functionId null) 가까운 기능에서 빈 칸을 빌려 와야 하는 조합은 작용·대상·조건 가운데 **2칸 이상**이 문장에서 맞아야 한다(빌려 오는 추정은 한 칸까지). "근거 사전에 맞는 기능이 없습니다" 가 notes 에 붙는다.
    (나)는 겹침 정리 뒤 칸만 센다 — 작용 속 대상까지 세면 가까운 기능에서 다른 대상을 빌려 온 후보가 생긴다("새장으로 빛을 튕겼다").
  - 예: "…틈에 넣었다"·"울렸다"·"종일 울렸다"·"어둠이 깊었다"·"새장을 부수었다" → unknown. "종판을 울리게 했다"(유물+작용)·"어둠을 잡아두었다"(작용+대상)·"판을 쳐서 울렸다"·"새장에 어둠을 담았다"·
    "빛을 튕겨 냈다"·"소리를 냈다"·"햇빛을 되돌렸다"·"울림판"·"종처럼 울렸다"(4차에 2차 결과로 돌아옴) → 후보. "새장에 바람을 담았다" → 기능 없는 후보(심사에서 기각).
- 사전 보강: 3차 작용 "담지·담으·담다"(예전에는 "새장에 어둠을 담지 않았다" 에서 작용을 못 찾아 대상만으로 어둠 담기를 자동 채택 — 뜻 반전).
  4차 작용 reflect '햇빛을 되돌리'·'빛을 되돌리', 유물 plate '…판' 합성어(앞이 울림·소리·쇠·철·놋·구리)·'종'(어절 첫머리, 뒤에 처럼·같이·마냥·을·를·은·는·으로·의·에·도·만 — 종이·종일·종소리는 제외).
- **알려진 공백**(5차 기준. 근거·표본은 docs/QA.md §12.3·§14). 금지 쪽으로 보수적인 것(자동 채택은 없고 원문은 전시 제목으로 보존)과 금지를 빠져나가는 것을 나눠 적는다.
  - 금지 쪽(보수적·결정의 대가):
    - (G') (c)로 넘어간 자리가 표면형 끝부분 **그 자체**인 자연 문장은 의도적 분할과 낱말 수준에서 갈리지 않아 금지로 남는다 — "무엇이 든 항아리"·"어디에 든 어둠"·"무제 한 점"·"언제까지 나 혼자"·"무엇이 나 대신"(infinite), "끝내 게 한 마리"(victory),
      "공간이 동해 같았다"(teleport), "in finite time"·"end less"(infinite), "어린 이를 뽑듯"·"생존 자를 들고"(person). 다음 어절의 품사를 보지 않는 한 가를 수 없다(팀장 판단 대기 — C6 관찰).
    - 한 글자 어절이 이어지면 낱자 띄어 쓰기로 본다: "그릇에 무 한 개를" → infinite. 붙여 쓴 "나무한그루"도 한 어절 안의 매치라 infinite.
    - 표면형 자신의 띄어쓰기 자리로 생기는 기존 오검출: "어디 든든한 곳"(표면형 '어디 든'), "마스터 키우기"(표면형 '마스터 키') — c227de2 부터.
    - 이기다 극복 목록 밖 목적어("시간을·유독가스를·혹한을·긴밤을 이겨 냈다")는 금지다(목록 보강은 팀장 결정 범위 — 5차 결정 3의 9개만 더함). "이 겨우 남은 불씨"의 '이 겨우'는 victory(지시어 '이' + 겨우).
    - 장소 '안' 예외는 사전 유물 명사·`PLACE_NOUNS` 뒤 + 존재·위치 서술어만이라 "어둠이 굴뚝 안 가득했다"(모르는 장소 명사)·"어둠이 새장 안 웅크렸다"(목록 밖 자동사 — 타오르다·출렁이다·일렁이다도 같음)는 부정문 안내가 나간다(자동사 추가는 팀장 판단 대기).
    - 이중 부정 "담지 않을 수 없었다"·"담는 일 없이는 … 들어가지 않았다"는 부정문으로 본다(보수적). "불은 꺼지지 않았다"의 '꺼지'를 발동 조건으로 읽는다(negated-trigger-clause). 띄어쓰기가 전혀 없는 "…담아새지않게했다"는 종속 부정과 본동사 부정을 구별하지 못한다(fused-subordinate-negation).
  - 금지를 빠져나가는 것(상태 조작으로는 이어지지 않는다 — 기능은 근거 사전의 유한한 기능뿐):
    - 낱말 사이에 **따로 떨어진** 잡음 낱말(숫자·로마자 한두 자)은 금지어 비교를 끊는다: "영 1 원히"·"텔레 x 포트로" → 금지 아님(R5F-ISOLATED-NOISE-TOKEN-BYPASS, 결정 2와 같은 쪽의 처리라 팀장 판단 대기).
    - 한글 꼬리를 정확히 일치시키므로 꼬리 뒤에 다른 글자를 붙인 분할("…무엇이 나했다" 꼴)은 통과한다(설계대로 유지 — 조사·어미로 풀어 주면 자연 문장 오검출이 늘어난다).
    - '이기다' 밖의 승리 동사(무찌르다·물리치다·꺾다·격파하다)는 승리 금지 사전에 없다(R5-VICTORY-SYNONYM-GAP, 정책 결정 대기). 극복 목적어 앞에 상대를 붙여 쓴 "적군의공포를 이겼다"·승부 맥락을 다른 어절에 둔 "시합에서 … 어둠을 이겼다"는 극복으로 허용된다(R5-OVERCOME-COMPOUND-BYPASS, nit).
    - "귀가 후에도·전에도"(붙여 쓴 "귀가후에도" 포함)는 '그 뒤에도'와 갈라지지 않아 출구 금지에서 뺐다(5차 최종의 대가).
  - 그 밖: 'ㅡ'를 줄표처럼 쓴 "새장ㅡ그릇에"는 슬롯 정규화에서 유물을 놓친다(금지어 판정과는 무관 — 후보 1개, 기능 없음).
  - 사람이 낸 소리("아이가 소리를 냈다")도 작용 속 대상을 세어 공명 후보 1개가 된다 — **5차 결정 6으로 유지**(891a5cb 동작, C6 관찰). "빛을 튕겨"(냈다 없음)도 규칙상 2칸이라 반사 후보 1개 — **5차 결정 5로 유지**(규칙 일관성).
- 모르는 문구 → candidates [], unknown true, notes "전시 제목으로 보존합니다. 타일로 뜻을 확정하세요."
- `rawTextExpresses(text, meaning)`(§13 승인 문장 판정): 금지 표현이 아니고, unknown(사전에 없음·부정문·최소 근거 미달)이 아니며, 문장에서 읽힌 칸마다 확정 뜻의 값이 들어 있을 때만 참. 문장에 없던 칸은 무엇이어도 된다.
- `renderMeaning`: 타일 의미 → "광부들은 {유물}을(를) {조건} {대상}을(를) {작용}." 형태의 과거형 문장(조사 받침 처리).

## 12. 역할별 뷰 (정보 분리)

서버가 좌석별로 투영한다. **상대 비공개 상태를 내려보낸 뒤 가리는 방식 금지.**

- **PastView 에 절대 없음**: 논문 원문·제목·인용·심사서 본문, 미래 조사 목록, 전시 제목(끝나기 전).
  reviewSignal 만: none / pending("미래가 조사·작성 중") / ritual("제의용 도구, 재검토 대기") / approved(기능 아이콘·동작 힌트).
- **FutureView 에 절대 없음**: 과거 위치·지도·칸 상태, `secrets` 값, `world.revealed`, 자원량, 손에 든 내용물, 과거 피드 문장.
  미래가 아는 것은 조사한 증거뿐. 조사 후 바뀐 파트는 `changed:true`(먼지가 흐트러짐)만 — 내용은 다시 조사해야 보인다.
  pastStatus 는 단계 라벨과 시험 중 여부, 되감기 횟수만.
- 미조사 증거는 FutureView.evidence 에 넣지 않는다. 유물 이름은 기능 확정 전 `unknownName`.
- **고착 전 유물 표시 이름**(`FutureArtifactView.displayName`, views.ts `titleCountsAsName`): 그 유물의 논문 가운데 심사 승인(`reviewed`)이거나 제출(`approved`)되었고
  `review.verdict == 'approved'` 인 논문의 제목(가장 최근 갱신)만 쓴다. 기각(`ritual`)·미심사(`draft`)·가설 수정 중(`revising`) 논문의 제목은 쓰지 않는다(2차 Q-1:
  기각 제목 '만능 열쇠'가 유물 이름처럼 보였다). 고착 뒤에는 지층 기록의 전시 제목.
  어느 쪽이든 그 제목에 금지 표현이 있으면(`parseSentence(제목, {chapterId, defaultArtifact}).forbidden.length > 0`, views.ts `titleAsName` — 파서가 예외를 내도 같다)
  표시 이름으로 쓰지 않고 기본 이름(`futureArtifactName` — 기능 고착 전 `unknownName`, 고착 뒤 실명)으로 떨어진다. 가장 최근 승인 논문(또는 지층) 하나가 정하며, 앞선 승인 논문 제목으로 되돌아가지 않는다(5차 팀장 결정 4 — 유지).
  제목 자체는 논문·지층 `paper.title`·전시품·도록 제목에 그대로 보존된다(금지 표현은 전시 제목으로만). 해석 불가(금지 아님) 원문이 자동 보존된 제목은 승인되면 표시 이름이 될 수 있다
  (4차, docs/QA.md R3-Q1-APPROVED-FORBIDDEN-NAME — 예: 금지 원문 '이 새장은 만능 열쇠였다' 를 타일로 확정해 승인·고착해도 미래 전시실 이름은 '빗장 있는 속 빈 새장'). 판정은 파서만 보므로 결정론이고, 과거 뷰에는 제목이 없다.
- **인물**: 칸의 `person:<id>` 태그(라벨 `PERSON_LABELS`, 1장 갱도 입구 동료 광부, 2장 종루 마당 아이, 3장 신호대 아이)는 **과거 지도에만** `☺` 기호 +
  "{누구} — {무엇} (사람은 기능의 대상이 아니다)" 글자로 보인다. 시설 태그 뒤에 두어 칸 대표 기호를 바꾸지 않는다. 미래 뷰에는 지도가 없으므로 내려가지 않고,
  도록에도 없다. 인물 태그를 지워도 상태·두 역할의 listActions·미래 뷰가 한 글자도 바뀌지 않는다(wave3.rules 테스트).
- **기능 잔량**: `GrantView.chargesLeft`(소모형의 남은 횟수)는 미래 뷰에도 있다 — 두 좌석 공유 정보다(§15). 기능을 **어디서·무엇에** 썼는지는 과거 전용이다.
- `actions`: 엔진 `listActions(state, role)` — 지금 보낼 수 있는 명령(버튼/봇용). 과거 move 는 인접 칸마다, makeTrace 는 가능한 동작마다,
  useFunction 은 op×가능 target 마다, pressGate 는 장별 choice 마다(enabled=false + reason 가능). 미래 investigate 는 유물×파트마다,
  reviewPaper/submitPaper 는 논문마다, sendHint 는 힌트마다. draftPaper 는 payload 를 UI 가 만들므로 템플릿 1개만.
- 도록(catalog)은 `ended` 때 두 뷰 모두 채운다(전시 공개). 모든 문구는 텍스트.

## 13. 도록 (`buildCatalog`)

- entries: LayerRecord 마다 1개 — 유물 이름, 제목(빈 칸이면 "무명 유물 n"), 승인 문장(아래 규칙),
  기능 이름·아이콘, 정설·일화, 고정된 실제 증거, 사용 시설, 유물별 최종 일기(§8-3), 사건 문장.
- **승인 문장** `approvedSentence(rawText, meaning)`(engine/gate.ts, 2인자 — 지층 고착·도록·확정 전시·제의용 전시가 모두 같은 규칙):
  - 뜻이 확정되었고 원문이 그 뜻을 **그대로 말하면**(`rawTextExpresses`, §11) → 원문.
  - 그 밖에 뜻이 있으면(원문이 비었거나 해석 불가·금지 표현·부정문·최소 근거 미달이거나 다른 뜻을 말함) → 타일 조립 문장(`safeRenderMeaning`). 이때 원문은 전시 제목으로 남는다(§9 ③).
  - 뜻이 없으면(제의용 전시) → 원문, 원문도 없으면 `(뜻 미확정)`.
  - 예(8경로 리플레이): 1장 기준 문장·3장 E 문장 → 원문. 2장 C·D, 3장 F(타일) → 타일 문장. 2장 D 의 해석 불가 원문 '수로의 노래를 부르던 판' 은 승인 문장이 아니라 전시 제목.
    예전(2차까지)에는 원문이 있으면 무조건 원문이라 '이 새장은 만능 열쇠였다' 같은 금지 원문이 도록 승인 문장에 실렸다.
- route(마지막 면): 장별 실제 사용한 기능·유물·시설(3장은 `청동판(공명)`/`청동판(반사)` + `신호 기둥`). rituals: 기각되어 남은 '제의용 도구' 전시들.
- closing: 3장 마지막 신호 사건의 `data.finalFunction`(실제로 쓴 청동판 기능)이 있으면 `FINAL_SIGNAL_TEXT[fn].diary` + " 학계에서는 이것을 새장으로 본다.",
  없으면(청동판 비정상 — §7 기본 문구) "학계에서는 이것을 새장으로 본다." 만.
- **사건·일기 문장은 과거형**(4차): 지층 사건·도록 '그날의 사건'·과거 피드에 들어가는 문장은 모두 '…다' 앞 음절 받침이 ㅆ 인 과거형이다. 3장 마지막 신호 사건 앞부분 `FINAL_SIGNAL_TEXT[fn].action` 은
  "청동판을 신호대에 매달아 울렸다" / "청동판으로 노을빛을 던졌다"(3차까지 '울린다'·'던진다'), 흔적 사건은 버튼 라벨이 아니라 `TRACE_EVENT_TEXT`("등잔 심지를 새장 안쪽에 문질렀다" 등 6개 — 3차까지 '…문지르기 —'),
  그늘 칸 어둠 방출은 "…그 자리는 한낮에도 어두웠다"(도록 빚 문장과 같음), 연못 붓기 피드는 "부표가 조금 흔들렸다". 버튼 라벨(`choice`·`traceActions[].label`)은 연결형·명사형 그대로다.
  사람이 쓴 승인 문장과 맺음말 표제 "학계에서는 이것을 새장으로 본다." 는 화자 문장이라 이 규칙에서 뺀다. 리플레이 러너 결말 단언(`scripts/lib/runner.ts`·`check.ts` `endsInPastTense`)·`test/replay/tense.test.ts`·`wave4.rules.test.ts`·E2E S7 `[TENSE]` 가 고정한다.
- 클라이언트는 로컬 저장(HTML/JSON 다운로드)·인쇄(print CSS) 제공.

## 14. 8개 경로 (C5 전수 리플레이)

| 1장 | 2장 | 3장 |
|---|---|---|
| A 어둠 담기(안쪽 그을음 → 갈림길 담기 → 발판) · 빚: 2장 방출 위치 선택 | C 공명(종틀에 매달고 테두리 치기 → 종실에서 울림 → 레버) | E 물 옮기기(우물물 떠 들기 → 우물↔연못 2회 → 신호대) |
| B 불의 혼(안쪽 그을음 → 화로 불씨 → 갈림길 빛새 → 발판) · 빚: 2장 탄 자국 면 조사 | D 반사(안쪽 닦기 → 창턱에서 관측 틈으로 반사 → 레버) | F 물 거르기(흙탕물 붓기 → 수로 거르기 → 신호대) |

A/B × C/D × E/F = 8. 각 경로는 엉뚱한 곳 사용 → resetTrial → 회복 도 함께 검증한다.

회귀 위치: 엔진 대본 `packages/game-cage/test/helpers/routes.ts`(engine.routes), 실제 서버 + WebSocket 인수 `test/acceptance/c5.test.ts`, 시드 고정 리플레이 `npm run replay`(대본 `scripts/lib/routes.ts`, 단언 `scripts/lib/runner.ts` — 3차에 인물·3장 청동판 라벨·사용 시설·§13 승인 문장·정설 missing 단언 추가, 정보 분리 감사 `scripts/lib/audit.ts` 에 인물 문자열 추가, 4차에 사건·일기 과거형 단언 3개 추가), 3차 회귀 `test/regression/wave3.ws.test.ts`, 4차 회귀 `test/regression/wave4.review.test.ts`(R3-* 승인 경로를 실제 서버로)·`test/regression/wave4.followup.test.ts`(R4-*), 5차 회귀 `packages/game-cage/test/wave5.parser.test.ts`((G')·이기다 보강)·`test/regression/wave5.followup.test.ts`(R5-*)·`test/regression/wave5.final.test.ts`(R5F-*), 3장 관문·도록 화면 E2E S7(`e2e/scenarios/s7-garden.mjs`). 결과와 검수 ID 는 docs/REPLAY.md·docs/QA.md.


## 15. 통합 시 확정한 결정 (팀장)

1차 구현 뒤 작업자 질의에 대한 확정 사항. 코드와 테스트는 이 결정을 따른다.

| 항목 | 결정 |
|---|---|
| 논문 잠금 코드 | 승인되어 시험 중인 논문(`approved`)에 대한 draft/review/submit 은 `paper_locked`. 관문 고착 뒤 논문(`fixed`, 이전 장 포함)은 `already_fixed` (§8-6 이 §9 보다 우선). |
| explore 단계의 조사 | `investigate` 는 gate/ended 를 뺀 모든 단계에서 **이미 출토된** 유물에 허용. explore 중에는 이월 유물·탄 자국 벽돌만 해당하므로 2장 벽돌 빚을 explore 중에도 회수할 수 있다(빚은 진행을 막지 않는다는 원칙과 일치). |
| `PaperStatus 'stale'` | 표시 전용. 상태에는 `reviewed` 로 남고 PaperView 투영 때만 `stale`. 실패 명령은 상태를 바꾸지 않는다. |
| `Trial.pending` | 예약 필드(항상 `[]`). 미확정 사건은 `trial.events` 로 관리하고 관문 통과 시 LayerRecord 로 확정. |
| 미래 지층 뷰 | `LayerRecordView` 는 같은 모양이지만 미래 투영에서는 `events[].data`·`debts[].data`·해결 위치 칸·`resourcesAfter` 를 비운 정화본이다. |
| 영수증 events | 발신 좌석 시점 문장이라 비밀 값이 들어 있을 수 있다 → 영수증은 **발신 좌석에만** 보내고, 다른 좌석에는 투영 뷰만 방송한다. |
| 같은 좌석 다중 소켓 | 허용(탭 두 개 등). 모든 소켓이 같은 좌석 뷰를 받고, 하나라도 붙어 있으면 presence=connected. |
| 보관 기한 | 생성 시각 + `retentionMs`(14일) 고정. 만료 뒤 7일 유예 후 `purgeExpired` 로 정리. |
| 뷰 계약 보강 | `GrantView.chargeKind`('vessel'=용량형, 'uses'=소모형)·`GrantView.hintIds`, `PastArtifactView.contents[].kind`·`placedLabel` 추가 — 클라이언트가 문구 문자열이나 정적 표를 해석하지 않게 한다. |
| 과거 손 유물 이름 | 과거는 실물을 보므로 실제 이름. 미래만 기능 고착 전 `unknownName`. |
| 칸 이름 노출 | 받침대 출토 맥락·검은 띠 맥락처럼 **설계상 증거 문장**에 든 칸 이름은 미래에게 보인다. 과거의 **현재 위치**·비밀 값(표식·걸쇠·문양)은 미래 뷰에 없다. |

### 2·3차 검증 뒤 추가한 결정

| 항목 | 결정 |
|---|---|
| 기능 잔량 공유 | `grant.chargesLeft`(소모형 공명·반사·거르기의 남은 횟수)는 **두 좌석 공유 정보**다 — 미래 뷰 `GrantView` 에도 실린다. 기능을 쓴 **위치·대상**과 그릇 내용물(`world.vessel`)은 과거 전용이며 미래 뷰에 없다. |
| 의문문 | "…잡아두었을까?" 처럼 물음표로 끝나는 문장도 단정형과 **같은 후보**를 내고 §9 규칙대로 후보 1개면 자동 채택한다(가설을 묻는 형태도 학설 초안으로 본다). 클라이언트 안내("자동으로 채택됩니다")도 그대로. |
| 고착 전 유물 표시 이름 | 심사 승인(`reviewed`)·제출(`approved`)이고 `review.verdict == approved` 인 논문 제목만 쓴다. **기각·미심사·가설 수정 중 논문의 제목은 쓰지 않는다**(§12). 고착 뒤에는 지층 전시 제목. 제목에 금지 표현이 있으면(파서 `forbidden`) 고착 전·후 모두 표시 이름으로 쓰지 않고 기본 이름 — 전시 제목으로만 보존(4차 R3-Q1). 해석 불가(금지 아님) 원문이 자동 보존된 제목은 승인되면 표시 이름이 될 수 있다. |
| Trial 대응표 | 계약 `Trial` 은 그대로 두고 명세의 "Trial: 위치·효과 잔량·자원량·미확정 사건" 은 다음에 대응한다 — 위치·자원량 = `chapter.world`(시험 중 값: `position`·`resources`·칸 상태), 효과 잔량 = `grant.chargesLeft`(소모형) · `world.vessel`(그릇형 용량), 미확정 사건 = `trial.events`(관문 통과 때 LayerRecord 로 확정, `trial.pending` 은 예약 필드로 항상 `[]`), 시작 스냅숏 = `trial.snapshot`(`{tick, world, artifacts, debts}`), 되감기 횟수 = `trial.resets`. |
| 버전 번호 부수 채널 | 방 버전(`common.version`)·`tick`·피드 시각·흔적 `createdTick` 은 두 좌석이 함께 보므로, 미래는 과거가 명령을 **몇 번·언제** 커밋했는지 알 수 있다. 낡은 명령을 막는 `expectedVersion` CAS 계약상 피할 수 없는 작은 부수 채널로 **감수한다**. 위치·비밀 값·명령 내용은 새지 않는다(정보 분리 비간섭 검사로 확인 — docs/QA.md INFO-*). |
| 인물 | 칸 시설 태그 `person:<id>`(`PERSON_LABELS`). 과거 지도에만 ☺+글자로 보인다. `hasFeature` 는 항상 거짓 — 판정·기능 대상·작용에 쓰지 않는다. 미래 뷰에는 지도가 없으므로 내려가지 않는다(§12). |
| 3장 마지막 신호 | 이월 청동판의 2장 고착 기능으로 낸다 — 라벨·사건·사용 시설·도록 맺음말에 반영, 청동판이 비정상이면 기본 문구로 떨어지고 관문은 막지 않는다(§7·§13). 사건 문장은 과거형("…울렸다"/"…던졌다"), 버튼 라벨은 연결형("◎ 청동판을 울려 …") — 4차. |
| 1장 과거 소개문 | 과거는 실물을 보므로 소개문도 실명('빗장 있는 속 빈 새장')을 쓴다. 다만 "무엇에 쓰던 물건인지는 아무도 모른다 — 쓰임은 미래의 설명이 정한다" 로 쓰임을 모른다는 뜻은 살린다. 미래는 기능 고착 전까지 `unknownName`. |
| 승인 문장 | 원문이 확정 뜻을 그대로 말할 때만 원문, 아니면 타일 조립 문장, 뜻이 없으면 원문, 둘 다 없으면 `(뜻 미확정)`(§13). |
| 승인·정설 미달 심사서 | missing 에 선택 항목 `{kind:'context', label:'관련 출토 맥락(정설 요건 — 선택)'}`. 승인·제출과 무관, 기각 심사서에는 넣지 않는다(§10-6). |
| 최소 근거 | 문장에서 읽은 칸이 2개 미만이면(또는 기능 없는 조합에서 작용·대상·조건이 2칸 미만이면) 후보를 내지 않는다(§11). (가)의 칸 수는 4차부터 작용 표현 안에 든 원시 대상 hit 도 센다(`evidencedSlots` — "빛을 튕겨 냈다"·"소리를 냈다" 는 후보). (나)는 겹침 정리 뒤 칸만 센다. 문턱이 너무 엄격한지는 C6 플레이테스트에서 본다. |
| 흔적 상한 | 같은 흔적 키마다 8개. 기능 효과 흔적은 무관(§4). |
| `claimAll` | 한 소켓이 두 좌석 키를 모두 받는 생성 옵션은 **1인 연습(`practice:true`)에서만**. 아니면 `normalizeOptions` 가 거절해 방 생성이 `bad_request`("…1인 연습(practice)에서만 쓸 수 있다"). 본편 2인 정보 분리를 스스로 우회하지 못하게 한다. |
| 입장·생성 멱등(RR-13) | `join`/`create` 에 선택 필드 `claimNonce`(소문자 hex 32~128자, 클라이언트는 32바이트). 서버는 sha256 해시만 저장. 같은 nonce 재입장 → 처음 점유 후 10분 안이면 새 재접속 키(이전 키 무효), 아니면 `seat_taken`(같은 문장). 같은 nonce·같은 옵션 `create` → 10분 안이면 같은 방(claimAll 이면 새 키), 옵션이 다르거나 지났으면 `bad_request`. RoomClient 는 응답 전 끊김 시 같은 nonce 로 1회 자동 재시도, 결과를 모르는 nonce 는 탭 메모리 5분. SQLite 스키마 v2(`claim_nonce_hash`), v1 DB 는 열 때 자동 이전, 되돌리기 불가. 자세한 계약은 §16. |
| CSP 미적용 | HTTP 응답에 `Content-Security-Policy` 를 넣지 않는다. 화면이 인라인 `style` 속성(예: 과거 지도 등잔 위치 `transform`)을 써서 엄격한 CSP(`style-src 'self'`)는 화면을 깨뜨릴 수 있고, 그 회귀를 실기기(특히 iPad Safari)에서 확인할 수 없었다. 대신 모든 응답에 `X-Content-Type-Options: nosniff`·`Referrer-Policy: no-referrer`·`X-Frame-Options: SAMEORIGIN` 을 붙이고, 정적 파일은 실제 경로(realpath) 검사로 빌드 폴더 밖을 내보내지 않는다. |
| WebSocket Origin 미검사 | `/ws` 업그레이드에서 `Origin` 을 검사하지 않는다. 같은 와이파이의 기기가 `http://<컴퓨터 IP>:8787` 처럼 여러 주소로 접속하고 개발 모드는 Vite 프록시를 거쳐 Origin 이 바뀌므로 허용 목록을 고정할 수 없다. 좌석은 서버가 발급한 재접속 키(256비트, `localStorage`)와 claimNonce 로만 가져올 수 있어 다른 사이트가 남의 좌석을 가져갈 수는 없다. 다른 사이트가 할 수 있는 것은 방 만들기·방 코드 추측 정도이고, 추측은 주소별 시도 제한(§16)으로 막는다. |
| 과거 화면 배치 | 좁은 배치(<768px, 휴대폰 세로)는 행동(이동 목록 포함) → 역할 소개 → 지도·지금 칸 → 신호와 단서 → 기능·빚·손 유물·자원·시험 → 기록. 넓은 배치(≥768px)는 지도 → 행동 순서를 유지한다(역할 소개(두 열 걸침) → 왼쪽 지도 열, 오른쪽 신호 → 행동 열 → 나머지). **낮고 넓은 배치**(≥768px 이면서 높이 ≤480px — 휴대폰 가로, 4차 LAND-1)는 칸 순서 `PAST_SLOT_ORDER.wideShort` = intro → field → actions → signals → rest(CSS order 가 아니라 DOM 순서라 시각·탭 순서가 같다). **5차(결정 7)**: `<main data-layout="wideShort">` 가 두 열 격자가 되고 `.past-grid` 는 `display: contents` 라 칸들이 main 격자의 항목이 된다 — 왼쪽 열 장 머리 → (관문 배너) → 역할 소개 → 지도·지금 칸, 오른쪽 열 행동 → 신호 → 나머지. 행동 패널이 장 머리와 같은 높이에서 시작한다. 왼쪽 위 세 줄은 `minmax(min-content, 0px)`, 넷째 줄 `auto` 가 행동 칸이 넘치는 높이를 받아 머리·소개 사이에 빈틈이 없다. 머리·관문 배너는 원래 격자 앞 형제라 칸 DOM·순서는 4차와 같고, 열 순서로 읽은 시각 순서가 DOM·탭·낭독 순서와 같다. 관문·끝 단계(`data-phase` gate·ended)는 '다음 장으로' 단추가 내려가지 않게 머리·배너·소개를 두 열에 걸친 4차 모양을 유지한다(`apps/client/src/styles/past.css`). 세 배치는 같은 칸 집합의 순서만 다르고, 칸들은 한 부모 아래 key 고정 형제라 회전해도 다시 만들어지지 않는다(`apps/client/src/screens/past/layout.ts`). 4차 LAND-1 보강: 낮은 화면에서는 역할 소개를 접은 채 시작하고(과거·미래, `introStartsOpen`), 연습의 '연습 중' 띠는 장 머리 배지로 옮겼으며, 낮은 화면과 넓으면서 높이 ≤900px 인 화면에서는 장 머리를 한 줄로 줄인다(낮은 화면 머리 줄이기 규칙은 5차에 `apps/client/src/styles/tutorial.css` 에서 `apps/client/src/styles/past.css` 로, 상단 막대 위아래 여백 4px 는 `apps/client/src/styles/base.css` 로 옮겼다 — 개발 하네스 `dev-past.html` 도 같은 모양). 결과(에뮬레이션): 연습 첫 행동 버튼 Pixel 7 가로 2.29 → 1.11화면(4차) → **5차 0.80화면**(288~332px — 버튼 전체가 첫 화면 360px 안, 844×390 은 0.74화면), iPad 가로 1.22 → 0.90화면(docs/QA.md LAND-1·LAND-FIT). |

### 4차 검증 뒤 추가한 결정

| 항목 | 결정 |
|---|---|
| 금지어 낱말 경계 | 4차: 띄어쓰기를 넘는 금지어 매치는 **낱자 띄어 쓰기**(넘는 자리 바로 앞 어절이 한 글자 — "만 능 열 쇠", "영 원 히")이거나 표면형 자신의 띄어쓰기 자리일 때만 인정. 여러 글자 어절 경계를 넘는 매치("입구 출입문"의 구출, "나무 한 그루"의 무한)는 금지어가 아니다. **5차 (G')** — 앞 어절 전체가 매치 안이어도 넘는다(acrossWord 로 자연 문장 거름, 아래 5차 결정 1·§11). |
| '우리' | 사람 금지어가 아니다 — 짐승 우리와 겹치고, 사람 대상으로 가는 표면형이 사전에 없어 상태를 바꿀 수 없다("새 우리를 열면 어둠이 담겼다" → 어둠 담기). 대명사 금지는 '저희·그들…' 로 계속 본다. |
| '목숨' | 사람의 목숨일 때만 금지 — 사람(·누구·모두·우리·자신… )의 목숨, 내/제/네 목숨, 사람 + 수량 + 의 목숨, 목숨을 구하다·살리다·지키다·건지다(앞이 '…의'면 소유자로 판정). "불의 목숨"·"불씨의 목숨"·"목숨을 걸고"는 허용(§11). |
| '이기다' | 승부 뜻일 때만 금지 — 극복 대상 목적어(추위·어둠·두려움… 화이트리스트, 5차 결정 3 으로 59개) + 을/를 + 이기다는 극복으로 허용, 목적어가 없거나 목록 밖이면 금지(§11). |
| '언제나' | 흔한 부사라 허용한다. '언제까지나'·'언제라도'·'언제든'은 금지(infinite). |
| 금지어 판정 보기 | 금지어에만 혼동 문자 접기·한글만 투영(낱말 안 잡음은 지우고 낱말을 가르는 문장부호는 공백 — 5차 결정 2로 마침표·붙임표는 계속 잡음, 5차 후속부터 잡음 뒤 띄어쓰기는 공백으로 남김)·strict 낱자 모으기(5차 후속부터 겹모음도 모으지 않음) 보기를 더 쓴다. 슬롯·후보는 기본 정규화 한 가지로만 본다 — 리플레이·인수·E2E 대본 문장의 결과를 바꾸지 않기 위해서다(§11). |
| 부정 축약·명사구 부정 | '-진/-질' 축약, '-지' 뒤 띄어 쓴 '못 했다', 관형형 + 적·일·법·바 + 은·만… + 없 도 부정문으로 본다(5차 후속: 보조 용언 '보다' 관형형·부사 두 개까지·필요·기억 … ·'-ㄹ 줄 몰랐다'). 작용 표현이 없으면 문장 끝 서술어에 같은 규칙을 쓰되 부정이 마지막 낱말에서 끝나야 한다. 조사 없는 유물·장소 명사 뒤 '안'은 마지막 낱말이 존재·위치 서술어일 때만 장소(5차 후속, §11). |
| 사건·일기 문장 시제 | 지층 사건·도록·과거 피드에 들어가는 문장은 과거형(3장 마지막 신호 `FINAL_SIGNAL_TEXT.action`, 흔적 `TRACE_EVENT_TEXT`, 빚 방출 문장). 버튼 라벨은 연결형·명사형 그대로. 맺음말 표제와 사람이 쓴 승인 문장은 제외(§13). |
| 회전 초점 복원 장치 | 배치가 바뀌는 렌더 직전 초점 요소와 열쇠(`data-testid`, 없으면 `id` + `data-payload` + 같은 열쇠 안 순번)를 기억했다가, 그 요소가 DOM 에서 빠져 초점이 body 로 떨어졌으면 같은 열쇠의 새 요소로 옮긴다(`apps/client/src/ui/keepFocus.ts` `useKeepFocusAcross` — PastScreen·FutureScreen·PracticeGuide). 같은 열쇠가 없으면 옮기지 않는다. 예외로, 사라진 요소가 대체 초점 표시(`data-focus-fallback`) 안에 있었으면 그 id 의 화면 제목(`past-chapter-title`·`fx-chapter-title`)으로 옮긴다 — 좁은 배치에서만 그리는 빠른 이동(JumpNav) 링크(4차 후속, 5차 결정 9로 E2E S4 `[JUMP-ROTATE]` error 점검 4개가 고정). 지도 칸에는 `past-node-<칸>` testid 를 붙였다. 사용자가 그사이 다른 곳에 초점을 두었으면 건드리지 않는다. |
| 연습 안내 배치 | `full`(가로·세로 모두 ≥900px)만 할 일·왜·요령·단계 목록을 펼친다. `bar`(폭 ≥641px)는 머리 한 줄에 제목과 '왜 · 요령 · 단계 목록' 접기 단추, 그 아래 좌석 차례·바꾸기 단추·할 일·주의만. `stack`(폭 ≤640px)은 좌석 차례·할 일·주의 → 접힌 목록. 할 일·좌석 교대 단추는 늘 접힘 밖(`apps/client/src/tutorial/guideLayout.ts`, LAND-1). |
| 파비콘 | `index.html`·개발 하네스 두 쪽의 `<head>` 에 data: SVG 아이콘 링크(등잔 빛 새장)를 둔다 — 외부 파일 없음, `/favicon.ico` 404 없음(FAV-1). |

### 5차 — 팀장 결정 (4차 '팀장 확인 대기' 7건 + 2건)

4차에 작업자가 지시 문구를 해석해 구현하고 확인을 요청한 7건을 팀장이 정했다(1~7). 8·9는 같은 때 정한 검증 범위다. '최종 동작'은 5차 작업 트리(파서·사전 후속 수정과 최종 수정 포함)에서 소스와 테스트로 확인한 것이다.

| # | 항목 | 결정 | 최종 동작 | 근거·회귀 테스트 |
|---|---|---|---|---|
| 1 | 다글자 분할 (G') | **채택** — 금지어 매치가 띄어쓰기(또는 한글만 투영에서 공백이 된 낱말 가름 문장부호)를 넘을 때, 넘는 자리마다 (a) 표면형 자신의 띄어쓰기 · (b) 바로 앞 어절이 한 글자 · (c) 바로 앞 어절 전체가 매치 안 가운데 하나면 금지어로 본다. 여러 글자 어절 중간에서 시작한 매치는 계속 금지어가 아니다. (c)가 새로 만드는 자연 문장 오검출은 측정해 표면형별로 거른다 | `crossingAllowed`(a)(b)(c) + 표면형별 `acrossWord`(574개 중 264개, `acrossRegion` 으로 세 조각 분할까지 이어 비교 — 5차 최종). 띄어쓰기 분할 145/145·문장부호 분할 24/24 금지(c227de2 0/145·0/24). "입구 출입문"·"나무 한 그루"·"그릇만 능숙하게"·"운영 원칙"·"사마귀 가득"은 허용 유지. 남는 한계("무엇이 든 항아리"·"무제 한 점"·"언제까지 나 혼자" 등은 금지 쪽)와 따로 떨어진 잡음 낱말("영 1 원히" — 통과)은 §11 알려진 공백 | 결정 문구는 notNext/notBefore 로 거르라 했지만 notNext 는 띄어쓰기를 보지 못해 "순간이동 시에"(붙여 씀)까지 풀어 주므로 새 필드 `acrossWord` 를 두었다(파서 작업자 보고). `wave5.parser.test.ts`(262), `wave5.final.test.ts`(72) |
| 2 | 마침표·붙임표 | 낱말 안 잡음(지움)으로 보는 지금 동작 **유지** | "텔레.포트"·"무제.한"·"만.능"·"텔레-포트" 금지. 5차 후속에 잡음 **뒤에 띄어 쓴** 경우만 공백 하나로 남기도록 바꿨다("입구1 출입문" 허용, "영1 원히"·"텔레1 포트" 금지 — R5-PROJECT-JOIN-FP) | 가르는 쪽에 두면 "텔레.포트" 류가 다시 통과. `wave5.followup` |
| 3 | 이기다 극복 목록 | 화이트리스트 **유지**, 자연스러운 극복 대상만 보강: 세월·운명·풍파·세파·한파·비바람·서리·흉년·기근. 상대·승부 명사는 넣지 않는다 | `OVERCOME_OBJECTS_MULTI` 50 → 59개. "세월을·운명을 이겨 냈다" 허용, "시간을 이겨 냈다" 금지. 5차 후속에 목록 낱말 뒤 접미 -감·-심·-증 허용(공포심·불안감 — 새 명사 추가 아님). 관찰: '서리'가 합성어 끝 규칙으로 "모서리를 이겼다"도 허용. 목록 밖 유독가스·탄진·혹한·감기·"긴밤"은 금지(추가 여부 결정 대기) | `wave5.parser`, `wave5.followup` '결정 대기' 고정 |
| 4 | 표시 이름 되돌아가기 | 가장 최근 승인 논문(또는 지층) 제목이 정하고, 그 제목이 금지면 기본 이름 — 앞선 승인 제목으로 되돌아가지 않음: **유지** | 4차와 같음(§12, views.ts `titleCountsAsName`·`titleAsName`) | `wave4.rules.test.ts` R3-Q1 |
| 5 | "빛을 튕겨"(냈다 없음) | 반사 후보 1개 **유지**(규칙 일관성) | 작용 속 대상을 센 2칸 → reflect 후보 1개. "빛을 튕겨 냈다"와 같은 칸 | §11 최소 근거 `evidencedSlots` |
| 6 | 사람이 낸 소리 | "아이가 소리를 냈다" → 공명 후보 **유지**(891a5cb 동작) | resonate 후보 1개. PLAYTEST C6 관찰 항목 | docs/PLAYTEST.md |
| 7 | 휴대폰 가로 첫 행동 버튼 | 목표 상향 — Pixel 7 가로(863×360)와 844×390 에서 연습 과거 탐색 첫 행동 버튼이 첫 화면 안에 **완전히**(bottom ≤ 화면 높이) | 낮고 넓은 배치를 `<main data-layout="wideShort">` 두 열 격자로(위 '과거 화면 배치'). 863×360·844×390 모두 top 288·bottom 332px(0.80·0.74화면), 4차 399/443. 다른 크기(412×839·810×1080·1080×810) 값은 그대로. 관문 단계 '다음 장으로' 단추(863×360 bottom 415)와 시험 단계 첫 활성 행동(top 545)은 이 결정 범위 밖 관찰 | `apps/client/test/past-layout.test.ts`(17), E2E S4 `[LAND-FIT]` error 2개(28bd9ab·c227de2 빌드는 실패) |
| 8 | 타입 검사 범위 | 루트 `tsconfig.json` `include` 에 `"e2e/**/*.ts"` 추가(오류 0 유지 조건) | `npx tsc --noEmit -p tsconfig.json` 이 `e2e/lib/ch3-prep.ts` 를 함께 검사, 오류 0 | tsconfig.json |
| 9 | 빠른 이동 회전 초점 E2E | S4 에 빠른 이동(JumpNav) 회전 초점 점검 추가 | `[JUMP-ROTATE]` error 4개(과거·미래 × 412×839↔863×360·390×844↔844×390): 링크 → 화면 제목 h1(`past-chapter-title`·`fx-chapter-title`) → 세로 복귀 뒤에도 같은 제목. 28bd9ab 빌드는 4/4 body 로 실패 | `e2e/scenarios/s4-devices.mjs`, docs/E2E.md |

## 16. 방 서버 운영 규칙 (room-core · apps/server · RoomClient)

`packages/room-core/src/protocol.ts` 머리말과 같은 내용이다. 충돌하면 protocol.ts 를 따른다.

- **보관 기한**: 방은 생성 시각 + 어댑터 `retentionMs`(이 게임 14일, `CAGE_RETENTION_MS`)에 만료된다. 만료된 방은 `room_expired`. 서버는 만료 뒤 7일 유예가 지난 방을 `purgeExpired` 로 정리한다.
- **방 코드**: 5자리, 헷갈리는 글자를 뺀 26자 알파벳(`ACDEFGHJKLMNPQRTUVWXY34679`). 입력은 공백·하이픈을 지우고 대문자로 정규화한다. 방 코드는 좌석 소유권이 아니다 — 이미 앉은 좌석은 `seat_taken`.
- **방 코드 추측 제한**: 한 주소(IP)에서 **없는 방 코드로 입장 실패**(`room_not_found`)가 60초 창 안에 30회에 이르면 그 창이 끝날 때까지 그 주소의 `join` 을 `rate_limited` 로 거절한다(새 소켓·맞는 코드도). `seat_taken`·`bad_request` 는 세지 않는다. `resume` 은 256비트 키라 막지 않는다. `StartServerOptions.guessLimit`(`{max, windowMs}`, `false` 면 끔)로 조정한다. 개발 모드(Vite 프록시 뒤)에서는 모든 접속이 같은 주소로 보여 함께 막힐 수 있다.
- **보안 헤더**: 모든 HTTP 응답(정적·`/healthz`·405·426 포함)에 `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: SAMEORIGIN`. CSP 는 없다(§15).
- **재접속 키**: 32바이트 hex(64자). 저장소에는 sha256 만 남기고 상수 시간으로 비교한다. 키와 해시는 다른 소켓에 실리지 않는다.
- **입장·생성 멱등(claimNonce, RR-13)**:
  - `{t:'join', reqId, gameId, roomCode, seatId, claimNonce?}`, `{t:'create', reqId, gameId, options?, claimNonce?}`. 형식은 소문자 16진수 32~128자(`/^[0-9a-f]{32,128}$/`). `null` 은 없는 것으로 친다. 형식이 틀리면 방을 찾기 전에 `bad_request`(추측 실패로 세지 않음). 새 오류 코드는 없다.
  - join: 빈 좌석이면 점유하고 nonce 해시를 저장한다. 이미 점유된 좌석은 저장된 해시가 `hash(nonce)` 와 같고(상수 시간 비교) **처음 점유 시각 + 10분**(`CLAIM_NONCE_TTL_MS`) 이전일 때만 되찾는다 — 새 재접속 키를 발급하고(`keyHash` 교체, 유실된 이전 키 무효) 같은 `{t:'joined'}` 로 최신 좌석 뷰를 준다. 키를 다시 받아도 유효 시간은 늘지 않는다. nonce 가 없거나 다르거나 시간이 지났으면 `seat_taken`(같은 문장 — 좌석에 nonce 가 있는지 알 수 없다). 만료된 방은 nonce 가 맞아도 `room_expired`.
  - create: 같은 게임에서 같은 nonce 로 만든 방이 생성 후 10분 안에 있고 정규화한 옵션이 같으면 새 방 없이 같은 `roomId`·`roomCode` 로 `{t:'created'}` — `claimAll` 이면 모든 좌석의 새 키(이전 키 무효), 일부만 점유된 채 실패했던 방도 마저 점유한다. 같은 nonce 로 옵션이 다르거나 시간이 지났으면 `bad_request`. 게임별로 나뉜다.
  - 서버는 `sha256('cage-room-claim-nonce\0' + nonce)` 만 저장한다(재접속 키 해시와 도메인 분리). nonce 와 해시는 어떤 서버 메시지에도 실리지 않는다.
  - 저장소: `RoomRecord.claimNonceHash?`, `SeatRecord.claimNonceHash?`, `RoomStore.getRoomByClaimNonce(gameId, hash)`, `rekeySeat(...)`(저장된 nonce 해시가 같을 때만 바꾸는 CAS). 두 프로세스가 같은 파일 DB 에서 경합하면 nonce 를 다시 보고 이어받는다.
  - SQLite 스키마 v2: `rooms`·`seats` 에 `claim_nonce_hash TEXT`(NULL 허용), 부분 고유 색인 `rooms_by_claim_nonce(game_id, claim_nonce_hash) WHERE NOT NULL`. v1 DB 를 열면 `BEGIN IMMEDIATE` 안에서 빠진 열만 붙이고 `user_version` 을 2 로 올린다(멱등). 기존 좌석은 해시가 NULL 이라 어떤 nonce 로도 가져갈 수 없다. v1 서버는 v2 DB 를 열지 않는다 — 되돌리려면 백업이 필요하다.
- **RoomClient**(apps/client/src/net/roomClient.ts):
  - join/create 가 `crypto.getRandomValues` 로 32바이트 nonce 를 만들어 보낸다(보안 난수원이 없으면 nonce 없이 보내고 재시도도 하지 않는다. `Math.random` 은 쓰지 않는다).
  - 응답 전에 `disconnected` 로 끊기면 재연결 뒤 같은 nonce 로 **한 번만** 자동 재시도(새 reqId). 재시도도 실패하면 그 오류를 돌려준다. `close()`·복구 불가 실패 뒤에는 재시도하지 않고 `closed`.
  - 결과를 모르는 nonce(`disconnected`·`closed`·`connect_failed`·`bad_response`·`internal`·`rate_limited` 로 끝난 것)는 이 탭 메모리에 5분 남겨 같은 대상(join: 서버 url·gameId·정규화한 방 코드·좌석 / create: url·gameId·옵션)으로 다시 부르면 이어 쓴다. 성공하거나 서버가 확정 오류로 답하면 버린다. `localStorage` 에는 남기지 않는다(좌석을 되찾을 수 있는 비밀이므로). 남은 위험: 두 번 연속 유실된 뒤 탭을 새로 고치면 nonce 가 사라져 좌석이 보관 기한까지 잠긴다(docs/QA.md RR-13-residual).
  - 명령은 좌석에 앉은(bound) 소켓으로만 나가고 순서는 늘 `resume → cmd`. 끊기면 명령은 재전송 대상으로 남고, 그 밖의 요청은 `disconnected` 로 바로 끝난다. 복구 불가 오류(`bad_reconnect_key`·`room_not_found`·`room_expired`·`seat_unknown`·`unknown_game`·`bad_request`)면 재연결을 멈추고(`closed`) 대기 중 명령을 그 코드로 끝낸다. 일시적 오류(`internal`)면 백오프로 다시 붙는다.
- **클라이언트 오류 처리**(apps/client/src/state/session.ts·ui/announce.ts): 방이 사라진 오류(`room_not_found`·`room_expired`·`bad_reconnect_key`)로 자동 복귀나 로비 '이어하기'가 실패하면 그 좌석의 저장된 표를 지우고, 닫힘 배너·알림·상단 배지를 "…방이 사라졌습니다 — 로비로 나가 새 방을 만드세요." / `✕ 방 사라짐` 으로 바꾼다. `rate_limited`·`disconnected` 는 한국어 문구로 보인다. '나가기' 뒤 끝나는 명령의 `closed` 거절은 토스트를 띄우지 않는다.
- **서버 옵션**: `StartServerOptions.serviceOptions?: RoomServiceOptions`(`now`·`randomBytes`·`claimNonceTtlMs`(기본 600000)·`onInternalError` — onInternalError 는 서버 로그를 남긴 뒤 함께 부른다), `guessLimit`, `heartbeatMs`(기본 30000), `store`.
