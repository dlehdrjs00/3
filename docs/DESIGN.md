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
| `makeTrace {actionId}` | 현재 장 `traceActions` 의 ID, `requiresFeature` 시설이 현재 칸에 있어야(`not_here`). 대상 유물이 현재 장의 새 유물이어야. | 흔적 생성(`partId`, `key`, `location`=key 의 @ 뒤, `label`=traceLabel, `createdTick`, `layerVersion`=증가 후 version, `source` 'past' 또는 trial 중이면 'trial'). 유물 version+1, stamp+1. 2장 `hangAndStrike` 은 `state.hung=true` 도 설정. |
| `placeOnStand {}` | `explore` 에서만, 현재 칸에 `stand`. | 새 유물 `excavated=true, placedAt=칸`, 맥락 항목 생성(`ctx.{n}`, key=stand.contextKey, label=contextLabel, partId 'site'). stamp+1. phase→`excavate`. |
| `useFunction {op, target?}` | `trial` 이고 grant 있음(`no_function`). op 는 grant 기능의 ops(`invalid_payload`). | §5 기능별 표. 사용 시 `trial.events` 기록. |
| `resolveDebt {op:'releaseDarkness'}` | 2장, 열린 `release_darkness` 빚, cage.state.darkness ≥ 1 | §6. |
| `resetTrial {}` | `trial` | 스냅숏 복원(world·artifacts·debts) — 자원·위치·내용물·드러난 정보·흔적·맥락 모두 시험 시작 상태로. 복원된 유물 stamp 는 (현재 stamp+1) 로 올려 낡음 판정. grant.chargesLeft = 기능 charges. trial.events=[], trial.resets+1. **빚·보상은 적립되지 않는다**(관문 통과 때만 확정). |
| `pressGate {choice?}` | `trial`(아니면 `no_function` — "과거만 문을 누름"은 여기서 막힘) + 장별 조건(§7) | 성공 시 §8 고착. 실패 시 `gate_locked` + 구체적 이유, 상태 불변. |

## 5. 기능별 실행 규칙 (거리·충전·대상은 `FUNCTIONS` 표)

공통: `grant.chargesLeft` 는 시험 시작 시 `charges`. 그릇형(용량) 기능은 chargesLeft 를 "용량" 으로 쓰지 않고 `world.vessel` 로 관리하며 chargesLeft 는 표시용 용량 그대로 둔다. 소모형(공명·반사·거르기)은 사용할 때마다 chargesLeft−1, 0 이면 `no_charge`.
효과를 엉뚱한 곳에 써도 오류가 아니라 **낭비**(상태 변화 + 경고 피드) — 그래서 막힐 수 있고, `resetTrial` 로 회복한다.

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
| garden | 현재 칸 `signal_posts`, `choice ∈ {'east','west','north'}` | `revealed.pattern` 있음 & `posts[choice] == pattern` & 빚 없음. 2장 고착 기능(공명/반사)으로 마지막 신호를 낸다(텍스트 FINAL_SIGNAL_TEXT). |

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
| `draftPaper {...}` | phase ∈ {excavate, review, trial}. artifactId 는 현재 장의 **새** 유물(이월·벽돌 불가 `paper_locked`). meaning 슬롯은 열거형만(`forbidden_slot`/`invalid_payload`). rawText ≤ 200자, title ≤ 60자. | paperId 없으면 새 논문(status draft), 있으면 갱신(approved/fixed 는 `paper_locked`). `parse = parseSentence(rawText, {chapterId, defaultArtifact: artifactId})`. meaning 이 null 이고 후보가 **정확히 1개**면 자동 채택(meaningSource 'auto'); 2개 이상이면 null 로 두고 사용자가 고르게 함. title 이 비면 해석 불가 문장은 title=rawText 로 보존. review 는 null 로, status draft. phase excavate→review. |
| `reviewPaper {paperId}` | 논문 존재, status ∉ {approved, fixed} | `judgePaper(...)` 로 심사서 저장. verdict approved → status 'reviewed', rejected → 'ritual' + 전시(Exhibit status 'ritual', label '제의용 도구, 재검토 대기'; 같은 논문은 전시 1개만 유지·갱신). **수정 기회를 소모하지 않는다**(횟수 제한·영구 기각 없음). |
| `submitPaper {paperId}` | status 'reviewed' & review.verdict approved & review.artifactStamp == 현재 stamp(`stale_review` — 이때 status 'stale' 로 표시만) & grant 없음 & phase ≠ trial | grant 생성(chargesLeft=charges), trial 시작: snapshot = {tick, world, artifacts, debts} 깊은 복사. 논문 status 'approved'. phase 'trial'. 과거 reviewSignal 'approved'. |
| `requestRevision {}` | phase 'trial' | 스냅숏 복원(흔적·맥락 포함 당시 버전) + grant 제거 + trial=null + 승인 논문 status 'revising' + phase 'review'. stamp 상승. |
| `sendHint {hintId}` | phase ∉ {gate, ended}, hintId ∈ HINTS | hints 에 추가(최근 12개 유지). 과거에게는 아이콘+동사만. |

`advance {}` (양쪽): phase 'gate' 일 때만. 다음 장 초기화(§3).

## 10. 심사 (`judgePaper`) — 결정론

