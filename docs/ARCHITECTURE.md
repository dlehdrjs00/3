# 아키텍처·인터페이스 계약

규칙은 `docs/RULES.md`, 데이터 형식은 `src/core/types.ts`, 수치는 `src/core/constants.ts`.
**인터페이스와 최종 통합 책임자는 한 명(팀장)**이다. `types.ts`·`constants.ts`·`RULES.md`·이 문서의 수정은 팀장만 한다.
에이전트는 자기 소유 파일만 수정하고, 계약 변경이 필요하면 최종 보고에 "계약 변경 요청"으로 적는다.

## 기술 기본값

TypeScript(strict) · Vite 5 · Canvas 2D · 클라이언트 로컬 저장(localStorage) · Vitest · tsx(스크립트).
런타임 외부 의존성 없음. Playwright 는 컨테이너에 전역 설치돼 있다(`require('playwright')`, `chromium.launch()`).

## 모듈과 소유권

| 경로 | 내용 | 소유 |
|---|---|---|
| `src/core/types.ts`, `constants.ts` | 계약 | 팀장 |
| `src/core/detMath.ts` | `dsin(deg)`, `dcos(deg)` 결정적 삼각함수 | 엔진 |
| `src/core/geom.ts` | 칸 기준점, 투영, 강체 배치, 보간 | 엔진 |
| `src/core/mask.ts` | 고정 논리 마스크·래스터·IoU | 엔진 |
| `src/core/choreo.ts` | 필수 박, 목표 자세 표 | 엔진 |
| `src/core/scene.ts` | 서브포즈 장면(그림자 폴리곤) | 엔진 |
| `src/core/judge.ts` | 서브포즈 판정, 큐·교대·인사 | 엔진 |
| `src/core/engine.ts` | 상태·행동 검증·박 진행·전체 시뮬레이션 | 엔진 |
| `src/core/plan.ts` | 계획 편집 유틸 | 엔진 |
| `src/core/clock.ts` | 시각 문자열 | 엔진 |
| `src/core/levelCheck.ts` | 레벨 데이터 정합성 검사 | 엔진 |
| `src/core/blame.ts` | 반사실 지목(안내 전용, 판정과 무관): 큐 실패 원인 행동 찾기 `blameRoleCue`(교대 장치 + 침입 장치, 사전 설치 H=0, residual), 의심 한도 원인 `blameSuspicion`(교대 보존·값 바꾸기·넣기 가정), 다시 걸기·위상 가정 `probeRelink`, 멈춘 바퀴 가동 박 시험 `probeWheelStart` | 엔진 |
| `src/core/index.ts` | 공개 API 재수출 | 엔진 |
| `src/levels/*` | 리허설 2 + 종합 무대 + 해법·대조군 | 콘텐츠 |
| `scripts/verify.ts`, `scripts/render-level.ts` | 헤드리스 검증기, PNG 미리보기 | 콘텐츠 |
| `src/ui/*`, `index.html`, `public/*` | 화면·입력·렌더·저장 | UI |
| `tests/core.*.test.ts` | 엔진 단위 테스트(감사 회귀 `core.audit`, 4~8단계 규칙 고정 `core.rules4`~`core.rules8` 포함) | 엔진 |
| `tests/fixtures/*` | 엔진 테스트 고정물(미니 레벨 `miniLevel.ts`, 걸쇠 유지·장치 마스크 독립 판정기 `holdOracle.ts`, 지목 재현 계획·F·기대 지목 `o12Plans.ts`·`blamePlans.ts`(7단계 `BLAME_CASES`, 8단계 `BLAME8_CASES`·`RELINK_PHASE_CASES`, 보완 `B1_*`·`B2_*`·`IC`·손 셈 근거 `SUPP8_WHY`), 교대 처방 T1·경계 계획 `o9Plans.ts`). UI 테스트도 import 하므로 고치면 UI 테스트도 함께 돌린다(e2e 는 같은 항목을 스크립트 안에 다시 적음) | 엔진 |
| `src/ui/*.test.ts` | UI 순수 함수 단위 테스트(진단 테스트는 엔진 고정물 `tests/fixtures/*Plans.ts` 를 읽음) | UI |
| `tests/acceptance.*.test.ts`, `scripts/e2e.mjs`, `docs/QA.md`, `docs/qa/*.png` | 인수 테스트·검수 기록·스크린샷 | 검수 |
| `README.md` | 설치·실행·재현·테스트 | 팀장 |

## 공개 API (`src/core/index.ts` 에서 재수출)

```ts
// detMath.ts
export function dsin(deg: number): number;
export function dcos(deg: number): number;

// geom.ts
export interface Vec3 { x: number; y: number; z: number }
export function cellAnchor(level: LevelData, cell: CellRef): Vec3;          // R-2.3
export function project(level: LevelData, p: Vec3): Vec2;                    // R-2.2
export function placeShape(level: LevelData, shape: RigidShape, anchor: Vec3, p: number): Polygon; // R-2.4 (스크린 폴리곤)
export function placeSilhouette(level: LevelData, poly: Polygon, anchor: Vec3): Polygon;           // R-2.5
export function lerp3(a: Vec3, b: Vec3, t: number): Vec3;
export function chebyshev(a: CellRef, b: CellRef): number;
export function inGrid(level: LevelData, c: CellRef): boolean;
export function sameCell(a: CellRef, b: CellRef): boolean;

// mask.ts
export class Mask { readonly w: number; readonly h: number; readonly data: Uint8Array; constructor(w?: number, h?: number); }
export function rasterize(level: LevelData, polys: Polygon[], out?: Mask): Mask;  // R-3.1 (합집합)
export function maskOr(a: Mask, b: Mask, out?: Mask): Mask;
export function maskAnd(a: Mask, b: Mask, out?: Mask): Mask;
export function maskCount(m: Mask, win?: Rect, level?: LevelData): number;
export function iou(a: Mask, b: Mask, win?: Rect | null, level?: LevelData): number; // R-3.3
export function windowToPixels(level: LevelData, win: Rect): { i0: number; i1: number; j0: number; j1: number }; // [i0,i1) [j0,j1)
export function pixelCenter(level: LevelData, i: number, j: number): Vec2;

// choreo.ts
export function isRequiredBeat(level: LevelData, roleId: RoleId, beat: number): boolean;   // R-6.1
export function requiredBeats(level: LevelData, roleId: RoleId, from?: number, to?: number): number[];
export function targetP(level: LevelData, partId: PartId, beat: number, q: Subpose | null): number; // q=null → 박 끝(=q3), beat 0 → restP
export function roleOfActor(level: LevelData, actorId: ActorId): RoleSpec | null;

// scene.ts
/** prev = (beat-1)박 끝 상태, actions = 이 박 행동(검증 전 원본도 가능; 내부에서 검증 결과 사용) */
export function sceneAt(level: LevelData, prev: SimState, actions: BeatActions, beat: number, q: Subpose): Scene;
/** 상태 정지 장면(박 끝 자세, 계획 화면 기본 표시) */
export function sceneOfState(level: LevelData, state: SimState): Scene;

// judge.ts
export function judgeScene(level: LevelData, scene: Scene): SubposeJudge & { masks: SceneMasks };
export interface SceneMasks { T: Mask; S: Mask; missing: Mask /*T∖S*/; protrude: Mask /*S∖T*/; exposed: Mask /*노출 픽셀*/ }

// engine.ts
export function initialState(level: LevelData): SimState;
export function validateAction(level: LevelData, state: SimState, actorId: ActorId, action: Action, beat: number): ActionResult;
export function stepBeat(level: LevelData, prev: SimState, actions: BeatActions, opts?: { judge?: boolean }): { state: SimState; report: BeatReport };
export function simulate(level: LevelData, plan: Plan, opts?: SimOptions): SimResult;
export function actionsForBeat(plan: Plan, beat: number): BeatActions;
export function planIssues(level: LevelData, plan: Plan): PlanIssue[];       // 구조 시뮬레이션으로 거부될 행동 + 필수 박 충돌
export function legalActions(level: LevelData, state: SimState, actorId: ActorId, beat: number): Action[]; // UI 메뉴용: validate 통과 행동 전부, 단 이동은 (걸음, 도착점)별 대표 경로 1개(제자리 왕복 제외)
export function cloneState(s: SimState): SimState;
export function stateHash(s: SimState): string;                              // 결정성 검사용(정렬된 JSON 해시)
export function maskHash(m: Mask): string;

// plan.ts
export function emptyPlan(levelId: string): Plan;
export function setAction(plan: Plan, beat: number, actor: ActorId, action: Action | null): Plan; // 불변 갱신, null = 삭제
export function getAction(plan: Plan, beat: number, actor: ActorId): Action | undefined;
export function truncatePlan(plan: Plan, afterBeat: number): Plan;
export function serializePlan(plan: Plan): string;  // 안정적 JSON (beat, actor 정렬)
export function parsePlan(json: string): Plan;

// clock.ts
export function clockSec(level: LevelData, beat: number): number;
export function formatClock(sec: number): string;                 // 'HH:MM:SS'
export function clockLabel(level: LevelData, beat: number): string;

// engine.ts (추가 공개)
export function computeOutcome(level: LevelData, states: SimState[], reports: BeatReport[], judge?: boolean): Outcome; // UI 판정 캐시 → 결과

// judge.ts (추가 공개)
export function linkedActuators(state: SimState): Set<ToolId>;   // R-12.6 장치 마스크에 드는 작동기(신호가 하나라도 연결된 것)
export function handoverIoU(level: LevelData, scene: Scene, roleId: RoleId, linked?: ReadonlySet<ToolId>): { device: number; role: number }; // R-5.8
export function holdIoU(level: LevelData, scene: Scene, roleId: RoleId, linked?: ReadonlySet<ToolId>): number; // R-7.4b 걸쇠 유지 IoU
//   linked 생략 시 비고정 작동기 전부. 엔진은 linkedActuators(박 시작 상태)를 넘긴다.
export function devicesInWindow(level: LevelData, scene: Scene, partId: PartId): ToolId[]; // 부위 창에 그림자가 닿는 비고정 작동기
//   교대 실패 안내 + R-7.4b 잠금 전 걸쇠 유지 검사의 발동 조건(움직인 작동기가 창에 닿는가) — 후자는 판정에 영향

// levelCheck.ts
export function checkLevel(level: LevelData): string[];           // 문제 목록(빈 배열 = 정상)

// blame.ts (안내 전용 — 판정 값·규칙을 바꾸지 않음, R-12.14)
type BlameSim = Pick<SimResult, 'states' | 'reports'>;   // 같은 계획의 시뮬레이션 결과
export function blameRoleCue(level: LevelData, plan: Plan, sim: BlameSim, roleId: RoleId, opts?: BlameOptions): BlameResult | null;
//   opts: maxSims(기본 8)·untilBeat(F 를 이 박 이하에서 찾음, residual 도 여기까지)·maxSimBeats·residual(기본 true)·trackSuspicion(기본 false)
//   H = 그 역할의 성공한 교대 박(처음부터 장치가 맡은 역할은 0), F = H 뒤 그 역할 부위 큐(required·hold)가 처음 실패한 박.
//   D(devices) = H 박 교대 장치(연결 작동기 중 지정 서브포즈 장면에서 부위 창에 닿는 것·그 신호·바퀴),
//   X(intruders) = F 박 판정 장면(필수 = 지정 서브포즈, 걸쇠 유지 = q0~q3)에서 부위 창에 닿는 D 밖 비고정 작동기·그 신호·바퀴(연결·설치 배우 무관, 큰 우산 포함).
//   후보 = 박 < F 의 받아들여진 stop·start·tune·shift·install·attach 중 D ∪ X 에 닿는 것(via 'device'|'intruder'), 박 내림차순.
//   한도 안에서 최근 비 noop 침입 후보 2개는 반드시 시험(INTRUDER_RESERVE). 같은 값 조정·가동 중 가동·정지 중 정지는 noop.
//   후보를 하나 뺀 계획을 sim.states[후보 박 − 1] 부터 F 까지 다시 진행해 교대가 성공하고 F 까지 그 역할 큐가 모두 통과하면 '고쳐짐' → 첫 고쳐짐 = culprit.
//   결과: culprit, culpritGroup{lead, restatements — F 뒤 untilBeat 전 같은 값 재진술 포함}, residual{beat, kind}(culprit 반사실을 untilBeat 까지
//   이어 가 그 역할이 다시 어긋나는 첫 박), culpritSuspicion{beat, after, ok}(trackSuspicion), devices·intruders·candidates·sims·exhausted·simBeats.
export function probeRelink(level: LevelData, plan: Plan, sim: BlameSim, entryIndex: number, newActuator: ToolId,
  opts?: { roleId?: RoleId; handoverBeat?: number }): RelinkProbe | null;
//   그 attach 의 작동기만 바꾼 계획으로 교대 시도 박까지 다시 진행 — 처방의 '맞는 자리' 판단용.
//   RelinkProbe = { roleId, handoverBeat, attachOk, handoverOk, deviceIoU[], roleIoU[], phaseFix: {wheel, period, phase} | null, anySubposeOk }
//   phaseFix = 실패했을 때 그 연결의 가동 중 바퀴 위상만 바꾼 가정(교대 박 시작 상태)으로 처음 성공한 위상. anySubposeOk = 장치 IoU ≥ 0.80 인 지정 서브포즈가 있었나.
export function blameSuspicion(level: LevelData, plan: Plan, sim: BlameSim, failBeat: number, opts?: SuspicionOptions): SuspicionBlame | null;
//   opts: maxSims(기본 8)·maxSimBeats(판정 진행 박)·maxProbeBeats(교대 보존 검사의 판정 없는 진행 박)·prefer(먼저 시험할 (박, 배우))
//   runs = 의심이 오른 박의 연속 구간, peak = 합이 가장 큰 구간(S = peak.from), focusDevices = 의심 박 실패 부위 창에 닿는 장치 Z.
//   후보 = 박 < failBeat 의 받아들여진 6종 전부 — Z 에 닿는 것 먼저, 각 무리 안에서 박 < S 내림차순 → 박 ≥ S 오름차순.
//   교대를 앞둔 장치의 조정·설치는 빼기 바로 뒤에 값만 바꾼 가정(change), 그 바퀴에 조정이 없으면 빈 칸에 넣는 가정(inserted).
//   '고쳐짐' = failBeat 까지 실패 없음 · failBeat 의심 < 한도 · 교대 보존(원래 성공하던 교대 유지, 편집이 닿은 역할 교대는 성공 — 걸리면 breaks).
//   결과: culprit·after·secured(새로 성공한 교대)·candidates·runs·peak·sims·exhausted·simBeats·probeBeats.
export function probeWheelStart(level: LevelData, plan: Plan, sim: BlameSim, roleId: RoleId, handoverBeat: number, wheel: SourceId,
  opts?: { actors?: ActorId[]; maxSimBeats?: number; relink?: { entryIndex: number; actuators: ToolId[] } }): WheelStartProbe | null;
//   멈춘 바퀴 교대 처방 확인: 교대 전 빈 칸(바퀴가 멈춰 있고 손이 닿고 그 배우가 빈 박)에 '가동'을 넣어 교대가 성공하는 가장 늦은 박(start),
//   없으면 마지막 조정 위상 바꾸기 + 가동(retune), 그래도 없으면 다른 작동기로 옮겨 걸기 + 가동(relinked). 토글 장치는 가동 박 홀짝이 결과를 바꾼다.

// 메시지
export function describeAction(level: LevelData, a: Action): string; // 한국어 한 줄 (engine.ts 또는 별도 파일)
export function rejectMessage(reason: RejectReason): string;          // 한국어
```