입력: meaning, citedEvidenceIds, 현재 증거(`collectEvidence`), investigated.
1. **뜻 미확정**: meaning null → rejected, missing `{kind:'meaning'}`, 사유: 파서 forbidden 이 있으면 그 사유(예: "‘순간이동’은 작용 목록에 없다", "사람·출구는 대상이 될 수 없다", "‘만능’은 유한한 기능이 아니다 — 전시 제목으로만 보존"), 다음 행동: "타일로 유물·작용·대상·발동 조건을 확정하세요".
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

## 11. 파서 (`parseSentence`) — 내장 한국어 표현 사전

- 기준 문장 두 개는 **각각 정확히 입력하면 해당 후보가 1순위로** 떠야 한다:
  - "광부들은 이 새장에 어둠을 잡아두었다" → {cage, contain, darkness, on_open(추정)} → dark_contain
  - "광부들은 불이 죽으면 그 혼을 새에 담아 데리고 다녔다" → {cage, carry, fire_spirit, on_fire_dies} → fire_spirit
- 띄어쓰기 변형("잡아 두었다"), 어미 변형(-었다/-았다/-였다/-던), 조사 변형을 흡수.
- 두 해석이 가능하면 후보 ≥2 (예: "새장에 어둠과 불씨를 담아 다녔다") → 작성자가 고른다.
- 금지 범주 감지: person(사람/아이/가족/동료 + 을·를·에게; 주어 "광부들은" 은 제외), exit(출구·집으로·밖으로), victory(승리·이기·탈출·끝내),
  infinite(만능·무한·영원히·뭐든지·무엇이든·모든 문), teleport(순간이동·텔레포트·공간이동·워프), key(열쇠). 감지되면 후보는 내지 않고 forbidden 에 사유.
- 모르는 문구 → candidates [], unknown true, notes "전시 제목으로 보존합니다. 타일로 뜻을 확정하세요."
- `renderMeaning`: 타일 의미 → "광부들은 {유물}을(를) {조건} {대상}을(를) {작용}." 형태의 과거형 문장(조사 받침 처리).

## 12. 역할별 뷰 (정보 분리)

서버가 좌석별로 투영한다. **상대 비공개 상태를 내려보낸 뒤 가리는 방식 금지.**

- **PastView 에 절대 없음**: 논문 원문·제목·인용·심사서 본문, 미래 조사 목록, 전시 제목(끝나기 전).
  reviewSignal 만: none / pending("미래가 조사·작성 중") / ritual("제의용 도구, 재검토 대기") / approved(기능 아이콘·동작 힌트).
- **FutureView 에 절대 없음**: 과거 위치·지도·칸 상태, `secrets` 값, `world.revealed`, 자원량, 손에 든 내용물, 과거 피드 문장.
  미래가 아는 것은 조사한 증거뿐. 조사 후 바뀐 파트는 `changed:true`(먼지가 흐트러짐)만 — 내용은 다시 조사해야 보인다.
  pastStatus 는 단계 라벨과 시험 중 여부, 되감기 횟수만.
- 미조사 증거는 FutureView.evidence 에 넣지 않는다. 유물 이름은 기능 확정 전 `unknownName`.
- `actions`: 엔진 `listActions(state, role)` — 지금 보낼 수 있는 명령(버튼/봇용). 과거 move 는 인접 칸마다, makeTrace 는 가능한 동작마다,
  useFunction 은 op×가능 target 마다, pressGate 는 장별 choice 마다(enabled=false + reason 가능). 미래 investigate 는 유물×파트마다,
  reviewPaper/submitPaper 는 논문마다, sendHint 는 힌트마다. draftPaper 는 payload 를 UI 가 만들므로 템플릿 1개만.
- 도록(catalog)은 `ended` 때 두 뷰 모두 채운다(전시 공개). 모든 문구는 텍스트.

## 13. 도록 (`buildCatalog`)

- entries: LayerRecord 마다 1개 — 유물 이름, 제목(빈 칸이면 "무명 유물 n"), 승인 문장(rawText 가 있으면 원문, 없으면 renderMeaning),
  기능 이름·아이콘, 정설·일화, 고정된 실제 증거, 사용 시설, 유물별 최종 일기(§8-3), 사건 문장.
- route(마지막 면): 장별 실제 사용한 기능·유물·시설. rituals: 기각되어 남은 '제의용 도구' 전시들.
- closing: 3장 마지막 신호 일기(`FINAL_SIGNAL_TEXT[2장 기능].diary`) + "학계에서는 이것을 새장으로 본다." 로 끝맺음.
- 클라이언트는 로컬 저장(HTML/JSON 다운로드)·인쇄(print CSS) 제공.

## 14. 8개 경로 (C5 전수 리플레이)

| 1장 | 2장 | 3장 |
|---|---|---|
| A 어둠 담기(안쪽 그을음 → 갈림길 담기 → 발판) · 빚: 2장 방출 위치 선택 | C 공명(종틀에 매달고 테두리 치기 → 종실에서 울림 → 레버) | E 물 옮기기(우물물 떠 들기 → 우물↔연못 2회 → 신호대) |
| B 불의 혼(안쪽 그을음 → 화로 불씨 → 갈림길 빛새 → 발판) · 빚: 2장 탄 자국 면 조사 | D 반사(안쪽 닦기 → 창턱에서 관측 틈으로 반사 → 레버) | F 물 거르기(흙탕물 붓기 → 수로 거르기 → 신호대) |

A/B × C/D × E/F = 8. 각 경로는 엉뚱한 곳 사용 → resetTrial → 회복 도 함께 검증한다.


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