**엔진 → UI 문자열 계약**(UI 가 문구를 읽어 처방을 만든다 — 형식을 바꾸면 양쪽을 함께 고친다)
- `HandoverCheck.reason` 꼬리: `` · {부위} 창 안 장치: {항목 ', '} — {처방 ' / '}``.
  - 항목은 `가동 중인 {도구}({칸})` → `바퀴가 멈춘 …` → `연결 안 된 …(장치로 치지 않음)` 순서다(c → b → a).
  - a 는 c 가 없을 때, 또는 교대의 장치 IoU 가 모든 지정 서브포즈에서 0.05 미만일 때만 넣는다(R-12.6).
  - 처방은 `바퀴 주기·위상·장치 자리 확인` / `바퀴 가동(다음 박부터 효력)` / `못·캠 연결` 을 같은 순서로, 중복 없이 붙인다.
  - UI 는 `diagnose.ts` `handoverDeviceHint` 정규식으로 이 꼬리를 읽는다.
- 0.05 는 안내 전용 값이라 `constants.ts` 밖에 두 곳 있다: `engine.ts` `HINT_DEVICE_IOU_NEAR_ZERO`, `diagnose.ts` `NEAR_ZERO_DEVICE_IOU`. 바꿀 때 함께 바꾼다.
- 잠금 뒤 `POST_EXIT_CUE` 메시지는 세 갈래다.
  - 필수 박: '… 큐 실패 — 모양·위상·주기 …'
  - 걸쇠 유지 moved=true: '엉뚱한 박에 움직이는 … 주기·위상·못 …'
  - 걸쇠 유지 moved=false: '… 장치가 직전 자세와 다른 자세로 멈춰 있음: 바퀴 정지·재가동·주기 변경이나 장치 옮기기로 필수 박 동작·자세가 어긋났는지 확인하세요'
- 오차 사건 줄: `오차 +4: 최소 IoU x` 뒤에 ` · 부위 큐 실패(부위)`(필수 박)·` · 제자리 실패(부위)`(빈 박 걸쇠 유지).

그 밖의 보조 재수출(테스트·UI 가 씀): `cellIn`·`polygonBounds`·`shapeAngle`(geom), `rasterizeWindow`·`maskSub` 등(mask), `findRole`·`findPart`(choreo),
`castersMask`(judge), `bowCounts`(engine), `normalizePlan`·`planFrom`(plan), `parseClock`(clock), `boundExitMessage`·`cellLabel`·`josa`(messages),
`stableStringify`·`hashString`(stable). 정확한 목록은 `src/core/index.ts`.

보조 파일: `resolve.ts`(박 해결 1~3단계, scene·engine 공유), `messages.ts`(한국어 문구), `stable.ts`(정렬 JSON·FNV 해시).
UI 전용 설정(소리 켜기)은 SaveData 가 아닌 별도 키 `dragon-last-bus.ui.v1` 에 저장한다(SaveData 는 `dragon-last-bus.save.v1`).

### 성능 목표
- 종합 무대 110박 전체 판정 시뮬레이션: Node 에서 1.5초 이하, 판정 끈 구조 시뮬레이션 50ms 이하.
- UI 는 계획을 고칠 때마다 구조 시뮬레이션(`planIssues`)을 돌리고, 판정 시뮬레이션은 진행·재생 시 한 박씩 계산해 캐시한다.
- 실패 패널 반사실 지목: 사례별 300ms 미만(테스트 고정), 패널 첫 열기 목표 200ms 미만, 같은 계획·실패는 캐시.
  한도: 역할 큐 8회·160박(`DIAG_BLAME_LIMITS`), 의심 반사실 8회·판정 100박·판정 없는 900박(`DIAG_SUSPICION_LIMITS`), 가동 박 시험 800박(`DIAG_RESTART_LIMITS`).
  실측(8단계): 저장 해법·고정물 4~152ms. 해법 + 장치 실수 2~3개로 의심 한도에 닿고 원인이 하나로 정해지지 않는 계획은 첫 열기 243~390ms(헤드리스 Chromium) — 9단계에서 패널 공유 예산으로 다룬다.

## 레벨 (`src/levels/index.ts`)

```ts
export const LEVELS: LevelData[];                 // order 순: rehearsal1(턱 리허설), rehearsal2(엄폐 퇴장), main(종합 무대)
export function getLevel(id: string): LevelData;
export const SOLUTIONS: SolutionSpec[];           // main-A(집게/회전축, 기준 진행표), main-B(부채/캠), 리허설 해법(reference:true — 메뉴에 보임), 대조군·변형(expect:'fail'/'pass')
//   SPEC 의 '레벨 데이터의 참조 입력열' = SOLUTIONS 중 reference:true(main-A·main-B·reh1-A·reh2-A). LevelData 에는 두지 않는다.
```

## UI 구성 (`src/ui`)

- 첫 화면: 제목, **'첫 리허설'**(rehearsal1 부터) / **'계속하기'**(저장된 마지막 레벨·박), 무대 선택.
- 플레이 화면 세 패널을 한눈에(= 첫 화면에 세 패널이 **동시에** 보임, 휴대폰 포함): **관객 스크린**(그림자, 목표 윤곽·누락/돌출 표시 토글), **무대 뒤**(위에서 본 광원·레일·칸·배우·장치·연결선·출구),
  **박자 타임라인**(배우별 트랙, 필수 박 ●/빈 박 ○, 예약 행동 아이콘+글자, 충돌 ⚠, 실패 박 ✕, 마감·50박·현재 박 표시).
  배우 초상: 이름·역할·마감 시각·남은 박·상태(역할 중/자유/퇴장·탑승/놓침) — 색 외에 글자·형상으로 구별.
- 조작: 한 박 진행, 연속 재생/정지, 직전 박 되감기, 배속(1×/2×/4×), 실패 시 원인 패널 + '리허설 복원'.
- 입력: 탭 선택→대상 탭(설치) **과** 드래그(작업대 도구→칸, 배우→칸, 장치→칸) 둘 다.
- 키보드(`a11y.ts`·`play.ts`):
  - 숫자 1·2·3 배우 선택(다시 누르면 해제, `#sr-live` 로 알림).
  - 화살표 = 무대 뒤 후보·후보 목록 이웃·타임라인 칸.
  - Enter 확정. 키보드로 고르면 초점이 다음 단계로 간다(배우 → 분류 → 도구 → 후보 → 다음 박 분류).
  - N(ㅜ, 한글 조합 중 KeyN) = 한 박. 초점과 무관하고, 창·글 입력 칸에서는 무시한다.
  - Space 는 조작 요소 밖(본문·캔버스)과 '한 박' 버튼에서만 한 박이다(다른 버튼 위에서는 그 버튼).
  - P(ㅔ) 재생, Backspace 되감기, Esc 취소·창 닫기.
  - N·Space·P·Backspace·숫자 1~9 와 '한 박'·'재생'·'되감기' 버튼 위 Enter 의 자동 반복(`e.repeat`)을 무시한다(`a11y.ts` `repeatBlocked`).
- 초점 흐름:
  - 화면 전환 직후 초점은 소개 창 안 → 안내 주 버튼('다음') → '행동 바로 건너뛰기'(`skip-action`) 순이다. 첫 화면으로 돌아오면 제목 h1(`title-heading`)으로 간다.
  - 안내가 박 진행 단계(focus `controls` 또는 until beat)로 넘어갈 때 마지막 입력이 키보드면 초점을 '▶ 한 박'으로 옮긴다.
  - 리허설 1 안내가 tap·planned 단계면 박 진행(버튼·N·Space·P)을 보류하고 힌트를 띄운다(`a11y.ts` `tutorialHoldsBeat`). 검수 훅(`__game.step`·`play`)은 막지 않는다.
    보류 중 '▶ 한 박'·'재생'은 `aria-disabled="true"`·title·흐림(`.held`)이고, 힌트는 안내 카드의 `[data-testid=tut-hold][role=status]` 다. 건너뛰기·마치면 즉시 푼다.
    사용자가 시작한 연속 재생('재생'·P·'계속 보기')은 박마다 `holdStopsPlay` 를 보고, 보류 단계에 들어서면 멈추고 힌트를 띄운다(배속 무관).
  - 메뉴 '안내 다시 보기'는 커서 > 0 이면 0박으로 되감고(`tutorialReplayFrom`, 계획 그대로) 시작한다. 지금 계획이 이미 만족하는 planned 단계는
    자동으로 넘긴다(`plannedStepSatisfied`, 마지막 단계 제외, 힌트 `autoPassNote`).
  - 타임라인은 로빙 tabindex(←→↑↓·Home/End·PageUp/Down 10박)다.
  - 모달 창(소개·메뉴·결과·복원·내보내기)은 aria-modal, Tab 가두기, Esc, 연 요소로 초점 복원을 한다. 초점 요소가 비활성·숨김이 되면 `a11y.ts` `rescueOrder`·`controlFallback` 순서로 옮긴다.
  - 겹침 창 호스트의 DOM 자리: 모달이면 플레이 화면 맨 끝, 비모달 실패 패널이면 진행 조작 줄(nav.controls) 바로 앞(도크 안에서는 `display: contents`). 보이는 자리는 position:fixed 로 같다.
- 접근성 구조:
  - 제목: 첫 화면 h1(`title-heading`, tabindex −1). 무대 h1(`play-heading` = 무대 이름) 아래 h2 6개(관객 스크린·무대 뒤·박자 타임라인, 시각적으로 숨긴 배우·행동·진행 조작).
  - 타임라인: grid > row(`.tl-row`, display:contents) > columnheader·rowheader·gridcell. 배우 칸 aria-label 에 현재 박·고른 칸·실패·오차·노출·마감을 넣는다.
  - 분류 버튼: role=group(행동 분류) 안의 button[aria-pressed].
  - 박 진행 알림: 하나뿐인 polite 영역 `#sr-live`(role=status, aria-atomic, `.play` 밖).
  - 모달이 열리면 `.play` 의 자식 중 겹침 창 호스트를 뺀 나머지에 inert 를 걸고, 닫으면 푼다.
  - 실패 패널은 비모달(`role=alertdialog`, aria-modal 없음)이라 inert·Tab 가두기가 없다(터치로 뒤 화면을 볼 수 있음).
    열릴 때 초점은 패널 안 첫 버튼(첫 고칠 것의 [N박 보기])이다. Esc 로 닫을 때 초점이 패널 안이면 연 요소로 돌려주고, Tab 으로 뒤 화면에 나가 있으면 그 자리에 둔다.
    패널 마지막 버튼 다음 Tab 은 '⏮ 되감기'다. 패널이 떠 있는 동안 단축키는 Esc 와 Backspace 만 받는다(`overlayKeyAllowed`, 뒤 화면에 초점이 있어도).
    계획이 바뀌거나 커서가 실패 박 아래로 가면(`failPanelStale`) 그 조작 알림 뒤에 패널을 닫고 `#sr-live` 로 낡은 패널 알림을 낸다(1.2초 지킴).
    초점이 패널 안이었으면 '▶ 한 박'(`controlFallback`)으로. 패널 자신의 직전 박·[N박 보기]·계속 보기·복원은 알림 없이 닫는다.
- 50박 전 마지막 퇴장 뒤에는 승강장, 50박부터 차창 화면. 같은 엔진이 공연을 계속한다.
- 배치 모드 세 가지(`.play` 의 `m-wide`/`m-land`/`m-narrow`, 훅 `__game.ui().mode`):
  - **wide** — 태블릿 가로·데스크톱. 세 패널을 나란히/위아래로 둔다.
  - **land** — 휴대폰 가로(키 ≤ 520px). 왼쪽 스크린·안내·행동 바·조작, 오른쪽 무대 뒤 + 그 아래 **미니 타임라인**. 도크는 흐름 안에 둔다(도면을 가리지 않음).
  - **narrow** — 세로 휴대폰·세로 태블릿. 아래 고정 도크 안(조작 버튼 바로 위)에 **미니 타임라인**, 전체 타임라인은 '⇅ 전체' 버튼으로 아래에서 본다.
- 미니 타임라인(`miniTimeline.ts`, testid `mini-timeline`·`mini-grid`·`btn-mini-all`): 초점 박 주변 6~31박(폭에 따라: 320px 6박 · 360px 7박 · 412px 9박, ⌊(폭−28)/34⌋), 칸마다 ● ○ 예약 글자·⚠ ✕ ◉, 막차·인사 구간·마감선.
  띠를 탭한 가로 위치로 박, 세로 줄로 배우를 고른다.
- 판정 막대의 큐는 `data-cue="required|hold"` 로 구별한다(필수 박 큐 / 빈 박 걸쇠 유지 '제자리').
  hold 실패 항목에는 `data-moved="1|0"`(1 = 빈 박에 움직임, 0 = 멈춘 채 틀린 자세 — `CueCheck.moved`, 0 은 잠금 뒤에만)을 붙인다.
  휴대폰 판정 줄에서는 미리보기 경고(`judge-preview`)를 맨 앞에 둔다.
- 실패 패널(`diagnose.ts` `diagnoseFailure`):
  - 교대 실패 꼬리에 c 와 a 가 함께 있으면(R-12.6 장치 IoU < 0.05), 엉뚱한 못·캠 연결 예약 박을 원인 줄과 첫 고칠 것으로 가리킨다.
    '맞는 자리의 장치'라는 표현은 `probeRelink` 로 그 장치에 다시 걸어 교대가 성공할 때만 쓴다.
    다시 걸어도 실패하면 '창 안의 연결 안 된 장치(…)도 지금 자리로는 맞지 않음(N박 …을 옮겨 걸어도 장치 IoU a/b < 0.80) — 목표 윤곽과 겹치는 칸에 장치를 두고 못·캠 연결'(T2: 0.52/0.51).
    연결 예약을 못 찾거나 계산할 수 없으면 중립 표현 '창 안의 연결 안 된 장치(…)로 옮겨 걸어 보기'.
    다시 걸어도 실패하면 `probeRelink.phaseFix` 가 있으면 '…는 자리는 맞음 — {b}박 {못}을 그 장치로 옮겨 걸고 {바퀴} 위상을 {p}로 조정(교대 전 빈 박)',
    `anySubposeOk` 면 '…는 자리는 맞지만 박자가 맞지 않음 — 옮겨 걸고 바퀴 주기·위상 확인'. 둘 다 아니면 위 T2 문구.
  - 멈춘 바퀴 교대 실패는 `probeWheelStart`(800박) 결과로 다섯 문구(`restartFixText`): 가동만 / 위상 바꾸기 + 가동 / 옮겨 걸기 + 가동 /
    '…어느 빈 박에 가동해도(다음 박부터 효력) N박 교대가 성립하지 않음(계산해 봄)' / 계산 못 함(예전 문구 + 단서). 교대 예약이 없으면 그 박에 교대를 넣어 한 박 계산한다(`noHandoverText`).
  - 교대 뒤 장치가 박자를 놓친 실패에는 `blameRoleCue` 의 culprit 을 첫 지목으로 쓴다(R-12.14). 대상은 잠금 뒤 걸쇠 유지 moved=false, 잠금 뒤 필수 박 큐 실패, 교대 뒤 큐 실패로 오른 의심이다.
    - 원인 줄: '{b}박 {배우}: {행동} — 이 행동을 빼면 {F}박(●) {부위} 큐가 통과함(다시 계산해 확인)'. F 가 걸쇠 유지면 '{F}박(○) {부위} 제자리가 통과함'. culprit 이 정지면 짝 재가동 줄을 둘째로 둔다.
    - 첫 고칠 것: '{부위} 장치는 필수 박(●)마다 움직이고 빈 박(○)엔 그 자세를 지켜야 함 — ' + 행동 종류별 처방 + [b박 보기].
      culprit.via = intruder 면 '{부위} 창에 다른 장치 그림자가 들면 {부위} 큐가(제자리가) 어긋남 — {b}박 {도구} 설치를 빼거나 {부위} 창에 그림자가 닿지 않는 칸에 두기'(옮기기도 같은 꼴).
      residual 이 있으면 끝에 '(이것만 고치면 {r}박(●|○) {부위} 큐에서 다시 어긋남 — 고친 뒤 다시 진행해 확인)'. 사전 설치 역할은 교대 줄 대신 '처음부터 장치가 맡은 {부위}(교대 없음) — …부터 어긋남'.
      정지는 다음 박이 그 역할 필수 박(●)이면 '정지(·짝 재가동)를 빼기', 빈 박이면 '정지를 빼거나 바로 다음 박에 재가동'(짝 재가동이 더 늦으면 '…재가동을 다음 박으로 당기기').
      조정의 '그 전 값'은 후보의 `before` 값이고, 지금 값과 같으면 생략한다. 옮기기는 '원래 자리(…)로 되돌리기'.
    - culprit 이 없으면 같은 값 재조정(noop)을 뺀 'F 직전 마지막 장치·바퀴 행동' 첫 줄 끝에 '(이 행동 하나만 빼서는 고쳐지지 않음 — 여러 행동이 겹쳤을 수 있음)'을 붙인다.
      한도(`DIAG_BLAME_LIMITS` 8회·160박) 때문에 시험하지 못했으면 '(다시 계산 한도를 넘어 확인하지 못함 — …)'.
      같은 값 재진술과 함께 빼면 통과하면(`culpritGroup`, M7 — F 뒤 untilBeat 전 재진술 포함, O4 → 20·22·24박) 묶음 줄 '…둘 다 빼면 … 통과함'[재진술 박 보기]과 '함께 빼기' 처방을 더한다. 그런 행동도 없으면 설치·연결 박.
      묶음도 없으면 첫 고칠 것 끝에 '(이 행동 하나만 바꿔서는 고쳐지지 않을 수 있음 — {F}박 앞 장치 행동들을 함께 확인)'(`mayNotFixText`).
  - 의심 한도 실패: (1) 오차 박에 실패한 역할 첫 둘의 `blameFor`(trackSuspicion) culprit — `culpritSuspicion.ok` 일 때만 →
    (2) `blameSuspicion` culprit: 원인 줄 `suspicionCauseText`, 첫 고칠 것 `suspicionFixText`(값 바꾸기·넣기, 새로 성립한 교대 '…교대도 성립') →
    (3) 일반 문구, [N박 보기] = peak 구간 안 첫 오차·노출 박.
  - MISSED_BUS·SUSPICION·POST_EXIT_CUE 패널에는 실패 박까지 어긋난 다른 역할마다 `otherRoleLines`(최대 2, 같은 (박, 배우) culprit·secured 역할은 뺌)
    '다른 부위도 어긋남: {부위} {F}박(●|○)부터 — {b}박 {배우}: {행동}' 줄을 첫 고칠 것 앞에 넣는다.
    - 표시 순서는 첫 고칠 것(`.diag.fix.lead`) → 원인들 → 나머지 고칠 것(`a11y.ts` `diagDisplayOrder`). 휴대폰에서 첫 고칠 것과 [N박 보기]가 스크롤 없이 보인다(O-16).
    - 같은 계획·같은 실패는 `play.ts` diag 캐시와 `diagnose.ts` `blameFor`·`suspicionFor`(LRU 24)로 한 번만 계산한다(`blameComputeCount`·`clearBlameCache` 는 테스트용).
  교대 전 퇴장 시도는 '🔒 … 먼저 N박(●)에 교대'(testid `still-bound`, `still-bound-go-N`)로 알린다.
- 검수 훅 `window.__game`(debug.ts): `panelsVisible()`(세 패널 화면 가시 비율), `ui()`, `point()`, `load()`, `goto()`, `setPlan()`, `select()`, `planBeat()`, `diagnose()`(실패 패널 줄),
  `backstage()`, `solutions()`, `step()`·`play()`·`pause()`·`rewind()`, `state()`·`report()`·`outcome()`, `inertCount()`(모달 배경 inert 수 — 닫히면 0) 등.
  e2e 는 관측·준비에 쓰고 조작 단언은 실제 탭·키로 한다. 주요 testid: `title-heading`·`play-heading`·`sr-live`·`skip-action`·`judge-preview`·`menu-keys`·`inspect-q-0~3`·`fail-panel`·`diag-go-N`·`btn-fail-rewind`·`btn-fail-restore`·`btn-fail-continue`·`tutorial`·`btn-tut-next`·`btn-tut-skip`·`tut-hold`(보류 중), 클래스 `.diag.fix.lead`·`.held`.
- 휴대폰 세로·가로·태블릿 반응형. DOM 터치 대상 ≥ 44px. 무대 뒤 캔버스 칸은 좁은 폭(320·360px)에서 44px 보다 작을 수 있어 탭 스냅(가장 가까운 후보 칸)으로 보정한다.

## 테스트·검증 명령

- `npm test` — 엔진·UI 단위 + 인수(D1–D6) + 해법 회귀
- `npm run verify` — 저장된 해법을 헤드리스 재생해 기대(통과/실패)와 비교, 박별 요약
- `npm run e2e` — 빌드 미리보기(4173)를 Playwright(Chromium)로 열어 단언하고 스크린샷을 `docs/qa/` 에 덮어쓴다(76항목, 스크린샷 49장). FAIL 이 있으면 종료 1.
  - 대상: 터치 첫 플레이(D6), D1~D5 화면판, 세 패널 동시 표시(P-*, 세 패널 모두 ≥ 60% 아니면 FAIL), 새 규칙 화면판(N-*), 반사실·침입·잔여·의심·다른 부위·위상·사전 설치·가동 박 처방(N-8d·N-8e·N-9c·N-10·N-11~N-14 — 처방대로 고친 계획을 브라우저 엔진으로 다시 계산해 대조), 실패 패널 화면 맞춤(O-16)
  - 대상: 입력(I-*). 키보드·접근성 I-3~I-3i 는 1280×800·iPad Pro 11 가로에서 본다(I-3i 는 Pixel 7 터치도).
  - 대상: 세로/가로 레이아웃(L-*), 콘솔 오류(E-1)
  - 옵션: `--no-shots`, `--no-build`, `--only=d6,drag,d2,main,fail,judge,bound,hold,reh2,d5,layout,keys,a11y,blame,webkit`
