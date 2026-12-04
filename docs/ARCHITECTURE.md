# 아키텍처·인터페이스 계약

규칙은 `docs/RULES.md`, 데이터 형식은 `src/core/types.ts`, 수치는 `src/core/constants.ts`.
**인터페이스와 최종 통합 책임자는 한 명(팀장)**이다. `types.ts`·`constants.ts`·`RULES.md`·이 문서의 수정은 팀장만 한다.
에이전트는 자기 소유 파일만 수정하고, 계약 변경이 필요하면 최종 보고에 "계약 변경 요청"으로 적는다.

## 기술 기본값

TypeScript(strict) · Vite 5 · Canvas 2D · 클라이언트 로컬 저장(localStorage) · Vitest · tsx(스크립트) · 실패 진단 모듈 Web Worker(11단계 — `vite.config.ts` `worker: { format: 'es' }`).
빌드(재재검수 수정 최종 트리 — 팀장 값): 주 JS 450.78kB(gzip 159.75) · 진단 Worker 청크 `diagWorker-*.js` 250.38kB(`gzip -c` 90,350바이트 — 그대로) · CSS 36.64kB(gzip 8.64)(검수 담당 값 450.70kB 는 O-123 칩 이름 고침 전. 재검수 수정 트리 448.86kB 보다 늘어난 것은 재재검수 O-112·O-115 의 a11y 순수 함수와 play.ts 잠금 칩·실패 맥락·초점, 주 JS 만).
재검수 수정 트리(검수 값): 주 JS 448.86kB(gzip 159.06) · 진단 Worker 청크 `diagWorker-*.js` 250.38kB(`gzip -c` 90,350바이트 — 같은 스크립트로 Worker 둘 — 패널 Worker·미리 진단 Worker) · CSS 36.64kB(gzip 8.64).
독립 검수 수정 작업 트리 444.05kB(gzip 157.40) / 249.06kB(`gzip -c` 89,789바이트) / CSS 36.52kB(gzip 8.62) 에서 늘어난 것은 재검수 RV6·RV7·RV9·RV10·RV6 보강(주 JS, CSS `.result-reopen`·`.result-failpanel`)과 RV8 `bowSignalFlow`(진단 코드라 두 청크 모두)이다.
15단계 최종 트리(검수 2회차·검토관 같은 값) 439.56kB(gzip 155.47) / 246.24kB 에서 주 JS +4.49kB(gzip +1.93)·Worker +2.82kB 는 RV3 인사 판정 줄·RV1 노출 처방(진단 코드라 두 청크 모두)과 RV2 잠금 읽기 전용·RV5 결과 창(주 JS)이다.
15단계 기록: 14단계 423.08 / 229.84 / 36.50kB 에서 늘어난 것은 엔진 V1 묶음 눈금·V4 bench·V3 보조와 UI 진단 V2·V3(래치 값·박·묶음 (2′))·V4 창 사실·V5 힌트 확인(검수 1회차 보완 전 빌드 436.12 / 242.79kB — 주 JS·Worker 모두 약 +13kB)·V6 `.diag.fix.partner`(CSS +0.02kB), 그리고 15단계 보완(엔진 `blameRestorePair`·`origSame`, UI 되살리기 묶음 (1′)·Q 96 — 주 JS +3.44·Worker +3.45kB)이다. 진단 코드는 동기 폴백·`__game.diagnose()` 때문에 주 JS 에도 남는다.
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
| `src/core/blame.ts` | 반사실 지목(안내 전용, 판정과 무관): 큐 실패 원인 행동 찾기 `blameRoleCue`(교대 장치 + 침입 장치, 사전 설치 H=0, residual, 값 바꾸기 `culpritChange`), 의심 한도 원인 `blameSuspicion`(교대 보존·값 바꾸기·넣기 가정), 교대 실패 지목 `blameHandover`(고쳐짐 (i) 그 교대 성공 (ii) 원래 성공하던 교대 유지 (iii) 편집 박..교대 박 판정 실패 없음 (iv) 패널 실패 박까지 의심을 원래보다 늘려 의심 한도 실패를 만들지 않음), 다시 걸기·위상 편집 확인 `probeRelink`(`phaseFixAt`), 멈춘 바퀴 가동 박 시험 `probeWheelStart`, 위상 무관 교대 장치 `phaseFreeHandoverDevices`, 패널 공유 예산 `createBlameBudget`·`BLAME_PANEL_BUDGET`·`BLAME_BUDGET_WEIGHTS`. 10단계: 위 모든 편집 처방이 같은 고쳐짐 (i)~(iv)를 확인(`makeVerifier` — 걸린 시험은 `rejected`·`failure`·`raised` 로 남김), 같은 박 동반 실패 `CoFailure`, 값 순서 `requiredMinPeriod`·`tunePeriodOrder`, 교대 후보 장치 `handoverCandidateDevices`·`deviceWindowCells`, 합법 연결 대상 `attachTargets`, 작동기 신호 연결 `signalLinkOf`. 11단계: 모든 편집 처방에 대기 교대의 길 보호(`handoverGuard` (b) — G·O·W, K3·K4), 동반 꼬리 유효성 `CoFix`·`coFixHolds`·`*CoFix`·`CoFailure.stillFixable`, 퇴장 이동 `probeExitMove`·`ExitMoveFix`·`ExitMoveProbe`(K6), 계획 편집 `PlanEditSpec`·`applyPlanEdit`·`handoverCandidateEdit`, 부작용 `newlyRejected`(K7)·`newlyAccepted`·`newlyAcceptedBy`(K7′), `WheelStartProbe.edit`·`foreignRoles`·`linkFirst`, `RelinkProbe.phaseFixEdit`. 12단계: 목표 길(`GoalPath` — 내부)·목표 박 이하 길 밖 새 받아들여짐 `NewAccept.beforeGoal`·`otherGoal`(L1 a), 목표 박 뒤 새 거부 `laterRejected`·`tailCut`(L1 b), 대기 교대 바퀴에서 다른 배우가 처음 맞춘 바퀴 빼기(`tempoOwnedBy` — 내부, L2 a)·걸린 교대 `RoleBreak.origOk`(L2 b), `probeExitMove` (d) 받아들여진 마지막 이동의 경로 바꾸기(L3), 딸린 거부 `NewReject.dep`·잔여 예고 범위 `BlameResult.freshFailure`(L5), 꼬리 분리 `tails` 옵션·`tailFacts`·`TailFacts`(L6). 13단계: 계산 처방의 인사 부위 변화 `bowChangeOf`·`BowScan`·`BowChange`·`BowTally`, `tailFacts` opts.bow → `TailFacts.bowChange`·`bowCut`·`bowExact`(M4 — 머리 창 서명 비교, 머리를 움직이는 작동기 `headMover`·머리 창 분류 `headClassOf`·`bowScanM` 은 내부). 14단계: 두 편집 묶음 `blameHandoverPair`·`HandoverPair`·`HandoverPairBlame`·`HandoverPairOptions`·교대 다가감 `HandoverReach`(`HandoverCandidate.reach`·`HandoverBlame.reach`)·`PAIR_SECOND_SIMS`(16)·`PAIR_FIRSTS`(4), 인사 래치를 막는 연결 둘 `blameLatchPair`·`LatchPairBlame`(N2 — `blameHandover` 는 겉 함수 + 내부 `handoverImpl`(후보 생성 `gen`·묶음 2단계 `PairStage`)로 나눔, 본 계산 결과는 `reach` 말고 그대로). 15단계: 묶음 단계 눈금 `PAIR_COST`(V1 — 내부 계량기 `Meter(budget, scale)`·`spendFixed`, 묶음 단계만 가중 박 × 3/2 + 진전 편집·2단계 보존 검사 고정분), 후보 무리 (7) `'bench'`(V4 — 빠진 작업대 장치 설치 넣기, 내부 `benchGaps`·`windowFacts`)·결과 사실 `HandoverBlame.windowDevices`·`missingBench`, `blameLatchPair` 선택 `LatchPairOptions`{budget, values, maxValues}·`LATCH_PAIR_VALUES`(2)·결과 `valuePair`·`valueTrials`(V3 보조 — '막는 연결 빼기 + 래치 값 바꾸기'), 되살리기 묶음 `blameRestorePair`·`RestorePairBlame`(보완 — 빼기 하나가 잃게 한 교대를 되살리는 둘째 편집, `handoverImpl` 2단계는 '그 교대가 base 를 넣은 진행에서 실패'를 봄), 합류 검사 `origSame`(보완 — `mechDiffers` 로 먼저 거르고 같을 때만 `mechKey` 비교, 결과 불변 — `mechKey`·`mechDiffers` 는 테스트용으로 blame.ts 에서만 내보냄, index.ts 에는 없음) | 엔진 |
| `src/core/index.ts` | 공개 API 재수출 | 엔진 |
| `src/levels/*` | 리허설 2 + 종합 무대 + 해법·대조군 | 콘텐츠 |
| `scripts/verify.ts`, `scripts/render-level.ts` | 헤드리스 검증기, PNG 미리보기 | 콘텐츠 |
| `src/ui/diagWorker.ts` | (11단계 K1) 실패 진단 Web Worker — `computeDiag`·`warmUp`·`nextPending`, `diagnoseFailure` 를 그대로 import 해 같은 줄을 계산, 요청 id·취소, 실패하면 주 스레드 동기 폴백(`play.ts` `DiagWorkerClient`). (12단계 L7) 미리 진단 메시지 `prefetch`(`computePrefetch`·단계마다 쉬며 낡으면 버리는 `prefetchSteps`·가장 새 요청만 `nextPrefetch` — 패널 요청이 먼저)와 복구 확인 `ping`/`pong`. 같은 스크립트로 Worker 둘(`play.ts` 패널 `diagWorker`·미리 진단 `prefetchWorker`). (13단계 M3) 이 파일은 그대로이고, 미리 진단 기다림 경합(보낸 지 `PREFETCH_RACE_MS` 뒤 같은 대기 항목을 패널 Worker 에도 보냄)과 빚진 답 지켜보기(`DiagWorkerClient.owe`)는 `play.ts`·`a11y.ts` 가 맡는다. (14단계 N3) 이 파일은 주석만 바뀌었다 — 미리 진단 Worker 도 진단 요청(`{ type: 'diag' }`)을 같은 `computeDiag` 로 처리하므로(`nextPending`·`nextPrefetch` 는 서로의 자리를 건드리지 않음) 대칭 경합(miss 패널을 보낸 지 `PREFETCH_RACE_MS` 뒤 미리 진단 Worker 에도 보냄)은 `play.ts`·`a11y.ts` 가 맡는다. `diagnose.ts` 는 Worker 에서도 import 되므로 DOM·window 를 쓰는 import 를 넣지 않는다. 진단 입력이 늘면 `play.ts` `postDiag`·`sendPrefetch` 와 `DiagRequest`·`DiagPrefetchRequest`·`computePrefetch` 를 함께 고친다 | UI |
| `src/ui/*`, `index.html`, `public/*` | 화면·입력·렌더·저장 | UI |
| `tests/core.*.test.ts` | 엔진 단위 테스트(감사 회귀 `core.audit`, 4~14단계 규칙 고정 `core.rules4`~`core.rules14` 포함 — rules9 94개·rules10 89개·rules11 106개·rules12 85개·rules13 19개·rules14 19개·rules15 18개 — rules14 는 15단계 V1 묶음 눈금으로 몫 기대만 바꿈(`Q_FIX` 96·M5 몫 6)) | 엔진 |
| `tests/fixtures/*` | 엔진 테스트 고정물(미니 레벨 `miniLevel.ts`, 걸쇠 유지·장치 마스크 독립 판정기 `holdOracle.ts`, 지목 재현 계획·F·기대 지목 `o12Plans.ts`·`blamePlans.ts`(7단계 `BLAME_CASES`, 8단계 `BLAME8_CASES`·`RELINK_PHASE_CASES`, 보완 `B1_*`·`B2_*`·`IC`·손 셈 근거 `SUPP8_WHY`, 9단계 `R144_ITEMS`·`R155_ITEMS`·`R31_ITEMS`·`B1_PHASE_CASES`·`HANDOVER9_CASES`·`PHASEFIXAT_CASES`·`HOLD_MOVED_CASES`·`LATENCY9_CASES`, 9단계 보완 `R211_ITEMS`·`R211_CASE`, 10단계 `WHEELSRC10_CASES`·`PHASEFIX10_CASES`·`VALUE10_CASES`·`R80_ITEMS`·`R80_CASE`·`WHEELSRC10_J2`·`WHY_WHEELSRC10_J2`·`J2_CASES`, 11단계 `K3_CASES`·`K4_CASES`·`K6_CASES`·`K7_O47_ITEMS`·`K7_X46_ITEMS`·`WHY_K7`·도우미 `solItems`, 11단계 보완 `K7P_CASES`·`K7P_MEANS_ITEMS`, 12단계 `L1_YY42_ITEMS`·`L1_YY42_OLD_EDIT`·`WHY_L1_YY42`·`L2_CASES`(`L2Case`)·`L3_CASES`·`L3_RUN_EXIT`·`L5_X89_ITEMS`·`WHY_L5_X89`, 13단계 M4 `M4_CASES`(`M4Case` — Y117·YY65)·`M4_R185_EXPECT`, M6 `M6_DEP3_ITEMS`·`M6_DEP4_ITEMS`·`M6_L2_LOST_ITEMS`·`M6_L2_BLOCKED_ITEMS`·`WHY_M6_L2`·`M6_K5_REJECT_ITEMS`·`M6_K5_LOST_ITEMS`·`M6_LATCH_ACTION`·`M6_FRESH_ITEMS`, 14단계 N2 `N2_CASES`(`N2Case` — WW0·WW5·WW13·WW16·YY42s3·T19·Y33s2·Y250s2, 진전·둘째 편집·장치 IoU 손 셈 why)·못 찾는 꼴 `N2_WW2_ITEMS`·`N2_WW29_ITEMS`·`N2_WW29S2_ITEMS`·인사 래치 묶음 `N2_M5_ITEMS`, 15단계 V4 `V4_CASES`(`V4Case` — O2_10·O2_4·O2_16·O2_17, 빠진 장치·묶음·손 셈 why)·못 찾는 꼴 `V4_O2_11_ITEMS`·`V4_O2_12_ITEMS`, V3 보조 `V3_PAIR_CASES`(`V3PairCase` — V_4·V_37), 보완 `Q15_LOST_CASES`(`Q15LostCase` — Q 96 으로 되찾은 묶음 다섯 OO37·W2_30·O2_48·T3_40·D_2s2)·`RESTORE_CASES`(`RestoreCase` — W2_2s2 되살리기·OO44s3 음성)), 교대 처방 T1·경계 계획 `o9Plans.ts`). UI 테스트도 import 하므로 고치면 UI 테스트도 함께 돌린다(e2e 는 같은 항목을 스크립트 안에 다시 적음) | 엔진 |
| `src/ui/*.test.ts` | UI 순수 함수 단위 테스트(진단 테스트는 엔진 고정물 `tests/fixtures/*Plans.ts` 를 읽음 — `diagnose.test` 329개·`a11y.test` 121개(재재검수 O-112 5·O-115 5 포함)) | UI |
| `tests/acceptance.*.test.ts`, `scripts/e2e.mjs`, `docs/QA.md`, `docs/qa/*.png` | 인수 테스트(`acceptance.D6` 161개 — 14단계 135 + 15단계 D6-t 24개(검수 1회차 17 + 2회차 7) + 재검수 RV8 2)·검수 기록·스크린샷 | 검수 |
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
// 노출(R-3.4): 몸 픽셀 가운데 그림자 개수가 1(자기 몸뿐)인 픽셀 = 다른 실제 그림자(장치·세트·역할 소품·다른 배우)에 가려지지 않은 픽셀.
// 목표 윤곽 T 는 엄폐물이 아니다(독립 검수 RV1 — 15단계(75cbe48)까지는 'T 밖이면서 자기 몸뿐'만 노출로 셌다. judge.ts 판정 조건 한 줄·주석만 바뀜)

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
//         ·budget(패널 공유 예산 BlameBudget)·changes(기본 true — false 면 값 바꾸기 시험 안 함)·coFixes(11단계 K3 — 동반 실패의 원래 처방, 주면 coFailures[].stillFixable)
//         ·tails(12단계 L6 — 기본 true, false 면 꼬리(동반 stillFixable·목표 뒤 새 받아들여짐·목표 뒤 새 거부)를 계산하지 않음 → 나중에 tailFacts)
//   H = 그 역할의 성공한 교대 박(처음부터 장치가 맡은 역할은 0), F = H 뒤 그 역할 부위 큐(required·hold)가 처음 실패한 박.
//   D(devices) = H 박 교대 장치(연결 작동기 중 지정 서브포즈 장면에서 부위 창에 닿는 것·그 신호·바퀴),
//   X(intruders) = F 박 판정 장면(필수 = 지정 서브포즈, 걸쇠 유지 = q0~q3)에서 부위 창에 닿는 D 밖 비고정 작동기·그 신호·바퀴(연결·설치 배우 무관, 큰 우산 포함).
//   후보 = 박 < F 의 받아들여진 stop·start·tune·shift·install·attach 중 D ∪ X 에 닿는 것(via 'device'|'intruder'), 박 내림차순.
//   한도 안에서 최근 비 noop 침입 후보 2개는 반드시 시험(INTRUDER_RESERVE). 같은 값 조정·가동 중 가동·정지 중 정지는 noop.
//   후보를 하나 뺀 계획을 sim.states[후보 박 − 1] 부터 F 까지 다시 진행해 교대가 성공하고 F 까지 그 역할 큐가 모두 통과하면 '고쳐짐' → 첫 고쳐짐 = culprit.
//   9단계: 고쳐진 후보도 그 역할을 뺀 교대 보존 검사(위상 무관 교대 장치 — 원래 성공하던 교대 유지, 대기 역할 장치에 닿으면 그 교대 성립)를
//   통과해야 culprit(걸리면 후보 breaks = {roleId, beat}, fixes = false). 검사는 residual·의심 이어 가기보다 먼저 한다.
//   빼기·묶음으로 못 찾으면 같은 항목의 값만 바꾼 시험(조정 = 같은 주기 다른 위상 오름차순 → 다른 허용 주기, 설치·옮기기 = 다른 칸 가까운 순) → culpritChange.
//   결과: culprit, culpritGroup{lead, restatements — F 뒤 untilBeat 전 같은 값 재진술 포함}, culpritChange(BlameCandidate & {change}),
//   residual{beat, kind}(culprit → 묶음 → culpritChange 순으로 처음 있는 것의 반사실을 untilBeat 까지 이어 가 그 역할이 다시 어긋나는 첫 박),
//   residualExhausted(예산으로 멈춤 — residual = null 은 '모름'), culpritSuspicion{beat, after, ok}(trackSuspicion — 예산으로 끊기면 null),
//   devices·intruders·candidates·sims·exhausted·simBeats.
//   10단계 [J1]: 교대 전 편집이 F 에서 고쳐지면 그 박부터 판정 진행으로 한 번 더 확인한다 — (iii) F 까지 새 실패 없음(후보 failure),
//   (iv) 패널 실패 박까지 의심 앞당김 없음(후보 raised). residual:false(원인 줄)면 (i)(ii) 만 확인(raisedUnchecked·failureUnchecked).
//   [J3] 조정 주기는 tunePeriodOrder(역할 필수 박 최소 주기 requiredMinPeriod 의 배수 먼저, 지금 주기 먼저·위상 오름차순), 같은 항목의 고쳐진 값은
//   잔여 없음 > 잔여가 가장 늦음 > 먼저 시험 순. [J4] 결과 coFailures(trackSuspicion 이면 SUSPICION 제외).
//   11단계: 결과 edit(PlanEditSpec — 지목 편집 전체)·newlyRejected(K7)·newlyAccepted(K7′), 후보 BlameCandidate.newlyRejected. 교대 보존 검사는 아래 '11단계 교대 길'.
//   12단계: 결과 laterRejected·tailCut(L1 b — 꼬리를 계산했을 때만), newlyAccepted 앞쪽에 목표(F) 이하 길 밖 새 받아들여짐(beforeGoal), newlyRejected 에 딸린 거부(dep),
//   freshFailure(L5 — 지목 반사실에서 F 뒤 패널 박 Fp 까지 처음 난 새 실패 중 이 역할 자신의 퇴장 뒤 큐 실패가 아닌 것. residual 은 이 역할 큐의 다시 어긋남만이라
//   UI 는 둘 중 이른 것을 예고 — X89. 확인하지 못했으면 null).
export function probeRelink(level: LevelData, plan: Plan, sim: BlameSim, entryIndex: number, newActuator: ToolId,
  opts?: { roleId?: RoleId; handoverBeat?: number; budget?: BlameBudget; untilBeat?: number; coFixes?: readonly CoFix[]; tails?: boolean }): RelinkProbe | null;
//   그 attach 의 작동기만 바꾼 계획으로 교대 시도 박까지 다시 진행 — 처방의 '맞는 자리' 판단용.
//   RelinkProbe = { roleId, handoverBeat, attachOk, handoverOk, deviceIoU[], roleIoU[], phaseFix: {wheel, period, phase} | null,
//                   phaseFixAt: { beat, actor, kind: 'change'|'insert', period, phase, entryIndex } | null, anySubposeOk, exhausted }
//   phaseFix = 실패했을 때 그 연결의 가동 중 바퀴 위상만 바꾼 가정(교대 박 시작 상태)으로 처음 성공한 위상 — 안내용 가정이라 처방에 쓰지 않는다.
//   phaseFixAt(9단계) = 옮겨 걸기와 함께 교대 전 그 바퀴의 마지막 조정 값을 바꾸거나(위상 오름차순) 가장 늦은 합법 빈 칸에 조정을 넣은 실제 계획을
//   다시 계산해 교대가 성공한 편집 — 처방은 이것만 쓴다. anySubposeOk = 장치 IoU ≥ 0.80 인 지정 서브포즈가 있었나. exhausted = 예산으로 다 못 함.
//   10단계: opts.untilBeat(기본 패널 박). phaseFixAt 은 고쳐짐 (i)~(iv)를 모두 통과한 편집만 — phaseFixCheck(EditCheck),
//   (i)만 되고 걸린 편집은 phaseFixRejected(PhaseFixAt & EditReject, 앞 4개). 11단계: phaseFixEdit(PlanEditSpec | null), phaseFixCheck 에 newlyRejected·newlyAccepted.
export function blameSuspicion(level: LevelData, plan: Plan, sim: BlameSim, failBeat: number, opts?: SuspicionOptions): SuspicionBlame | null;
//   opts: maxSims(기본 8)·maxSimBeats(판정 진행 박)·maxProbeBeats(교대 보존 검사의 판정 없는 진행 박)·prefer(먼저 시험할 (박, 배우))·budget·coFixes(11단계)
//   runs = 의심이 오른 박의 연속 구간, peak = 합이 가장 큰 구간(S = peak.from), focusDevices = 의심 박 실패 부위 창에 닿는 장치 Z.
//   후보 = 박 < failBeat 의 받아들여진 6종 전부 — Z 에 닿는 것 먼저, 각 무리 안에서 박 < S 내림차순 → 박 ≥ S 오름차순.
//   교대를 앞둔 장치의 조정·설치는 빼기 바로 뒤에 값만 바꾼 가정(change), 그 바퀴에 조정이 없으면 빈 칸에 넣는 가정(inserted).
//   '고쳐짐' = failBeat 까지 실패 없음 · failBeat 의심 < 한도 · 교대 보존(원래 성공하던 교대 유지, 편집이 닿은 대기 역할의 위상 무관 교대 장치
//   (`phaseFreeHandoverDevices`)에 닿으면 그 교대는 성공 — 걸리면 breaks).
//   결과: culprit·after·secured(새로 성공한 교대)·candidates·runs·peak·sims·exhausted·simBeats·probeBeats·coFailures(10단계 J4).
//   11단계: 결과 edit·newlyRejected·newlyAccepted, 후보 SuspicionCandidate.newlyRejected. 교대 보존은 아래 '11단계 교대 길'(위상 무관 장치에 더해 그 역할 자신의 장치 O·바퀴 W).
//   12단계: opts.tails(L6), 결과 laterRejected·tailCut(L1 b), breaks: RoleBreak(origOk — L2 b).
export function probeWheelStart(level: LevelData, plan: Plan, sim: BlameSim, roleId: RoleId, handoverBeat: number, wheel: SourceId,
  opts?: { actors?: ActorId[]; maxSimBeats?: number; relink?: { entryIndex: number; actuators: ToolId[] }; budget?: BlameBudget; untilBeat?: number;
           coFixes?: readonly CoFix[]; tails?: boolean }): WheelStartProbe | null;
//   멈춘 바퀴 교대 처방 확인: 교대 전 빈 칸(바퀴가 멈춰 있고 손이 닿고 그 배우가 빈 박)에 '가동'을 넣어 교대가 성공하는 가장 늦은 박(start),
//   없으면 마지막 조정 위상 바꾸기 + 가동(retune), 그래도 없으면 다른 작동기로 옮겨 걸기 + 가동(relinked). 토글 장치는 가동 박 홀짝이 결과를 바꾼다.
//   10단계 [J1]: start·retune·relinked 는 고쳐짐 (i)~(iv)를 모두 통과한 것만(결과 check: EditCheck). (i)만 되고 걸린 시험은
//   rejected: WheelStartReject[](kind start|retune|relink, why breaks|failure|raised, 앞 4개). 같은 앞 편집을 공유하는 시험은 앞 진행을 한 번만 한다.
//   11단계: 결과 edit(고른 편집 전체 — start = 가동 put, retune = 조정 put + 가동 put, relinked = 연결 put + 가동 put)·
//   foreignRoles(K4 — 이 바퀴를 자기 바퀴로 쓰는 다른 역할: 그 역할 배우가 처음 맞춘 바퀴 ∪ 그 역할 장치에 신호를 건 바퀴)·
//   linkFirst(K4 — 이 역할 자신의 받아들여진 연결이 foreignRoles 의 바퀴에 걸림: UI 는 멈춘 바퀴 갈래보다 blameHandover(opts.wheelStart)를 먼저).
//   부작용 있는 고쳐짐(check.newlyRejected ≠ ∅)은 부작용 없는 것이 없을 때만 고른다(K7).
export function blameHandover(level: LevelData, plan: Plan, sim: BlameSim, roleId: RoleId, handoverBeat: number,
  opts?: { budget?: BlameBudget; maxSims?: number /* 24 */; untilBeat?: number; wheelStart?: WheelStartProbe | null; coFixes?: readonly CoFix[]; tails?: boolean }): HandoverBlame | null;
//   (9단계) 원래 계획에서 실패한 교대(그 박에 그 역할 교대 판정이 실패)를 고치는 편집 하나. null = 교대 판정 없음·성공·박 범위 밖.
//   대상 G = 그 교대의 위상 무관 교대 장치 + 신호·바퀴. 후보 = ① 교대 박 전에 받아들여진 6종 중 G 에 닿는 행동(박 내림차순, 항목마다 빼기 → 값 바꾸기)
//   ② 조정이 없는 G 바퀴는 가장 늦은 합법 빈 칸 2곳에 조정 넣기 ③ 멈춘 바퀴는 opts.wheelStart(probeWheelStart retune) 재사용(alsoStart).
//   '고쳐짐' = (i) 판정 없는 반사실에서 그 교대 성공 (ii) 원래 성공하던 교대 유지 (iii) 편집 박..교대 박 판정 진행에 실패 없음
//   (iv) 판정 진행을 untilBeat 까지 이어 간 첫 실패 박에 의심 한도 실패가 있고 그 박 의심이 원래 판정보다 높으면 고쳐짐 아님(raised).
//   부위 큐 실패는 거르지 않고 residual 로 예고(원래 진행에서는 판정되지 않았을 수 있어 편집이 만든 것인지 확인할 수 없음).
//   10단계 [J2]: 대상은 G 와 후보 장치 C(handoverCandidateDevices — 어떤 칸·자세로든 부위 창에 닿을 수 있는(deviceWindowCells) 비고정 작동기 중
//   교대 전 계획이 설치·옮기기·연결(거부 포함)한 것·그 역할 배우의 처음 작업대 장치·사전 배치 장치). 후보 무리(HandoverGroup) 순서:
//   rejected(거부된 그 역할 항목 고치기) → device(G 항목 빼기·값 바꾸기, 의심스러운 연결은 연결 값까지 맨 앞) → insertTune → wheelStart →
//   link(연결 한 칸 바꾸기) → outside(창 밖 장치 칸·연결) → insert(빠진 설치·연결·옮기기 넣기) → move(같은 배우 교대 전 빈 박으로 옮기기, 예산이 남을 때)
//   → (15단계 V4) bench(빠진 작업대 장치 설치 넣기 — 앞 무리로 못 찾았을 때만, 부작용 처방 fallback 보다는 앞, 시험 수 상한 maxSims 밖·예산만 봄).
//   같은 항목 값은 J3 로 고른다. 고쳐짐은 (i)~(iv), 패널 실패 박의 동반 실패는 새 실패로 세지 않는다(J4 — residual.coFailure, coFailures).
//   HandoverCandidate = BlameStepCandidate & { removed, change: HandoverChange | null, inserted, alsoStart, handoverOk, handoverAt, breaks, failure, raised,
//                       group: HandoverGroup, rejectedReason?, residual?, residualCut? }
//   HandoverChange = {kind:'tune', period, phase} | {kind:'install'|'shift', cell} | {kind:'start'}
//                  | {kind:'attach', tool, source, actuator, changed: ('tool'|'source'|'actuator')[]} | {kind:'move', toBeat}
//   HandoverBlame = { roleId, handoverBeat, actorId, devices, candidateDevices, candidates, culprit, handoverOk,
//                     residual{beat, reason, roleId?, actorId?, coFailure?} | null, residualExhausted, coFailures, sims, judgedSims, simBeats, judgedBeats, exhausted,
//                     edit(11단계 — PlanEditSpec | null, handoverCandidateEdit(culprit) 와 같음), newlyRejected(K7), newlyAccepted(K7′),
//                     windowDevices?: ToolId[], missingBench?: ToolId[] (15단계 V4 — 예산 없는 계산 사실, 엔진은 늘 채움·조기 exhausted 반환에도) }
//   HandoverCandidate 에도 newlyRejected. 11단계: 모든 무리를 다 본 뒤 부작용 없는 고쳐짐이 없을 때만 부작용 있는 고쳐짐을 culprit 로(K7).
//   (3b) outside 무리에 '창에 닿던 장치를 창 밖 칸으로 옮긴 옮기기 빼기'를 더함(O-47 — 리허설 1 '6박 빨래집게 옮기기를 빼기').
//   12단계: opts.tails(L6 — false 면 안에서 부르는 probeWheelStart 도 tails:false), 결과 laterRejected·tailCut(L1 b), HandoverCandidate.breaks: RoleBreak(origOk).
//   14단계 [N2]: HandoverCandidate.reach?: HandoverReach — (i) 판정 없는 시험이 원래 진행과 합류하지 않고 T 까지 가서 교대가 실패했을 때만(그 진행에서 읽음, 예산 안 씀),
//   HandoverBlame.reach?: HandoverReach — 원래 계획의 다가감(엔진은 늘 채움). 지목·시험 순서·쓴 양은 13단계와 같다(1528목표 × 3설정 비교 — reach 말고 차이 0).
//   15단계 [V4]: HandoverGroup 에 'bench' — 대상 = 그 역할을 쥔 배우의 처음 작업대 작동기 가운데 그 부위 창에 닿을 칸이 있는 비고정 장치(후보 장치 C 순)인데, 그런 장치가 T 박 시작에 하나도 무대에 없고
//   그 장치의 설치 항목이 계획 어디에도 없으며 T 전 연결·옮기기 항목도 그 장치를 쓰지 않는 것(benchGaps — 그 역할 몫 장치가 하나라도 놓였으면 []).
//   넣을 박 = 그 역할 몫 첫(래치 아닌) 연결 박 fB 앞의 가장 늦은 합법 빈 칸 INSERT_SLOTS(2)곳(그 배우 먼저 → 레벨 배우 순, 그 박에 그 장치를 작업대에 가진 배우), 없으면 T 앞 —
//   칸은 그 박에 할 수 있는 설치 가운데 창에 닿는 칸(부위 정본 칸 열 먼저, INSERT_CELLS 3). 후보 = { inserted: true, change: { kind: 'install', cell }, group: 'bench' }.
//   windowDevices = T 박 시작에 그 부위 창에 닿는 칸(deviceWindowCells)에 놓인 비고정 작동기(level.tools 순), missingBench = benchGaps(level.tools 순).
//   말뭉치 blameHandover 5106호출(본 예산 64·꼬리 끔) 대조: 다른 121 은 모두 bench 후보가 뒤에 붙은 것뿐(지목·exhausted 바뀜 0).
export function phaseFreeHandoverDevices(level: LevelData, plan: Plan, states: readonly SimState[], roleId: RoleId, beat: number): BlameDevices;
//   (9단계 H1) 교대 박 T 시작 상태 states[T−1] 에서 신호가 걸린 비고정 작동기 가운데, 실제 T 박 q0~q3 장면에서, 또는 그 작동기의 동력 바퀴 하나만
//   '가동 중·위상 p'(p = 0..주기−1)로 둔 가정 장면에서 부위 창에 그림자가 닿는 것 + 그 못·캠·바퀴. 멈춘 바퀴도 가동 가정, 래치만 걸린 작동기는 실제 장면만.
//   R-6.2 카운터 c = (T + 위상) mod 주기 이므로 위상 0..주기−1 이 그 바퀴가 T 박에 낼 수 있는 자세 전부다(과거 한 주기 합집합은 멈춤·방금 설치를 놓침).
export interface BlameBudget { limit: number; used: number; exhausted: boolean }
export const BLAME_BUDGET_WEIGHTS: { judged: 1; structural: 1/32; scene: 1/8 };   // 가중 진행 박: 판정 1박 · 판정 없는 1박(합류 검사 포함) · 가정 장면 1개
export const BLAME_PANEL_BUDGET = 48;                                       // 엔진 기본값. UI 패널 예산은 diagnose.ts DIAG_PANEL_BUDGET = 64(12단계 L7 c)
export function createBlameBudget(limit = BLAME_PANEL_BUDGET): BlameBudget;
// 10단계 도우미·형
export function requiredMinPeriod(role): number;                               // 필수 박 집합이 d 박마다 되풀이되는 최소 d(턱 4·꼬리 2·날개 4)
export function tunePeriodOrder(level, wheelId, current, roleId): number[];    // 조정 주기 시험 순서(d 의 배수 먼저 — R-6.2 카운터)
export function deviceWindowCells(level, toolId, partId): CellRef[];           // 그 작동기가 부위 창에 그림자를 닿게 할 수 있는 칸
export function handoverCandidateDevices(level, plan, states, roleId, beat): BlameDevices;  // 교대 후보 장치 C
export function attachTargets(level, state, actorId, beat, tool, opts?: { source?; actuator? }): { source; actuator }[]; // 그 배우가 그 박에 걸 수 있는 연결
export function signalLinkOf(level, plan, sim, actuatorId, beat): SignalLink | null; // 그 작동기에 신호를 건 연결(계획 항목 또는 사전 연결)
//   형: CoFailure{beat, reason, roleId?, actorId?, stillFixable?(11단계)} · EditCheck{breaks: RoleBreak | null, failure, raised, residual, coFailures, cut, newlyRejected(11단계), newlyAccepted?(11단계 보완),
//       laterRejected?·tailCut?(12단계 L1 b — 꼬리를 계산했을 때만)}
//       · EditReject{why, breaks: RoleBreak | null, failure, raised}
//       · WheelStartReject · SignalLink{kind 'plan'|'preinstalled', tool, type, source, actuator, entryIndex, beat, actor} · HandoverGroup
//   (9단계 H2) 실패 패널 하나(그 박의 실패 전부)의 모든 반사실·가정 시험이 같은 객체를 나눠 쓴다. 시험마다 최대 비용을 미리 보고 넘으면 하지 않고
//   exhausted(뒤 후보가 짧을 수 있어 계속 봄). F 뒤 이어 가기는 박마다 보고 멈추면 '모름'. 꼭 필요한 작은 계산은 남은 예산과 무관하게 세어 한도를 약 2 넘을 수 있다.
//   가중치는 Node 실측 회귀(ms ≈ 1.39·판정 박 + 0.046·판정 없는 박 + 0.14·장면)로 정했고 2의 거듭제곱 분수라 합이 정확하다(결정성).
// 11단계 도우미·형(K3·K4·K6·K7, 보완 K7′)
export interface PlanEditSpec { drop: { beat; actor }[]; put: { beat; actor; action }[] }  // 처방 하나의 계획 편집(박 옮기기 = drop + put, 같은 키면 put 이 이김)
export function applyPlanEdit(plan: Plan, e: PlanEditSpec): Plan;                 // 순수 — 모든 처방 결과의 edit 를 처음부터 다시 계산할 때
export function handoverCandidateEdit(c: HandoverCandidate): PlanEditSpec;        // blameHandover 후보의 편집(결과 edit 와 같음)
export type EditGoal = { kind: 'handover'; roleId; beat } | { kind: 'board'; actorId; beat } | { kind: 'roleCue'; roleId; beat } | { kind: 'suspicion'; beat };
export interface CoFix { failure: { reason; roleId?; actorId? }; edit: PlanEditSpec; goal: EditGoal }   // 동반 실패 하나의 원래 처방
export function coFixHolds(level, plan, sim, edit: PlanEditSpec, coFix: { edit; goal }, opts?: { budget? }): boolean | null;
//   (K3) 두 편집을 함께 적용해도 둘째 처방의 목표가 이뤄지나. 같은 (박, 배우)를 서로 다르게 고치면 false, 예산이 모자라면 null.
//   handover·board 는 판정 없는 진행, roleCue·suspicion 은 판정 진행으로 확인. 결과 CoFailure.stillFixable 과 같은 값.
export function handoverCoFix(hb: HandoverBlame | null): CoFix | null;           // 엔진 결과 → CoFix(지목이 없으면 null)
export function wheelStartCoFix(p: WheelStartProbe | null, actorId: ActorId): CoFix | null;
export function exitMoveCoFix(p: ExitMoveProbe | null): CoFix | null;
export function roleCueCoFix(br: BlameResult | null): CoFix | null;
export function suspicionCoFix(sb: SuspicionBlame | null): CoFix | null;
export interface NewReject { beat; actor; action; reason; dep? }  // (K7) 편집 밖 항목 중 원래 받아들여지다 편집 첫 박..목표 박에서 새로 거부된 행동(12단계 laterRejected 는 목표 박 뒤)
//   dep(12단계 L5 딸린 거부): 대상 작동기를 편집이 놓거나 치우거나 옮김(편집 행동 가운데 그 작동기의 설치·옮기기) — 강등 사유 아님, UI '(그러면 …도 대상이 없어 거부됨)'
export interface NewAccept { beat; actor; action; origReason; beforeGoal?; otherGoal? }  // (K7′) 편집 밖 장치 행동 중 원래 거부되다 받아들여지는 행동
//   beforeGoal(12단계 L1 a): 목표 박 이하·목표 길 밖(없으면 목표 박 뒤 — K7′). otherGoal: { kind: 'handover'; roleId } | { kind: 'bow' } — 다른 목표의 제 계획(강등 안 함), 없으면 교란(강등).
//   처방 결과 newlyAccepted 는 beforeGoal(박 순)이 앞, 목표 뒤(꼬리)가 뒤.
export function newlyAcceptedBy(level, plan, sim, edit: PlanEditSpec, goalBeat: number, opts?: { budget? }): NewAccept[];  // EditCheck.newlyAccepted 와 같은 잣대
export interface ExitMoveFix { kind: 'move'|'path'|'insert'; entryIndex; beat; actor; toBeat; action; before; rejectedReason; boardBeat }  // 12단계 (d): 'path' 이고 rejectedReason null = 받아들여진 이동을 바꿈
export interface ExitMoveProbe { actorId; deadline; handoverBeat; fix: ExitMoveFix | null; check: EditCheck | null; edit: PlanEditSpec | null;
                                 rejected: (ExitMoveFix & EditReject)[]; tries; simBeats; exhausted }
export function probeExitMove(level, plan, sim, actorId, failBeat, opts?: { budget?; untilBeat?; maxTries?; coFixes?; tails? }): ExitMoveProbe | null;
//   (K6) 교대를 마쳤거나 역할이 없는 배우의 막차 놓침: 그 배우 이동 항목 하나를 (a) 앞 빈 박으로 당기기 → 뒤 빈 박으로 미루기(항목마다 최대 3박)
//   (b) 거부된 이동을 그 박에 할 수 있는 출구에 가까운 이동으로(최대 3) (c) 빠진 이동 넣기(최대 2곳)
//   (d)(12단계 L3) 마감 이하의 받아들여진 마지막 이동(교대 뒤, 늦은 박부터 EXIT_LAST = 2개)을 그 박에 할 수 있는 이동 가운데 원래 도착점보다 출구에 가까운 것으로
//   ((b) 와 같은 잣대 — 거리 → 걷기 먼저 → 짧은 경로, 엔진이 받아들인 이동이라 증거가 가장 약해 맨 뒤 — main-late-maknae·dul·mat). 고쳐짐 = 마감 이하 탑승(판정 없는 진행)·(ii) 교대 보존·
//   (iii)·(iv) 마감 박까지 판정 진행, K7. null = failBeat ≠ 마감 박·그 박에 그 배우 MISSED_BUS 없음·마감 박 시작에 아직 역할을 쥠(교대 처방의 몫).
//   coFixes?: readonly CoFix[] 는 BlameOptions·SuspicionOptions·HandoverBlameOptions·probeWheelStart·probeRelink·probeExitMove 옵션 공통 — 주면 coFailures 마다 stillFixable.
//   tails?: boolean(12단계 L6)도 같은 여섯 옵션 공통 — 기본 true, false 면 꼬리(동반 stillFixable·목표 뒤 newlyAccepted·laterRejected)를 건너뜀(목표 이하 newlyRejected·beforeGoal·residual 은 고르는 순서·(iv)에 쓰이므로 본 계산에 남음).
//   11단계 교대 길(K3·K4 — handoverGuard (b), 모든 편집 처방 blameRoleCue·blameSuspicion·blameHandover·probeWheelStart·phaseFixAt·probeExitMove 공통):
//   편집 첫 박 뒤 판정된 대기 교대(원래 실패 포함) R′(T′)의 길 = G(위상 무관 교대 장치 중 다른 역할 작업대 장치를 뺀 것과 그 동력 바퀴)
//   ∪ O(R′ 배우가 T′ 전 못·캠으로 신호를 걸려 한 후보 장치 — 거부된 연결 포함, 없으면 그 배우가 설치·옮긴 후보 장치)
//   ∪ W(R′ 배우가 처음 맞춘 바퀴(firstPreparer) ∪ T′ 박 시작에 O 장치에 신호를 건 동력 바퀴). 12단계 L2 (a): G 바퀴·O 장치에 걸린 동력 바퀴에서 다른 배우가 처음 맞춘 바퀴는 뺀다
//   (tempoOwnedBy — R-6.2 박자는 처음 맞춘 배우의 준비, W6·W24·W26·W55·YY69. K4 원래 목표 Q53·Q72·Y220·Y259 는 날개 바퀴를 맏이가 처음 맞춰 그대로 막힘). 건드림 = 그 장치 설치·옮기기(넣든 빼든),
//   R′ 배우의 그 장치 연결 넣기·빼기·바꾸기, 다른 배우가 그 장치에 연결을 새로 넣기, 그 바퀴 조정·가동·정지. 건드리면 R′ 교대도 T′ 이하에서 성립해야 고쳐짐(breaks).
//   다른 배우가 그 장치에 건 연결을 떼거나 침입 장치를 옮기는 것은 요구하지 않고 지켜보기만 한다(성립하면 secured). O·W 는 계획·레벨만으로 정한다(예산 없음).
//   12단계 L2 (b): 걸린 교대(breaks: RoleBreak)마다 origOk — true = 원래 성공하던 교대를 잃음, false = 원래 실패하던 대기 교대의 길을 건드리고도 성립시키지 못함(엔진은 늘 채움).
//   K7: 모든 처방 함수는 부작용 있는 고쳐짐을 fallback 으로 두고, 부작용 없는 것이 없을 때만 고른다. 부작용(12단계 sideEffect) = 딸린 거부(dep)가 아닌 newlyRejected
//       (퇴장·잠금·효과 없는 가동·정지의 거부 제외) 또는 otherGoal 이 없는 beforeGoal 새 받아들여짐(L1 a 교란 — YY42).
//   K7′: 고른 편집의 newlyAccepted(목표 박 뒤·편집 첫 박 이후의 편집 밖 장치 행동, 판정 없는 진행, 효과 없는 조정·가동·정지 제외, 최대 4개)는 고르는 순서와 무관하게 채운다.
//   12단계 L1 (a) 목표 길(GoalPath — 계획·레벨·원래 states 만, 예산 없음): 목표 배우(교대 = T 박 시작에 그 역할을 쥔 배우, 역할 큐 = H 박에 교대한 배우, 탑승 = 그 배우, 의심 = 없음)의
//       목표 박(역할 큐는 H) 이하 항목 · 목표 역할 장치(그 역할이 주인이거나 주인 없는 비고정 작동기 중 deviceWindowCells ≠ ∅, 역할 큐 D·의심 Z·처방이 넣은 행동의 대상을 더함)의
//       설치·옮기기·못·캠 연결 · 그 장치에 목표 박 시작에 못·캠을 건 바퀴 중 박자가 목표 배우의 것(tempoOwnedBy)·목표 배우가 처음 맞춘 바퀴·D·Z 바퀴·처방이 넣은 조정·가동·정지 바퀴의
//       조정·가동·정지. 래치 연결은 늘 길 밖(R-6.3). 목표 박 이하·편집 밖·원래 거부 → 받아들여짐·효과 있음·길 밖인 장치 행동 = beforeGoal(늘 밝힘).
//       otherGoal: 래치면 큐 동력원으로 인사 부위 창에 닿을 수 있는 작동기에 건 것 → 'bow', 그 밖은 그 박 시작에 목표 역할이 아닌 역할을 쥔 배우의 행동 → 'handover'.
//   12단계 L1 (b) laterRejected: 편집 밖 유효 장치 행동(6종) 중 박 > 목표 박·박 ≥ 편집 첫 박이고 원래 받아들여졌는데 반사실(판정 없는 진행)에서 거부된 것(퇴장·잠금·효과 없는 가동·정지 거부 제외,
//       딸린 거부는 dep, 최대 4개). K7′ 과 같은 스캔(tailScanM)이고 고르는 순서는 바꾸지 않는다. 박마다 structural, 모자라면 본 박까지(tailCut).
// 12단계 도우미·형(L2·L6)
export interface RoleBreak extends RoleBeat { origOk?: boolean }   // 교대 보존이 걸린 교대(EditCheck·EditReject·각 후보의 breaks)
export interface TailFacts { newlyAccepted: NewAccept[]; laterRejected: NewReject[]; coFailures: CoFailure[]; scannedTo: number; cut: boolean;
  bowChange?: BowChange | null; bowCut?: boolean; bowExact?: boolean }   // 13단계 M4 세 필드는 opts.bow = true 로 불렀을 때만(없으면 계산하지 않은 것)
export function tailFacts(level, plan, sim, edit: PlanEditSpec, goalBeat: number,
  opts?: { budget?: BlameBudget; coFailures?: readonly CoFailure[]; coFixes?: readonly CoFix[]; bow?: boolean }): TailFacts;
//   (L6) 처방 함수를 tails:false 로 부른 뒤 남은 예산으로 꼬리만: 1) coFailures 마다 stillFixable(coFixHolds) 2) 목표 박 뒤 새 받아들여짐(K7′)·새 거부(L1 b)
//   3) (13단계 M4) opts.bow = true 이고 인사 레벨이면 그 뒤 인사 부위 변화(bowChangeOf 와 같은 계산 — 같은 계량기의 남은 예산). 기본은 계산하지 않음.
//   goalBeat = blameHandover·probeWheelStart·phaseFixAt 교대 박, blameRoleCue F, blameSuspicion 실패 박, probeExitMove 마감 박. 예산이 충분하면 tails:true 결과의 꼬리와 같다.
//   cut = 예산이 모자라 scannedTo 에서 멈춤(그 뒤는 '없다'는 단정이 아님). 결정적 — (입력, 호출을 시작할 때 남은 예산)의 함수.
//   UI 는 [...결과.newlyAccepted(beforeGoal), ...tailFacts.newlyAccepted] 로 잇는다.
// 13단계 도우미·형(M4 — 계산 처방의 인사 부위 변화, 안내 전용)
export interface BowTally { inWindow: number; early: number }   // R-8.2·R-8.3 인사 수(창 안 완주·이른 인사 — 완주·진행 중 모두) — engine bowCounts 와 같은 셈
export interface BowChange { firstBeat: number | null; exact: boolean; from?: BowTally; to?: BowTally }
//   exact = true: (a) 인사 수를 끝 박까지 계산함(from ≠ to). false: (b) 머리를 움직이는 작동기의 자세가 firstBeat 부터 달라짐만 계산함(인사 수는 모름 — firstBeat 늘 수).
//   firstBeat = 머리를 움직이는 작동기(자리·서브포즈 자세)가 원래와 처음 달라지는 박 — (a) 에서 그 작동기는 같고 머리 창을 가리는 것만 달라졌으면 null(R185).
export interface BowScan { change: BowChange | null; cut: boolean; exact: boolean }
//   change 있음 = 밝힐 것. change null·exact true = 밝힐 것 없음(계산 — 머리 창 서명이 같거나, 달라진 서브포즈의 분류가 같거나, 인사 수가 같음).
//   change null·exact false·cut false = 편집 구간 끝까지 머리를 움직이는 작동기는 같음(인사 수까지는 못 셈 — 쓸 것 없음, 그대로라는 단정도 아님). cut = 편집 구간 비교도 못 끝냄(확인하지 못함).
export function bowChangeOf(level, plan, sim, edit: PlanEditSpec, opts?: { budget?: BlameBudget }): BowScan;   // 인사 레벨이 아니면 { change: null, cut: false, exact: true }
//   (M4) 1) 편집 첫 박부터 편집 계획을 판정 없이 진행하며 두 계획의 박을 해결해 서브포즈마다 머리 창 서명(머리 창 픽셀 중심을 하나라도 덮는 작동기 id·칸·자세,
//   역할 소품 자세, 배우 몸 실루엣·자리 + 목표 자세 — 세트는 늘 같음)을 비교한다. 마지막 편집 박 뒤 원래 진행과 상태가 같아지면 멈춘다.
//   인사 분류(R-8.1)는 이 서명만의 함수라 서명이 같으면 분류가 같다. 2) 서명이 다른 서브포즈만 분류한다(judge 인사 분류와 같은 계산을 머리 창으로 자른 래스터 `headClassOf` —
//   판정 보고서가 있는 박의 원래 분류는 보고서 값). 모두 같으면 밝힐 것 없음. 3) 달라진 분류가 있으면 원래 분류열 전체를 채우고 편집 분류열(원래에서 달라진 곳만 바꿈)과
//   인사 수를 세어 다를 때만 (a). 예산이 모자라면 머리를 움직이는 작동기(`headMover` — 그 그림자 하나로 자세 표본 0·¼·½·¾·1 중 하나에서 머리 목표(p = 0 또는 1)와
//   머리 창 IoU ≥ level.bow.threshold — 레벨마다 정적 캐시, 종합 무대는 머리 경첩. 머리 창을 가리기만 하는 빨래집게·큰 우산은 아님 — 소음 방지)의 첫 차이로 (b), 없으면 cut 또는 쓸 것 없음.
//   예산 가중(가중 진행 박 — 2의 거듭제곱 분수): 편집 구간 한 박 structural × 2, 판정 보고서 없는 편집 구간 밖 원래 박 structural ÷ 2, 이 호출에서 처음 보는 서명 분류 하나 structural × 2.
//   결정적 — (입력, 호출을 시작할 때 남은 예산)의 함수. 모듈 캐시(머리 창 덮음·서명 분류·원래 계획 서명 — 같은 sim.states 배열·plan 객체면 나눠 씀)는 시간만 줄이고 예산은 호출마다 같게 센다
//   (UI 패널 캐시가 호출을 건너뛰어도 같은 줄). 고르는 순서는 바꾸지 않는다(밝힘만). 목표가 인사인 편집(J5 래치 지목·K5 래치 자리 뺏김)에는 부르지 않는다.
//   sim.states 가 끝 박까지 있어야 (a) 를 한다. 13단계 엔진 실측(말뭉치 편집 300개 보정): 1 가중 박 0.99~1.01ms(같은 프로세스 판정 1박 1.26~1.36ms — 가중이 실제 비용보다 가볍지 않음), 꼬리 하나 쓴 양(무제한) p50 6.69·p90 8.81·최대 13.56 가중 박.

// 14단계 도우미·형(N2 — 두 편집 묶음, 안내 전용 — RULES R-12.14h)
export interface HandoverReach { links: number; iou: number }
//   T 박 시작 상태 기준 교대에 다가간 정도: iou = T 박 교대 판정의 지정 서브포즈 장치 IoU 합, links = 그 역할 자신의 후보 장치(후보 장치 C ∩ (그 역할 배우의 처음 작업대 장치 ∪ 사전 배치 장치))
//   하나의 사슬 고리 수 최댓값 0..3 — (1) 칸이 그 부위 창에 그림자가 닿을 수 있는 칸(deviceWindowCells) (2) 래치 아닌 신호 (3) 그 신호의 바퀴가 돎.
export const PAIR_SECOND_SIMS = 16;   // 진전 편집 하나 위에서 하는 둘째 편집 (i) 시험 수
export const PAIR_FIRSTS = 4;         // 둘째 편집을 찾아 볼 진전 편집 수(진전 순서 앞에서부터 — 말뭉치 묶음 163개 모두 앞 4개 안)
export interface HandoverPairOptions { budget?: BlameBudget /* 묶음 몫 Q — 본 예산과 따로 */; untilBeat?: number; first?: HandoverBlame | null; coFixes?: readonly CoFix[];
  tails?: boolean; maxSims?: number /* PAIR_SECOND_SIMS */; maxFirsts?: number /* PAIR_FIRSTS */ }
export interface HandoverPair { roleId; handoverBeat; actorId; first: HandoverCandidate /* 진전 편집 */; second: HandoverCandidate /* 둘째 편집 */;
  steps: [HandoverCandidate, HandoverCandidate] /* 박 순 — 문구·버튼 순서 */; progress: { from: HandoverReach; to: HandoverReach }; edit: PlanEditSpec /* 합친 편집 */;
  residual; residualExhausted; coFailures; newlyRejected; newlyAccepted; laterRejected?; tailCut? }   // first·second·steps 는 모두 원래 계획 기준(entryIndex·before·rejectedReason)
export interface HandoverPairBlame { roleId; handoverBeat; actorId; pair: HandoverPair | null; progressed: HandoverCandidate[]; firstsTried: number;
  sims; judgedSims; simBeats; judgedBeats; exhausted: boolean /* 몫이 모자라 다 보지 못함 — '없다'는 단정 아님 */; single: boolean /* 본 계산에 단일 지목이 있어 찾지 않음 */ }
export function blameHandoverPair(level, plan, sim: BlameSim, roleId, handoverBeat, opts?: HandoverPairOptions): HandoverPairBlame | null;   // 범위 밖·성공한 교대는 null(blameHandover 와 같음)
//   (1) 진전 편집: 1단계 후보(opts.first 가 있으면 그 결과를 그대로 — 단일 편집을 다시 시험하지 않음, 없으면 같은 몫으로 blameHandover(tails:false)) 가운데 교대는 실패했지만 reach 가
//       원래보다 늘어난 것(IoU 합이 커짐, 같으면 고리가 늘어남). 순서: 기존 항목 고치기(빼기·값 바꾸기)를 넣기·박 옮기기·가동보다 먼저 → IoU 큰 것 → 고리 많은 것 → 1단계 순서. 1단계에 culprit 이 있으면 single.
//   (2) 진전 편집을 넣은 계획을 T 까지 판정 없이 진행(structural)하고 blameHandover 와 같은 후보 생성(gen)으로 둘째 편집 후보를 만든다(진전 편집이 건드린 (박, 배우)·박 옮기기·멈춘 바퀴 가동 무리 제외).
//       시험은 원래 계획 기준 합친 편집으로 — 확인 기준은 blameHandover 와 같음((i)~(iv)·J3·J4·K7·L1 a, 확인기·원래 진행 열쇠·교대 보존 검사·목표 길은 진전 편집마다 나눠 씀). 처음 확인된 것이 pair.
//   몫 하나를 진전 계획 진행·2단계 시험·확인·꼬리가 함께 쓰고 한 번이라도 모자라면 멈춤(exhausted). 결과는 (입력, opts.first, 시작할 때 남은 몫)의 결정적 함수.
//   15단계 [V1]: 이 함수가 세는 몫은 묶음 단계 눈금 PAIR_COST(아래) — 진전 계획 진행·2단계 handoverImpl(s2)·확인·묶음 꼬리는 가중 박 × scale, 진전 편집마다 stage(2단계 후보 만들기·준비),
//   2단계 교대 보존 검사마다 guard. 진전 편집은 '진전 진행 + stage + 가장 짧은 둘째 편집 확인 2·(W_S + W_J)'를 끝까지 할 수 없으면 시작하지 않고(exhausted), guard 몫이 없으면 그 시험을 건너뛴다(한도를 넘겨 쓰지 않음).
//   opts.first 가 없어 이 함수가 부르는 1단계 blameHandover 는 본 계산 눈금(scale 1). 몫이 충분하면 묶음 결과(두 편집·잔여)는 14단계와 같고 찾는 데 드는 몫만 늘어난다.
//   UI: 꼬리는 tails:false 로 부른 뒤 tailFacts(level, plan, sim, pair.edit, T, …)·bowChangeOf(…, pair.edit, …) — 기존 꼬리와 같은 함수.
export interface LatchPairBlame { latch: { beat; actor; actuator }; blocker: SignalLink /* J5 가 짚는 연결 — 값 갈래만 시험했으면 첫 값 후보의 막는 연결 */;
  reblock: { beat; actor; tool; entryIndex; newly: boolean } | null; pair: { edit: PlanEditSpec /* 두 연결 빼기(박 순) */ } | null;
  lost: RoleBeat | null /* 사실 — 처방 아님 */; stillRejected: RejectReason | null; exhausted: boolean;
  valuePair?: { edit: PlanEditSpec /* drop 1 · put 1 */; value: Extract<Action, { type: 'attach' }>; blocker: SignalLink } | null;   // 15단계 [V3 보조] — opts.values 가 있을 때만(시험하지 않았으면 undefined)
  valueTrials?: Array<{ value: Extract<Action, { type: 'attach' }>; blocker: SignalLink | null; ran: boolean; ok: boolean; reason: RejectReason | null; lost: RoleBeat | null }> }
export interface LatchPairOptions { budget?: BlameBudget /* 묶음 몫 — PAIR_COST 눈금 */; values?: ReadonlyArray<Extract<Action, { type: 'attach' }>> /* 래치 값 후보 — UI latchRuleCandidates */; maxValues?: number /* 기본 LATCH_PAIR_VALUES */ }
export const LATCH_PAIR_VALUES = 2;
export function blameLatchPair(level, plan, sim: BlameSim, latch: { beat; actor }, opts?: LatchPairOptions): LatchPairBlame | null;
//   인사 래치 연결이 ACTUATOR_ALREADY_LINKED 로 거부됐는데 막는 연결(blocker)을 빼면 다른 연결(reblock)이 같은 작동기를 다시 막는 경우(M5_PLAN) — 두 연결을 함께 뺀 편집을 UI J5 latchProbe 와 같은
//   잣대(판정 없이 끝 박까지 — 래치 받아들여짐·원래 성공하던 교대를 그 박 이하에 모두 지킴)로 확인. 예산: 진행 두 번 (L − b1 + 1)·structural, (끝 박 − b1 + 1)·structural(M5_PLAN 3.41).
//   null: 그 (박, 배우)가 래치 연결이 아니거나, 원래 ACTUATOR_ALREADY_LINKED 로 거부되지 않았거나, 막는 신호가 계획 연결이 아님. blocker 만 빼도 래치가 받아들여지거나 다른 사유로 거부되면 reblock 없음.
//   15단계 [V3 보조] opts.values(규칙 값 후보 — 래치와 같은 값은 거름, 앞 maxValues 개)가 있으면 두 연결 빼기 묶음(pair)이 없을 때 값마다 '그 값의 작동기에 래치 박 시작에 신호를 건 계획 연결 빼기 +
//   래치 연결을 그 값으로 바꾸기'(edit = { drop: [막는 연결], put: [래치 박·배우·값] })를 같은 잣대로 시험한다(원래 거부 사유와 무관 — 받아들여졌지만 엉뚱한 값이어도). 처음 확인된 것이 valuePair.
//   막는 계획 연결이 없는 값은 blocker null·ran false(단일 값 바꾸기 갈래의 몫). 비용은 값마다 (끝 박 − min(막는 연결 박, 래치 박) + 1) × structural(묶음 눈금). values 가 있으면 null 조건은 '막는 계획 연결이
//   하나도 없음'(래치 아님 포함), 없으면 14단계와 같다. '인사 성공'은 단정하지 않는다(필요하면 bowChangeOf(valuePair.edit)). 고정물 V3_PAIR_CASES(V_4·V_37 — core.rules15).
//   UI 는 이 옵션을 쓰지 않고 같은 잣대의 diagnose.ts latchPairStage(묶음 단계 (2′))를 쓴다(아래 UI 15단계).

// 15단계 도우미·형(V1 묶음 눈금 · 보완 되살리기 묶음 — 안내 전용, RULES R-12.14f·R-12.14h)
export const PAIR_COST: Readonly<{ scale: number; stage: number; guard: number }>;   // = { scale: 3/2, stage: 1/2, guard: 1/2 }
//   묶음 몫 Q 의 눈금: 묶음 단계(blameHandoverPair·blameRestorePair·blameLatchPair)는 가중 박 × scale(판정 1박 3/2 · 판정 없는 1박 3/64 · 가정 장면 3/16), 진전 편집(되살리기는 첫 편집) 하나마다 stage,
//   2단계 교대 보존 검사마다 guard 를 몫 단위 그대로 더 센다(내부 Meter(budget, scale).spendFixed). 본 계산·tailFacts·bowChangeOf 는 scale 1 그대로(본 계산 줄·쓴 양 불변 — Q = 0 이면 2170패널 줄 같음).
//   근거(엔진 실측 — 열 말뭉치 + 최악 계획 + 언덕 오르기 고유 258패널, 단계별 배타 시간, 3회 최솟값): 묶음 단계(꼬리 제외) 1.428 → 0.951 ms/가중 박(p50 0.96·p90 1.14·최대 1.59 — N:WW8).
//   14단계에 몫에 들지 않던 것: 진전 편집마다 2단계 후보 만들기(약 0.32ms)·준비(약 0.18ms), 보존 검사 하나의 고정분(약 1.6ms 중 눈금에 든 것 약 0.8). 2의 거듭제곱 분수라 합이 정확(M5_PLAN 109 × 3/64 = 5.109375).
export interface RestorePairBlame { roleId; handoverBeat; actorId; lost: boolean /* base 를 넣은 진행에서 그 교대가 실패 */; pair: HandoverPair | null;
  sims; judgedSims; simBeats; judgedBeats; exhausted: boolean }
export function blameRestorePair(level, plan, sim: BlameSim, base: PlanEditSpec /* 계획 항목 하나 빼기 */, roleId, handoverBeat /* 원래 성공한 교대 박 H */,
  opts?: Omit<HandoverPairOptions, 'first' | 'maxFirsts'>): RestorePairBlame | null;
//   (15단계 보완 — V5 의 '빼면 {H}박 교대를 잃음' 뒤) base 를 넣은 계획을 base 박..H 판정 없이 진행해(묶음 눈금) 그 교대가 실패하면(lost) stage 를 세고, 그 진행에서 blameHandoverPair 2단계와 같은 규칙으로
//   둘째 편집 후보를 만들어(base 가 건드린 항목·박 옮기기·멈춘 바퀴 가동 무리 제외, 최대 maxSims — 기본 PAIR_SECOND_SIMS) 합친 편집을 원래 계획 기준 같은 확인((i)~(iv)·J3·J4·K7·L1 a)으로 시험한다.
//   pair.first = base(빼기 — breaks = 잃는 교대), pair.second = 되살리는 편집, steps 박 순, progress 는 {0,0}(진전 셈 없음). residual null·residualExhausted false 면 H 뒤 untilBeat 까지 실패 없음.
//   null: 범위 밖·원래 H 교대가 없거나 실패·base 가 빼기 하나가 아님·그 박이 H 뒤·계획 항목 아님. 이를 위해 handoverImpl 2단계는 '그 교대가 base 를 넣은 진행(gSim)에서 실패'를 본다
//   (N2 진전 편집은 원래도 실패하던 교대라 기존과 같음 — 2177패널 대조 다름 0). 고정물 RESTORE_CASES(W2_2s2 — 몫 73.125 부터 묶음, 73 이면 잔여 확인 끊김·65.5 면 없음 / OO44s3 — 16번 안에 없음).
//   15단계 보완 합류 검사: 판정 없는 시험의 '원래 진행과 상태가 같아졌나'(9곳)는 내부 origSame — mechDiffers(상태 필드를 JSON 뜻대로 견줘 틀림없이 다른가)로 먼저 거르고 아닐 때만 mechKey(정렬 직렬화) 비교.
//   mechDiffers 가 참이면 mechKey 도 다름(core.rules15 — 해법·고정물 상태 1000쌍 넘게) — 결과 불변(2177패널 기본·큰 몫 모두 같음), 상위 패널 시간 약 23% 줄임.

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
- 실패 패널 반사실 지목: 패널 공유 예산 **64**(가중 진행 박 — 판정 1박 1, 판정 없는 1박 1/32, 가정 장면 1/8, 그 박의 실패 전부가 함께 씀 — `diagnose.ts` `DIAG_PANEL_BUDGET`. 엔진 기본값 `BLAME_PANEL_BUDGET` 은 48 그대로).
  12단계 L7 (c)(팀장 결정 O-52): 네 조건을 모두 만족해 48 → 64 — (1) Node `diagnoseFailure` 패널 단위 3회 최솟값의 최대 155.3ms ≤ 200(세 말뭉치 + 최악 계획 고유 1434패널, 상위 25패널 5회 재측정 141.6ms),
  (2) 실제 흐름 줄 채움 22.8 / 23.0ms < 300(1280×800 / Pixel 7, 검토관 최악 16 + P-9 7계획 × 3회), (3) 차가운 흐름 — 미리 진단 계산 중(wait) 223.5 / 208.7ms, 미리 진단 전(miss — 디바운스 150ms 전 클릭) 289.0 / 260.1ms < 500(단독, 검토관 측정 500ms 이상 0/168), (4) 줄 같음 92/92·Node 결정성 위반 0(UI 진단 담당 실측).
  12단계 L6: 패널을 한 번에 진단한다(`diagnosePanel`) — 모든 항목의 원인 줄·첫 고칠 것·다른 부위 줄(엔진 처방 함수는 `tails: false`)이 먼저 예산을 쓰고, 꼬리(`tailFacts`·동반 처방 `coFixHolds`)는 그 뒤 항목 순·만든 순으로 남은 예산에서.
  13단계: 본 예산과 따로 세는 고정 몫 둘 — **승격 확인 몫 P = 36**(`DIAG_PROMO_BUDGET` — 판정 진행 박, L4 승격 후보의 확인이 본 예산에 끊겼을 때만, M1·M7)과 **인사 꼬리 몫 W = 16**(`DIAG_BOW_BUDGET` — 다른 꼬리를 모두 계산한 뒤 남은 본 예산에 더해 인사 꼬리에만, M4).
  본 계산·다른 꼬리는 두 몫을 쓰지 않으므로 바뀌지 않는다(말뭉치 1711패널 — 인사 꼬리를 걷어 내면 12단계와 다른 패널은 M1 새 승격 23·M7 승격 2·기존 승격 줄 끝 M2 꼬리 19뿐). 패널 하나의 최악 비용 64 + 36 + 16 가중 박. `DiagnoseOptions.promoCheck`·`bowCheck` 로 덮어쓴다(측정·테스트 — `bowCheck: 0` = 계약 '남은 예산만'. W = 16 은 팀장 결정 O-64 로 승인).
  13단계 L7 (c) 재측정(예산 64 유지): (1) Node 패널 3회 최솟값의 최대 141.7ms(MM805 — 다섯 말뭉치 + 최악 계획 고유 1711패널, UI 진단 담당 2차 2회차, p50 36.7·p90 78.9·p99 119.8, 부하 1.2 → 2.3; 다른 측정과 겹친 1차 183.7ms(MM4945)는 상위 25패널 5회 재측정 134.6ms) ≤ 200 · 검토관 단독 재측정(새 적대 258계획 포함 고유 1945패널, 부하 1.0~1.7) 3회 최솟값의 최대 166.5ms(C:W78 — 5회 재측정 110.9ms), 상위 25패널 5회 최대 152.3ms(MM159 — 승격 확인 포함), 다섯 말뭉치 안 146.2ms(MM4945) ≤ 200,
  (2) 실제 흐름 15.7 / 21.1ms(28계획 × 3회, 적중 84/84 · 검토관 42계획 × 3회 21.3 / 20.5ms, 적중 252/252) < 300, (3) 차가운 흐름 miss 345.0 / 314.6ms(검토관 303.8 / 284.7ms, 500ms 이상 0/252, 전체 최대 412.5ms) < 500, (4) Chromium 줄 같음 56/56·Node 반복·거꾸로·Worker 경로 불일치 0.
  P 값: 고정물 11개(MM251·MM334·MM756·MM805·MM1384·MM2316·MM3657·MM3749·Q107·R134·S61 — 확인에 18~30 판정 박)와 M7 MM4945(34박)를 모두 올리는 가장 작은 값 34 에 여유 2.
  W 값: W = 0 이면 인사 꼬리 288줄이 '확인하지 못함' 단서(그중 254줄은 실제로 인사 같음), W = 16 이면 단서 3줄·(b) 1줄·실제 변화는 모두 (a)·놓침 0(W = 4·8·12 는 놓침 3·1·1).
  14단계: 셋째 고정 몫 **묶음 몫 Q = 64**(`DIAG_PAIR_BUDGET` — 가중 박, 결정적, 팀장 결정 — 엔진·UI 진단 담당 권고 같음, 15단계 O-80 에서 다시 고름). 본 계산·L4 승격·꼬리·인사 꼬리가 끝난 뒤에도 패널 첫 고칠 것이 계산 처방이 아닐 때만 묶음 탐색(`blameHandoverPair`·`blameLatchPair`)이 쓰고,
  묶음 줄의 꼬리는 남은 Q + 본 예산(W 포함)의 남은 양에서 — 본 계산 줄은 바뀌지 않는다(묶음 몫 0 과 변경 전 트리 2890/2890 같음). 패널 하나의 최악 비용 64 + 36 + 16 + 64. `DiagnoseOptions.pairCheck` 로 덮어쓴다(0 = 묶음 없음 — 측정·테스트).
  Q 값: 고정물 9개(WW0·WW5·WW13·WW16·YY42 3단계·T19 2단계·Y33 2단계·Y250 2단계·M5_PLAN — 찾는 데 4~51)가 모두 묶음 줄을 내는 가장 작은 값 51(YY42 3단계)에 여유 13, 묶음 단계가 돈 233패널 중 묶음 줄 151(무제한 158).
  14단계 L7 (c) 재측정(UI 진단 담당 2차 — 본 64 + P 36 + W 16 + Q 64): (1) Node 패널 — 상위 51패널 5회 최솟값 **178.2ms**(D:OO37, 부하 1.57 → 4.40 — 같은 패널 Q 0 158.4ms)·묶음 패널 언덕 오르기(`worst14.ts`) 최고 182.1ms ≤ 200,
  3회 최솟값 전체 실행(2890패널 + 13단계 최악 3, 부하 1.41 → 2.95 — UI 흐름 Chromium 과 겹침) p50 45.3·p90 95.8·p99 147.9·최대 217.0ms(MM104 — 묶음 단계 없음, 5회 재측정 134.4ms)·200 초과 3패널,
  처방 따라하기 검증관 깨끗한 회차(부하 1.0~1.1, 고유 1966패널) 3회 최솟값 p50 49.7·p90 106.1·p99 163.8·최대 236.9ms(언덕 오르기 계획 — 몫을 다 쓰고도 묶음을 못 찾는 꼴, 말뭉치 214.4ms A:R191 — 같은 조건 13단계 코드 210.7ms),
  다섯 회차 합친 패널별 최솟값 174.3ms. 이 값은 재현되지 않는다 — 검토관 단독 재측정(부하 0.7~2.0, 고유 2168패널) 3회 최솟값의 최대 257.0ms(P:worst14-pair-N_WW5-1404)·말뭉치 안 206.8ms·200 초과 4패널, 5회 최솟값 192.7~244.4ms(상위 30·D_OO37 언덕 계획). **(1) 은 글자 그대로 불충족이다(팀장 판단 O-80 — 기준은 그대로, 15단계 첫 항목에서 되찾음).** 묶음 단계가 돈 패널은 13단계 코드보다 p50 +38.2·p90 +79.2ms, 돌지 않은 패널은 차이 중앙값 0.
  (2) 실제 흐름 26.9 / 26.6ms(54계획 × 3회 — 13단계 42 + N1 3 + N2 9, 적중 162/162) < 300, (3) 차가운 흐름 miss(cold0) 334.7 / 357.4ms·wait 396.2 / 337.3ms < 500, (4) 실제 hit = 차가운 wait = 차가운 miss 108/108·Node 반복·거꾸로·Worker·미리 진단 불일치 0.
  엔진 묶음 비용: 1 가중 박에 1.2~2.0ms(2단계 후보 생성 비용이 몫에 들지 않음 — 확인기 등을 나눠 써 약 15% 줄임 · 검토관 실측 1.5~2.4ms, 다른 단계 약 1.0ms — '예산은 가중 진행 박으로 센다'의 비용 근사가 묶음 단계에서 깨짐), 묶음만 5회 최솟값 최대 92.2ms(Q 64).
  14단계 검토관 Chromium(42계획 × 1280·Pixel 7 × 3회): (2) 실제 25.3 / 29.4ms, (3) miss 441.4 / 397.3ms(H-W2_11 — 전체 최대 526.5)·wait 334.8 / 328.3ms, (4) 경로 같은 줄 84/84.
  15단계 [V1]: 묶음 몫 Q 를 묶음 단계 눈금 `PAIR_COST`(가중 박 × 3/2 + 진전 편집·2단계 보존 검사마다 1/2 — 위 공개 API)로 센다. 엔진 실측 묶음 단계 1.428 → 0.951 ms/가중 박, 본 계산·P·W 눈금은 그대로(Q 0 이면 줄 같음).
  새 눈금에서 Q 를 UI 진단 담당 2차가 80 으로 골랐다(묶음 단계가 도는 패널 가운데 상위 45 + 고정물을 Q 사이 번갈아 잰 7회 최솟값의 최대 0 → 123.6 · 48 → 152.3 · 64 → 166.5 · 80 → 184.6 · 88 → 190.3ms(88 은 앞 3회 198.8 — 경계)).
  고정물이 묶음 줄을 내는 가장 작은 Q(1/8 단위 이분 탐색): WW0 34.4·WW5 71.1·WW13 16.3·WW16 15.6·YY42 3단계 77.1·T19 2단계 51·Y33 2단계 18.1·Y250 2단계 27.1·M5_PLAN 5.1·O2_10 23.5·O2_16 35.1·O2_17 22.9·O2_4 82.0·V_4 4.9·V_37 4.75.
  15단계 보완: 엔진 합류 검사 앞 거르개(`origSame` — 결과 불변)로 상위 패널 시간이 약 23% 줄어(같은 프로세스 번갈아 5회 — R176 190.7 → 145.0·OO40 언덕 176.7 → 115.3·W46s2 166.3 → 94.0ms, GC 669 → 337ms) **`DIAG_PAIR_BUDGET` = 96**(팀장 확정 — O-85 닫음. 묶음 눈금 96 은 14단계 Q 64 와 같은 시간에 해당).
  14단계에 찾던 묶음 다섯(D:OO37 91.0·K:D_2 2단계 93.75·K:O2_48 88.7·K:W2_30 82.0·K:T3_40 81.0)과 O2_4 를 되찾고, 96 에서 묶음 패널은 묶음 아닌 무거운 패널(MM4945·MM1984 — 약 150ms)보다 무겁지 않다(112 부터는 W2_11(필요 111.1)이 상위로).
  패널 하나의 최악 비용 64 + 36 + 16 + Q 96(묶음 눈금). 처방 따라하기 재집계(보완 담당·검수 2회차 — 결과 행 같음)에서 연쇄 성공이 14단계보다 줄어든 하위 묶음 0.
  남는 것: 검토관 W2_11·W2_25·W2_35·T3_47·T3_52(필요 109~118 — 14단계 Q 64 로도 못 찾던 것)는 Q 96 확정 뒤에도 범위 밖(O-85).
  15단계 L7 (c) 재측정: (1) Node — Q 80: UI 진단 담당 2차 2,177패널 한 프로세스 연속 3회 최솟값 묶음 패널 최대 187.2ms(D:OO40)·전체 최대 231.3ms(D:MM4945 — 묶음 아님, 새 프로세스 7회 157ms)·p50 45.7·p90 99.0·p99 146.5ms(부하 1.49 → 1.11),
  처방 따라하기 검증관 2,177패널 단독 전체 실행 최대 184.4ms(p50 45.6·p90 99.0·p99 146.3)·상위 패널 새 프로세스 11개 중 3개가 200 초과(214.1·217.8·202.6ms — 모두 Q 상한 근처를 쓰는 묶음 단계 패널) ·
  **Q 96(보완 뒤): 보완 담당 2,188패널(열 말뭉치 + W·V·P·H·H15 + 새 언덕 오르기 4 + 고정물 7) 두 전체 실행 최대 162.4·157.3ms(p50 41.7·p90 87.1·p99 133.3, 부하 1.65 → 1.0), 상위 67패널 새 프로세스 6개(WARMPASS + 3회, 부하 0.9~1.1) 최대 166.7·149.7·172.6·158.0·157.7·158.2ms — 8개 프로세스 모두 ≤ 200**(옛 호스트 `fc-v1098` — 같은 패널도 프로세스마다 15~30% 흔들림) ·
  **검토관 V9 단독 재측정(새 호스트 `fc-v1157`, 부하 0.8~2.1): 2,419패널(열 말뭉치 + 최악 계획 + 새 적대 225 + 검토관 언덕 오르기 7) 한 프로세스 3회 최솟값의 최대 123.0ms**(HF:hill15-Q96-pair-D_OO37-1602, p50 32.3·p90 66.5·p99 104.6, 150 초과 0)·
  상위 40 새 프로세스 116.4ms·검토관 새 언덕 오르기 최고 새 프로세스 3개 139.4·127.4·127.9ms · 검수 2회차(새 호스트) 상위 67패널 새 프로세스 3개 119.7·121.2·118.0ms — 충족.
  **팀장 결정(O-93 닫음 — (1) 측정 정의)**: (1)은 다른 Node 작업이 없는 단독 프로세스 **각각**에서 '패널별 3회 최솟값의 최대 ≤ 200ms'를 만족해야 한다(가장 엄한 정의 — 여러 프로세스의 최솟값을 섞지 않음. 판정 근거는 데우기 패스 없는 단독 전체 실행(옛 호스트 보완 162.4·157.3ms·새 호스트 검토관 2,419패널 123.0ms)이고, 고른 상위 패널만 새 프로세스에서 데우기 1회 뒤 3회 다시 잰 값도 같은 기준을 만족해야 함). 보고 값은 프로세스들 중 최대.
  15단계는 옛 호스트 8개 프로세스 ≤ 172.6ms, 새 호스트 검토관 다섯 프로세스 ≤ 139.4ms·검수 세 프로세스 ≤ 121.2ms 라 어느 호스트·프로세스에서도 충족 — 14단계 '(1) 글자 그대로 불충족(O-80)'은 15단계에서 되찾음(V1 `PAIR_COST` + 보완 `origSame`).
  지연 값은 같은 호스트 안에서만 비교한다(O-96 — 새 호스트가 약 20% 빠름).
  **팀장 결정(O-86 — 본 계산·승격 가중)**: 판정 1박 실측 약 1.5~1.6ms(보완 담당 1.557ms)로 가중 1 보다 무거워, 원칙 '가중은 실제 비용보다 가볍지 않다'는 **묶음 단계(`PAIR_COST` — 0.95ms/가중 박)에서만 글자 그대로 성립하고 본 계산·승격 확인 단계에서는 성립하지 않는다**
  (판정 없는 1박은 `origSame` 뒤 실측 27.9µs ≤ 1/32ms 라 가중 1/32 이 실제보다 가볍지 않음). 본 64·P 36·W 16 눈금은 바꾸지 않는다 — 줄이면 계산 처방을 잃고(본 64 → 56 바뀐 패널 145·계산 처방 잃음 15, P 36 → 28 바뀐 23·잃음 23),
  (1)은 실측으로 충족하므로 지연 보장은 측정 (1)이 진다. 다음 단계 후보(Z7): 본·P·W 에도 같은 눈금 배율(예: 3/2 — 몫도 같은 배 96·54·24)을 붙여 **출력은 하나도 바꾸지 않고** 원칙을 글자 그대로 맞추기(전 패널 줄 같음으로 확인).
  (2) 실제 흐름 Q 80 21.6 / 25.7ms(85계획 × 3회, 255/255 적중)·Q 96 23.2 / 27.4ms(92계획, 276/276)·검토관 37계획 × 3회 16.9 / 17.1ms(적중 111/111) < 300,
  (3) 차가운 흐름 cold0 miss Q 80 330.8 / 363.1ms·Q 96 338.4 / 358.9ms(한 회차 최대 522.1 — Pixel 7 1회)·검토관 285.1 / 276.3ms(37계획 × 3회 — 전체 최대 292.6 / 329.2, 500 이상 0/222) < 500,
  (4) Node 다시·거꾸로·Worker·미리 진단 불일치 0(2,177·2,188패널·검토관 2,419패널)·검증관 프로세스 사이 2,235/2,235, Chromium 3회 같은 줄 170/170·cold0 = real 170/170(Q 80)·92/92(Q 96)·검토관 37/37 × 2기종·R1~R4 Node 기준 줄 같음, 검수 2회차 e2e P-12 (b) 13/13.
  15단계 검수 1회차(Q 80 트리, QA.md §6 — 처방 따라하기 검증관 Node 작업과 겹침, O-90): P-9 35.4·41.1(재측정 26.8)ms, **P-10 20.4·23.6(재측정 21.6)ms**(hit 78/78), **P-12 (a-wait) 458.5·367.4(재측정 373.9)ms·(a-miss) 535.1(1회 FAIL — 부하)·434.8(재측정 467.2)ms**,
  P-13 140.2~511.3ms, P-14 (a) 첫 miss 1229.7~1300.3ms·멈춤 판정 뒤 132.4~232ms, (b) 복구 직후 158.2~197.6ms.
  15단계 검수 2회차(최종 트리 Q 96, QA.md §6 — 다른 Node 작업 없음, 1회 전체는 옛 호스트·2회 전체와 재측정은 새 호스트 — O-96): P-9 19.1·15.5(재측정 15.8)ms, **P-10 25.4·18.5(재측정 17.7)ms**(hit 78/78),
  **P-12 (a-wait) 224.6·197.6(재측정 189.3)ms·(a-miss) 261.1·233(재측정 215.5)ms**(새 호스트 (a-wait) 78표본 중 4개는 miss 경로 — 모두 < 500), P-13 103.6~372.9ms, P-14 (a) 첫 miss 1171.7~1198.4ms·멈춤 판정 뒤 84.6~131.7ms, (b) 복구 직후 97.5~122.4ms
  — 세 실행 모두 지연 항목 PASS(O-90 해소 — 1회차 535.1ms FAIL 은 검증관 Node 작업과 겹친 탓).
  15단계 진단 계측(측정·테스트용 — 패널 캐시에 맞으면 늘지 않음): `hintKeepCount`{known, probed, lost, limit}(V5 힌트 빼기 갈래 — 엔진 반사실로 앎·판정 없는 진행으로 확인·잃음·확인 못 함). 묶음 계측 `pairCheckCount` 는 14단계 그대로(되살리기·래치 값 묶음 시도도 tries 에 셈).
  `DIAG_BLAME_LIMITS`(8회·160박)·`DIAG_SUSPICION_LIMITS`(8회·판정 100박·판정 없는 900박)·`DIAG_RESTART_LIMITS`(800박)는 예산 없이 부를 때의 상한이고, `DIAG_HANDOVER_LIMITS`(48회 — 엔진 기본값 24)는 교대 실패 지목 시험 수 상한이다. 같은 계획·실패는 캐시.
- 실패 패널(11단계 K1, 팀장 결정 O-46): 원인·고칠 것 진단은 Web Worker(`src/ui/diagWorker.ts` — `diagnoseFailure` 그대로)에서 하고, Worker 경로에서 주 스레드 진단은 0이다.
  Worker 가 없거나 오류·5초 무응답이면 주 스레드 동기 계산으로 물러선다. 버튼 줄은 패널 아래 끝에 고정이라 채우기 전후 위치 차가 0px 이다(e2e P-11).
- 미리 진단(12단계 L7 (a)·(b)): 계획이 바뀌면(150ms 디바운스 `PREFETCH_DEBOUNCE_MS`) 둘째 Worker 가 다음 실패 패널을 판정·진단해 둔다(키 = 레벨·정규화 계획·실패 박·대기 항목·예산, 결과 LRU 8 `PREFETCH_CACHE_MAX`).
  패널을 열 때 hit 면 바로 채우고, wait 면 계산 중인 그 응답을 기다리고, miss 면 K1 경로다. 5초 무응답이면 ping 으로 새 Worker 를 확인할 때까지 동기 경로를 쓴다(패널마다 5초를 기다리지 않음).
  (13단계 M3) wait 가 그 미리 진단을 **보낸 때부터 1000ms**(`PREFETCH_RACE_MS`)를 넘기면 같은 대기 항목을 패널 Worker 에도 보내 먼저 온 결과를 쓴다(같은 키 — 같은 줄). 값의 근거: 정상 미리 진단 Worker 시간(보내고 받기까지)
  863표본(실제·wait 흐름, 1280·Pixel 7, 부하 1.6~4.6) p50 252·p90 317·p99 405·최대 500ms 의 2배 — 정상 흐름에서 경합 0번. 기한 500 은 정상 최대와 같아 헛경합 위험, 1500 은 차가운 wait(넣고 200ms 뒤 한 박 — 미리 진단을 막 보낸 최악)에서 1280 이 1.5초를 넘음(1528ms).
  미리 진단 Worker 만 무응답(검토관 X2): 실제 흐름 첫 패널 5233ms → 284~428ms(1280·Pixel 7, 3회), 차가운 wait 991~1052ms, 늘 멈춤(X2p) 패널마다 5초 → 최대 558 / 771ms. 정상 경로 교대 A/B 짝 차이 평균 +1.6ms(1280)·−2.1ms(Pixel 7).
  (14단계 N3 대칭 경합·기한 원리) miss 패널도 패널 Worker 요청을 보낸 지 1000ms 안에 답이 없으면 같은 대기 항목을 미리 진단 Worker 에도 보내 먼저 온 결과를 쓰고, 처음 기다리는 쪽 Worker 를 못 믿으면(멈춤 판정 뒤 아직 계산 요청에 기한 안에 답한 적 없음 또는 owing) 기한 0.
  UI 흐름 담당(Playwright 4178, 1280 / Pixel 7, 13단계 코드 대비): 패널 Worker 만 무응답 + miss 첫 패널 5252 / 5247ms → 1261~1423 / 1328~1363ms(검토관 X3 5158·5184 → 1142·1272ms), 멈춤 판정 뒤 miss 5118~5212ms → 161~437ms(기한 0),
  미리 진단 Worker 멈춤 복구 직후(200ms 뒤 한 박) 1029~1108ms → 246~428ms(검토관 Y1 MM805 976 → 545 / 348ms), 멈춤 판정 전 둘째·셋째 패널(owing — Y1c) 1092~1125 → 270~335ms. 둘 다 멈춤은 기존 5초 복구 그대로(5264 / 5213ms 뒤 동기).
  정상 흐름(실제·wait·miss)에서 경합 0번, 짝 차이 평균 −19.7~+7.3ms(범위 ±60~240ms — 잡음, 부하 1.3~5.2 겹침 — 퇴보 없음), 줄 같음 36/36·72/72, 버튼 이동 0px. 한계: 멈춤 근거가 없는 첫 패널은 '1초 + 다른 Worker 계산'(miss 1.14~1.42초 — QA O-78).
  목표(O-46·O-52): 패널 보임 < 100ms, 실제 흐름(계획 편집 → 1초 뒤 실패 박) 줄 채움 < 300ms(300~500 WARN), 차가운 흐름(계획을 넣자마자 실패 박) < 500ms.
  검수(14단계, QA.md §6 — 두 전체 실행·단독 재측정, 부하 겹침 1회 3.52 → 1.48·2회 2.30 → 2.01·단독 1.43 → 2.47): P-9 43·46.2(단독 35)ms, **P-10 21.1·25.1(단독 21.7)ms**(hit 78/78), **P-12 (a-wait) 491.4·461.6(단독 359.3)ms·(a-miss) 545.1(1회 FAIL — 부하)·462.2(단독 401.4)ms**
  (13단계보다 여유가 줄었다 — Y22 는 14단계에 묶음 줄이 생긴 계획이라 미리 진단 없는 패널이 묶음 탐색까지 함, QA O-84), P-13 155.6~622.2ms, **P-14 (a) 첫 miss 1295.7~1357.5ms·멈춤 판정 뒤 157.1~253.9ms(기한 0), (b) 복구 직후 148.2~304ms(raceLimit 0)**(< 1.5초 — 13단계 빌드 (a) 5246·5245ms, (b) 946.6·956.9ms).
  검수(13단계, QA.md §6, 두 전체 실행·단독 재측정): P-9 패널 보임(미리 진단 끔) 24·35.9(단독 20.2)ms, **P-10 실제 흐름 20.2·20.8(단독 23.9)ms**(미리 진단 hit 78/78·주 스레드 진단 0),
  **P-12 (a-wait) 316.2·273.1(단독 202.7)ms·(a-miss) 368.1·320.1(단독 265.5)ms**(500ms 이상 0/78 — wait 78/78(2회 실행만 wait 77·miss 1)·miss 78/78), **P-13 경합 패널마다 176~406(단독 176~310)ms**(검토관 실행 196~502ms. 복구한 미리 진단 Worker 에 다시 보낸 직후 연 패널은 기한이 보낸 때부터라 976ms(Y1 MM805)·넣자마자 한 박 1.06~1.23초 — 모두 1.5초 미만)(< 1.5초 — 모두 패널 Worker 승, 경합은 패널 연 뒤 46~91ms),
  미리 진단 줄 = 동기 줄 13/13, 낡은 미리 진단 18/18, 답하지 않는 Worker 뒤 다음 패널 84~94ms. K1 경로 줄 채움(미리 진단 끔 — 관측) 413.5·309.8(단독 334.4)ms(QA O-61 — 미리 진단이 맞지 않는 패널의 값).
  (12단계 검수: P-10 22.7·21.1(단독 19.8)ms, P-12 (a) 338.8·290.3(단독 196.2)ms, K1 경로 관측 373·428.4(단독 326.4)ms.)
  보내기 주 스레드 시간(판정 앞부분 복제 포함) 0.4~0.9ms, 미리 진단 Worker 시간(보내고 받기까지) 예산 64 에서 12단계 진단 코드로 최대 346ms(worst11-main-B-12, Pixel 7)·중앙값 207ms(검토관 28계획 × 2기종 × 3회 — 1초 대기보다 짧음).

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
  - (독립 검수 RV2 — R-5.10 UI) 편집 막음은 **지금 커서 상태**로 정한다: `PlayScreen.planningBlocked` → a11y `planEditBlock({loading, playing, cursorLocked, lastExitBeat, planBeatLocked})`(불러오는 중 > 재생 중 > 잠긴 커서 `cursorLockText(L)` > 계획 박 잠김 `PLAN_BEAT_LOCK_TEXT`).
    잠긴 커서(`state.locked` — 마지막 퇴장 박 L 뒤)에서는 계획 박 이전·다음·초상·타임라인·무대 뒤 탭·끌어 놓기·키보드·행동 바·실패 패널 [N박 보기] 어느 길로 지난 박을 열어도 읽기 전용이다
    (행동 바 '🔒 예약(읽기 전용): …'/'🔒 예약 없음(읽기 전용)', 잠금 이유 `data-testid=lock-reason`, 칩 '↺ {D}박으로 복원…' `btn-lock-restore` → `openRestore(from, 'lock')`(실패 맥락이 없으면 from = L·D = L−1, 있으면 아래 재재검수 O-112), 실패 패널·결과 창의 [N박 보기](`jumpTo`)로 연 배우 박은 플래시 '{b}박 {배우}: {L}박 마지막 퇴장 뒤라 읽기만 — 고치려면 ‘{D}박으로 복원…’' — 타임라인·초상·이전/다음 박으로 연 박에는 이 플래시가 없다).
    명시적 시간 조작(⏮ 되감기·리허설 복원·처음부터 관람)은 그대로다. 잠긴 커서에서 연 복원 창(실패 패널 '리허설 복원…' 포함)의 기본값은 L−1 을 넘지 않고(지금 박에서 열었거나 지금 실패 박의 패널이면 L−1, 그보다 앞선 실패 박 b 의 패널이면 min(b−1, L−1) — a11y `restoreDefaultBeat`, 재검수 RV9 — 잠금 칩은 실패 맥락이 있으면 그 패널과 같은 값, 재재검수 O-112) 빠른 칩 '잠기기 전({L−1}박)'이 있으며, 고른 박이 L 이상이면 출력(`restore-out`)에 '— 🔒 {L}박 마지막 퇴장 뒤라 계획은 읽기만'을 붙인다.
    세션 층 `Session.schedule` 과 훅 `__game.setPlan`·`__game.schedule` 은 막지 않는다(QA O-98 — D5-UI-5 가 훅으로 LOCKED 문제를 만듦).
  - (독립 검수 RV5) 결과 창: 마지막 박에 닿으면 `resultDue(cursor, total, resultShown, freshFailure)` 일 때 띄운다(새 실패가 있으면 실패 원인 패널이 먼저). 커서가 마지막 박 아래로 내려가면(어느 길이든) `resultRearm` 으로 `resultShown` 을 푼다.
    새로고침 뒤 '계속하기' 복원도 마지막 박이면 결과 창을 띄운다(실패로 끝난 계획이면 그 결과 창에 '✕ {b}박 실패 원인 보기' — 재검수 RV10, 아래). `__game.goto(total)` 훅은 결과 창을 띄우지 않는다(대신 RV6 보강 '🏁 결과'가 이름 '결과 보기'로 나타남).
  - (재검수 RV6 — 리허설 복원 창이 돌아갈 곳) `openRestore(defaultBeat, why)` 는 여는 순간 떠 있던 창으로 연 화면을 정한다: a11y `restoreOrigin({failBeat, resultOpen, why})` → `RestoreOrigin`
    {kind:'fail', beat}(비모달 실패 원인 패널이 떠 있음)·{kind:'result'}(결과 창)·{kind:'lock'}(잠금 이유 칩 `btn-lock-restore`)·{kind:'menu'}. 떠 있던 창이 먼저다 — 실패 패널을 둔 채 뒤 화면의 잠금 이유 칩으로 열어도 'fail'(재재검수 O-112 뒤에도 그대로 — 칩이 넘기는 박만 실패 맥락을 따름).
    '취소'(`btn-restore-cancel`)·Esc·모달 바깥 탭은 같은 `back()` 이다: `overlay(card, modal, fallback, focusEl, dismiss)` 의 다섯째 인자가 `overlayDismiss` 로 남고, Esc·바깥 탭은 `dismissOverlay()`(dismiss 가 있으면 그것, 없으면 `closeOverlay`)를 부른다.
    `restoreReturn(origin, {confirmed: false, cursor, total})` → 'result'(결과 창에서 열었고 커서가 아직 마지막 박 — `showResult`)·'fail'(실패 패널에서 열었고 `failPanelStale` 아님 — `showFailure(beat)`, 진단 캐시로 바로 채움)·null(`closeOverlay` — 초점은 연 요소로).
    확정('↺ 이 박으로 복원' `btn-restore-ok`)은 `restoreReturn(…, {confirmed: true})` 가 'result'(복원한 커서가 마지막 박 — `resultDue(cursor, total, false)`)면 결과 창을 다시 띄우고 `overlayReturn` 을 복원 창을 연 요소로 되돌린다.
    복원 창의 기본 박은 `restoreDefaultBeat(defaultBeat, cursor, lockAt)` = (defaultBeat ?? 커서) − 1 을 0~커서로 자르고, 잠긴 커서면 L−1 을 넘지 않게(RV9 꼬리 문구의 '기본 {D}박'과 같은 식 — 독립 검수 수정(RV2)까지 openRestore 안에 있던 식을 옮김).
  - (재검수 RV6 보강 — 결과 다시 보기) 진행 조작 줄의 '🏁 결과'(`btn-result-reopen`, class `btn ctl result-reopen`)는 a11y `resultReopenVisible(cursor, total, resultOpen, modalOpen)`(= total > 0 · 커서가 마지막 박 · 결과 창 없음 · 모달 없음)일 때만 보인다 — 비모달 실패 원인 패널이 떠 있어도 보임.
    보이는 동안 '재생'(`btnPlay` — 마지막 박에서는 늘 비활성)을 `hidden` 으로 숨기고 그 자리에 두어 진행 조작 줄 대상 수가 그대로다(360px 에서도 한 줄). `syncResultReopen()` 은 `renderControls`·`overlay`·`closeOverlay`(초점 되돌리기 전)에서 부른다.
    이름(aria-label)은 결과 창을 본 뒤면 '결과 다시 보기', 아직이면(`resultShown` 거짓 — 마지막 박 새 실패로 실패 패널이 먼저 뜬 경우·검수 훅 goto) '결과 보기', 보이는 글자는 '🏁'+'결과'. 누르면 `reopenResult()` → `showResult()`(초점은 그 창 첫 버튼, 닫으면 이 버튼으로).
    결과 창을 Esc 로 닫으면 마지막 박에서는 한 박·재생이 비활성이라 초점이 '⏮ 되감기'로 가고(결과 창 fallback 'step' — `controlButton`) Tab 한 번에 '🏁 결과'다.
  - (재검수 RV7) 모달 창은 연속 재생을 멈춘다: `overlay()` 첫 줄 `if (overlayPauses(modal, this.playing)) this.pause()`(= modal && playing), `openRestore` 도 먼저 멈춘다(메뉴 경유 포함). 닫아도 다시 재생하지 않는다.
    비모달 실패 원인 패널은 재생이 이미 멈춘 뒤 뜨므로 해당 없음.
  - (재검수 RV9 — R-5.10 UI) 실패 원인 패널 꼬리 `<p data-testid="fail-tail">` = `failTail(beat)` → a11y `failTailText({locked, lastExitBeat, restoreBeat: restoreDefaultBeat(beat, cursor, lockAt)})`.
    잠기지 않았으면 15단계 문구 `FAIL_TAIL_TEXT` 그대로, 잠긴 커서면 '🔒 {L}박 마지막 퇴장 뒤라 무대 입력이 잠겨 있습니다. ‘N박 보기’로 원인을 확인한 뒤 ‘↺ 리허설 복원…’(기본 {D}박)으로 돌아가 그 박 계획을 고치세요.'(D = 그 패널 '↺ 리허설 복원…'이 여는 창의 기본 박).
    패널은 비모달이라 패널을 둔 채 한 박·되감기로 잠김이 바뀔 수 있어 세션 변경 구독에서 `syncFailTail()` 로 맞춘다.
  - (재검수 RV10 — 실패 중 이어하기) '계속하기'의 `ensureAsync(target)` 뒤 a11y `resumeFailBeats(cursor, total, failedAt)` → {panel, last}: last = 저장 커서 이하에서 가장 늦은 실패 박(`lastFailBeat` 로 되살려 세부 자세 검사 막대의 '{b}박 실패 원인 다시 보기' `btn-fail-reopen`),
    panel = 커서가 끝 박 전(0 < C < total)이고 C 박에 실패가 있으면 C. 마지막 박이면 결과 창(RV5)이 먼저이고, 아니면 panel 이 있고 모달(불러오는 동안 연 메뉴·소개 카드)이 없을 때 `showFailure(panel)`(진단 Worker 가 아직 적재 중이면 동기 줄 채우기).
    결과 창의 첫 실패 줄 아래 `failPanelOpener(b)` '✕ {b}박 실패 원인 보기'(`btn-result-failpanel`, `.fail-list .result-failpanel`) → `showFailure(b)`. 그 패널의 '계속 보기'는 마지막 박이면 결과 창으로 돌아온다.
    한 박·재생으로 닿은 결과 창과 '계속하기'로 연 결과 창이 같은 `showResult` 라 둘 다 같다.
  - (재재검수 O-112 — R-5.10 UI·R-9, 잠긴 'N박 보기'의 복원 박) [N박 보기] 버튼은 자기가 놓인 실패의 박을 안다: `diagItems(lines, failBeat)`·`diagListOf(lines, failBeat)` — `showFailure`·`fillDiag` 는 그 패널 박(`openFail.beat`), 결과 창 `diagList(f)` 는 첫 실패 박 `f.beat` 를 넘기고,
    버튼은 `jumpTo(d.beat, d.actorId, failBeat)` 를 부른다(누르는 순간 `openFail` 을 다시 읽지 않는다 — 버튼을 만든 패널의 박).
    `jumpTo(beat, actorId, failBeat = null)` 는 `closeOverlay` 뒤 잠금 박 lockAt(`cursorLocked()` 면 `state.lastExitBeat`, 아니면 null)을 구하고, `setPlanBeat` 뒤 `lockFail = lockedFailContext(failBeat, cursor, lockAt)` 를 둔다
    (a11y `LockedFailContext` {failBeat F, cursor, lockAt L, restoreBeat D = `restoreDefaultBeat(F, C, L)`} — 실패 박이 없거나 잠기지 않았으면 null. 그래서 실패 맥락 없는 jumpTo 는 맥락을 지우고, 다른 패널의 [N박 보기]는 그 F 로 바꾼다. 지금 화면에서 jumpTo 를 부르는 곳은 diagItems 하나뿐이라 늘 failBeat 를 넘긴다).
    맥락은 a11y `lockRestoreTarget(ctx, cursor, L)` → {from, beat, fromFail} 로만 쓴다: `lockedFailContextValid`(같은 커서·같은 L)면 from = F, 아니면 from = L, beat = `restoreDefaultBeat(from, cursor, L)`(맥락이 없으면 L−1 — RV2 그대로). 새 식은 없다(패널 꼬리 `failTailText`·패널 '↺ 리허설 복원…'과 같은 `restoreDefaultBeat`).
    행동 바 잠금 칩 글은 `lockRestoreText(beat)` = '↺ {D}박으로 복원…', 클릭은 누르는 순간 `lockRestoreTarget(…)` 를 다시 구해 `openRestore(from, 'lock')`(openRestore 본문·빠른 칸 '잠기기 전({L−1}박)'·RV6 'lock' 취소 = 닫기만·O-118(1) 겹침 정책 그대로 — 창 기본값만 D),
    잠긴 커서의 배우 박 플래시는 `lockedJumpText({beat, actorName, lockAt, restoreBeat: D})`(RV9 글 모양 그대로 — `showFlash(text, 5000, 'info', lockJump = true)`). 잠금 이유 본문 `cursorLockText(L)`('…{L−1}박 이전으로 돌아가세요')는 그대로다(D ≤ L−1 이라 참).
    지우는 곳: 세션 변경 구독에서 `c.cursor || c.plan` 이면 `lockFail = null` 이고, 떠 있는 플래시가 lockJump 면 함께 지운다(복원·되감기·goto·한 박·setPlan·계획 가져오기·해법 불러오기·truncate 복원이 모두 이 알림 — 복원을 확정한 뒤 낡은 '…읽기만 — 고치려면 …' 이 남지 않는다).
    `setPlanBeat` 는 빈 알림({})이라 같은 커서에서 '이전/다음 박'·타임라인·초상으로 다른 박을 열어도 맥락이 남는다(D 로 복원하면 커서 잠금은 풀린다 — `planEditBlock` 은 잠기지 않은 커서의 지난 박을 막지 않는다. 다만 L 뒤 박은 `PLAN_BEAT_LOCK_TEXT`, 그 박에 이미 퇴장한 배우는 '이미 퇴장'으로 막혀, 잠금 칩 이름 `lockRestoreLabel` 이 planBeat > L 과 gone(행동 바 `gone` — 그 박 시작에 퇴장) 을 따로 말한다: O-123·O-124). 무대가 바뀌면 `app.ts` 가 PlayScreen 을 새로 만들어 함께 사라진다. 메뉴 '↺ 리허설 복원…'(`openRestore(cursor+1)` — 기본 L−1)은 맥락을 쓰지 않는다.
  - (재재검수 O-115 — 잠긴 'N박 보기' 뒤 초점·잠금 칩 이름) `jumpTo` 는 a11y `jumpFocusPlan({locked, hasActor, keyboard})` → {intent, guard} 로 초점을 정한다: 잠긴 커서 + 배우 줄이면 `focusIntent = 'lockRestore'`(키보드·마우스·터치 모두), 잠기지 않은 커서는 키보드 + 배우 줄일 때만 'cats'(분류 버튼 — 전과 같음), guard = 잠긴 커서.
    새 `FocusIntent` 'lockRestore' 의 `intentSelectors` 는 `[LOCK_RESTORE_SELECTOR]`(`[data-testid="btn-lock-restore"]` 하나 — 분류·후보로 넘어가지 않음)라, 다시 그린 행동 바에서 `applyIntent` 가 칩에 `focus({preventScroll: true})` 를 준다.
    `captureFocus` 는 `keepFocusOnRedraw({keyboard, intent, testid})`(= 키보드 초점 ∨ 다음 단계 의도 ∨ testid 'btn-lock-restore')로 거른다 — 마우스·터치로 받은 칩 초점도 기억해, 5초 플래시가 끝나거나 다른 알림으로 행동 바를 다시 그려도 새로 만든 같은 testid 칩으로 돌려준다.
    `renderNow` 는 `restoreFocus` 뒤 `jumpFocusFallback()` 을 부른다 — guard 가 켜져 있고 겹침 창이 없고 초점이 BODY·플레이 화면 밖이면 `controlButton()`(한 박 → 재생/정지 → 되감기 → 메뉴)에 `preventScroll` 초점(배우 없는 줄·칩을 못 찾은 경우의 안전장치 — 재현한 배우 없는 줄은 기존 rescue 가 이미 진행 조작 줄 버튼으로 보냄).
    칩 `aria-label` = `lockRestoreLabel({restoreBeat: D, planBeat, actorName, lockAt})` = '{D}박으로 복원… — 리허설 복원 창을 엽니다. 복원하면 {planBeat}박 {배우} 계획을 고칠 수 있습니다'(보이는 글의 낱말로 시작 — WCAG 2.5.3 이름 속 라벨, 아이콘 '↺' 는 뺌. 맥락이 없으면 D = L−1, 보던 박은 행동 바 계획 박).
    planBeat > L 이면 '… 복원하면 {L}박 마지막 퇴장 전 계획을 고칠 수 있습니다(보던 {b}박 {배우} — 그 퇴장 뒤 박)'(그 박은 D 로 복원해도 예측 잠금 `PLAN_BEAT_LOCK_TEXT`). 보던 박이 배우 퇴장으로 막히는 경우는 가르지 않는다(README '알려진 한계').
    칩으로 연 복원 창을 확정해 칩이 사라지면 초점은 `rescueOrder` 로 행동 바 '◀ 이전 박'(`btn-planbeat-prev`)에 간다(키보드·마우스 같음).
- 입력: 탭 선택→대상 탭(설치) **과** 드래그(작업대 도구→칸, 배우→칸, 장치→칸) 둘 다.
  (독립 검수 RV4) 끌어 놓아 행동을 예약하면 탭 경로처럼 그 배우를 고른다(`selectedActor !== actorId && !planningBlocked()` 이면 `selectActor(actorId)`) — 그래서 첫 리허설 4/7 안내의 '설치' 버튼이 끌어 놓은 뒤에도 있다.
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
  - 실패 패널·결과 창의 [N박 보기](`jumpTo`) 뒤: 잠기지 않은 커서는 키보드일 때만 그 배우의 분류 버튼, 잠긴 커서(마지막 퇴장 뒤)는 입력과 상관없이 행동 바 잠금 칩 '↺ {D}박으로 복원…'(배우 없는 줄은 진행 조작 줄 버튼 — 재재검수 O-115, 위 UI 구성).
  - 겹침 창 호스트의 DOM 자리: 모달이면 플레이 화면 맨 끝, 비모달 실패 패널이면 진행 조작 줄(nav.controls) 바로 앞(도크 안에서는 `display: contents`). 보이는 자리는 position:fixed 로 같다.
- 접근성 구조:
  - 제목: 첫 화면 h1(`title-heading`, tabindex −1). 무대 h1(`play-heading` = 무대 이름) 아래 h2 6개(관객 스크린·무대 뒤·박자 타임라인, 시각적으로 숨긴 배우·행동·진행 조작).
  - 타임라인: grid > row(`.tl-row`, display:contents) > columnheader·rowheader·gridcell. 배우 칸 aria-label 에 현재 박·고른 칸·실패·오차·노출·마감을 넣는다.
  - 분류 버튼: role=group(행동 분류) 안의 button[aria-pressed].
  - 박 진행 알림: 하나뿐인 polite 영역 `#sr-live`(role=status, aria-atomic, `.play` 밖).
  - 모달이 열리면 `.play` 의 자식 중 겹침 창 호스트를 뺀 나머지에 inert 를 걸고, 닫으면 푼다.
  - 실패 패널은 비모달(`role=alertdialog`, aria-modal 없음)이라 inert·Tab 가두기가 없다(터치로 뒤 화면을 볼 수 있음).
    (10단계 J7) 패널은 머리·실패 사실·버튼 줄을 먼저 그리고, 원인·고칠 것 목록 자리에 '원인 계산 중…'(`diag-pending`, 목록 `aria-busy="true"`)을 둔 뒤 다음 작업에서 채운다(`startDiagFill`·`fillDiag` — 11단계에는 이것이 Worker 를 못 쓸 때의 동기 경로다).
    (11단계 K1) 대기 항목은 껍데기를 그리기 전에 진단 Worker 로 보낸다(`postDiag` — 레벨 id·계획·판정 보고서 1..실패 박·대기 항목·구조 시뮬레이션·계획 점검·예산 덮어쓰기).
    Worker 는 무대에 들어올 때 만들어 레벨마다 예열하고(`warm`), 받은 요청 가운데 가장 새 것만 계산한다(`nextPending`). 응답 id 가 기다리는 요청과 같을 때만 채우고(`diagResponseAction` 'apply'),
    다른 id(취소·낡은 패널·새 패널)는 버리며 캐시에도 넣지 않는다('drop'). Worker 를 만들 수 없거나 오류(`error`·`messageerror`)면 이 페이지는 동기 경로(`diagRoute`),
    계산 실패(`ok:false`)·모양이 다른 응답(`diagResponseValid`)이면 그 패널만, 기한(`DIAG_WORKER_TIMEOUT_MS` 5000)을 넘기면 그 Worker 를 버리고 그 패널을 10단계 J7 동기 경로로 채운다.
    (12단계 L7 (b) 복구) Worker 상태는 `a11y.ts` `WorkerHealth` 'ready'(요청을 보냄)·'probing'(새 Worker 에 ping — 동기 경로)·'down'(ping 에도 답 없음 — 동기 경로, 다음 무대에 들어올 때 다시 확인, 한 페이지 최대 `WORKER_RETRY_MAX` 2회)·'broken'(이 페이지는 동기 경로)이고
    `workerHealthNext`·`workerUsable` 로 바꾼다. 기한을 넘기면 그 Worker 를 버리고 새로 만들어 ping 하며 짝 Worker(같은 스크립트)에도 ping 한다. pong 이 오면 'ready' 로 돌아간다(패널 Worker 는 그 레벨로 다시 예열) — 그래서 무응답 뒤에는 패널마다 5초를 기다리지 않는다.
    (12단계 L7 (a) 미리 진단) 둘째 Worker(`prefetchWorker` — 같은 스크립트, 패널 Worker 와 따로 두어 낡은 미리 진단이 패널 요청을 막지 않음)에 계획이 바뀌면(`session.on` 의 plan 변경 — 편집·불러오기·복원·검수 훅),
    무대에 들어오면, 커서가 움직여 예측이 낡으면(`prefetchStale` — 되감아 시작 박 앞으로·찾은 패널 박을 지남·'계속 보기'로 받아들인 실패가 바뀜) `PREFETCH_DEBOUNCE_MS`(150) 뒤 `sendPrefetch` 로
    {levelId, plan, from = 커서 + 1, acked, budget, base = 판정 캐시의 1..k박 보고서·k박 끝 상태}를 보낸다(패널이 떠 있으면 미루고 닫힐 때 다시 봄). 패널이 열릴 때 `prefetchKey`(레벨 id·`prefetchPlanKey` 정규화 계획·실패 박·
    대기 항목·예산 — 정규화 꼴이 아닌 계획은 null 이라 쓰지 않음)로 `prefetchUse` → 'hit'(결과 LRU `PREFETCH_CACHE_MAX` 8 에 있음 — 껍데기 없이 연 순간 채움, DOM 은 K1 채운 뒤와 같고 초점은 첫 버튼, `diagHold` 는 그대로 적용)·
    'wait'(계산 중인 미리 진단이 같은 키 — 새 요청 없이 그 응답, 13단계부터는 아래 경합)·'miss'(디바운스·계산 중인 미리 진단을 취소하고 K1 경로). 응답 키는 주 스레드가 같은 함수로 다시 만들어 맞춰 보고 어긋나면 쓰지 않는다.
    (13단계 M3 기다림 경합) wait 패널은 `a11y.ts` `waitRaceNext`(순수 전이 — 상태 `WaitRace` 'wait'·'race'·'panel'·'done', 사건 `WaitRaceEvent` due·prefetchOk·prefetchBad·panelOk·panelBad·deadline,
    할 일 `WaitRaceAction` send·sync·applyPrefetch·applyPanel·drop·timeout·none)를 `play.ts` `raceEvent` 가 그대로 따른다. 그 미리 진단을 보낸 때부터 `PREFETCH_RACE_MS`(1000)가 지나면
    (`prefetchRaceDelay` — 패널을 열 때 이미 지났으면 바로) 'due' → 같은 대기 항목을 패널 Worker 에 보낸다('race' — 보낼 수 없으면(확인 중·멈춤) 바로 동기 'sync'). 먼저 온 맞는 응답을 쓰고('done'),
    진 쪽은 버린다(패널 요청은 취소·늦은 응답은 `raceLate` 로 세기만, 미리 진단은 끝나면 결과 캐시에만). 미리 진단이 실패·키 어긋남·취소·그 Worker 오류면 패널 Worker 로 옮기고('panel' — 12단계 `rerouteFill` 을 합침),
    경합 중 패널 Worker 가 실패하면 동기, 패널 기한(`DIAG_WORKER_TIMEOUT_MS` 5000 — 패널을 연 때부터)이 지나면 기다리던 쪽 모두 기존 복구('timeout' — `waitRaceOwed`). 같은 키라 어느 쪽 줄을 써도 같다(결정성 — 시간은 고를 쪽만 정함).
    경합을 시작하면 미리 진단 Worker 에 `DiagWorkerClient.owe(보낸 때)`를 건다 — 그 Worker 에서 어떤 메시지든(응답·pong) 오면 풀고, 보낸 때 + 5초까지 아무것도 오지 않으면 기다리는 패널이 없어도 `onStall` → 기존 복구(새 Worker·ping),
    pong 이 오면 `onReady` → 지금 계획으로 미리 진단을 다시 보낸다. 그래서 미리 진단 Worker 가 늘 멈추는 환경에서도 패널마다 5초를 기다리지 않는다. 반대 경우(패널 Worker 만 멈추고 미리 진단이 없는 miss — 13단계 QA O-67)는 아래 14단계 N3 가 덮는다.
    (14단계 N3 (a) 대칭 경합) 미리 진단을 켠 페이지의 miss 패널(K1 경로 — 패널 Worker 에 보냄)도 경합 상태를 둔다. `WaitRace` 는 일곱 상태다 — 13단계 'wait'·'race'·'panel'·'done' 과 그 거울 'miss'(패널 Worker 요청만, 기한 전)·
    'raceMiss'(둘 다)·'alt'(미리 진단 Worker 에 새로 보낸 진단 요청만). 할 일에 `sendAlt`(미리 진단 Worker 로 같은 대기 항목을 진단 요청 `{ type: 'diag' }` 으로 보냄)를 더했고, `waitRaceNext(s, ev, canSend: boolean | RaceCanSend{panel, prefetch})` 의
    boolean 호출은 13단계 표 그대로다. 사건 이름은 Worker 기준이다(`prefetchOk·prefetchBad` = 미리 진단 Worker 응답 — 'raceMiss'·'alt' 에서는 그 Worker 에 보낸 진단 요청의 응답, `panelOk·panelBad` = 패널 Worker 응답).
    원칙(두 방향 같음 — 7 상태 × 6 사건 × 보낼 수 있음 4 경우 168칸이 거울 대칭임을 `a11y.test` 가 확인): (1) 먼저 온 맞는 결과를 쓰고 뒤에 온 것은 버림 (2) 처음 쪽이 기한을 넘기면 다른 Worker 에도 보냄(보낼 수 없으면 동기)
    (3) 한쪽이 빠지면 남은 쪽이 새로 보낸 요청이면 기다리고, 기한을 넘긴 쪽만 남으면 동기 (4) 기한 전에 처음 쪽이 빠지면 다른 Worker 로 옮김(11단계 K1 의 'miss 의 기한 전 실패 → 동기'와 다른 점 — 결정적 실패는 그쪽에서도 실패해 결국 동기).
    `raceStart(src)` = 'wait' | 'miss', `raceFirst(s)` = 처음 기다린 쪽. 미리 진단을 끈 페이지(`__game.diagPrefetch(false)`)의 miss 패널은 경합 상태를 두지 않는다(11단계 K1 그대로).
    두 손잡이(패널 `diagWorker`·미리 진단 `prefetchWorker`)는 요청 id 를 같이 쓰는 증가 수(`diagSeq` — 13단계에는 손잡이마다 따로 세어 겹칠 수 있었음)로 매기고, 처리기는 `onResponse(r, role)`, `DiagSent.via` 가 보낸 Worker 를 기록해
    `clearSent(via)`·`dropDiagRequest(id, via)` 는 그 Worker 것만 지운다. `DiagFill` 에 `altId`(경합으로 미리 진단 Worker 에 보낸 진단 요청 id)·`sentAt`·`raceLimit` 을 더했다. miss 경합을 시작하면 패널 Worker 에 `owe(보낸 때)` 를 건다
    (13단계 미리 진단 Worker owe 와 같은 규칙 — 보낸 때 + 5초까지 아무 답도 없으면 기다리는 패널이 없어도 기존 복구). 진 쪽 진단 요청은 그 Worker 에 취소하고 늦게 온 응답은 `raceLate`(wait)·`missLate`(miss)로 세기만 한다.
    (14단계 N3 (b) 기한 원리) 경합 기한은 `raceLimitMs(첫 Worker.distrusted || 첫 Worker.owing)` — 처음 기다리는 쪽 Worker 를 못 믿으면 0(같은 작업 안에서 바로 다른 Worker 에도 — 다음 작업으로 미루면 패널 그리기 뒤로 약 40ms 밀림), 아니면 `PREFETCH_RACE_MS`.
    못 믿음(`DiagWorkerClient.distrusted` — `workerTrustNext`): 멈춤 판정('stall' — 응답 기한 넘김·빚진 답 없음·ping 무응답)을 받은 뒤 아직 계산 요청(진단·미리 진단)에 보낸 때부터 기한 안에 답한 적이 없음, 또는 지금 기한을 넘긴 요청에 아무 답도 없음(owing — 멈춤 판정 전).
    기한 안 계산 응답이면 다시 믿는다('prompt' — 보낸 시각은 최근 16개만 기억), 느린 답('slow')·pong 은 근거가 아니다. 계약('그 페이지에서 stalls ≥ 1 이면 기한 0')을 두 가지 넓혔다 — owing 도 0(Y1c), 기한 안 답이면 다시 믿음(X3 꼴 복구 뒤 정상 Worker 를 헛되이 두 번 계산하지 않음) — QA O-78, **팀장 승인**(시간은 같은 계산 결과 가운데 어느 것을 쓸지만 정해 줄이 바뀌지 않음 — 검토관 적대 경합 R1~R4 줄 틀림 0).
    시간은 어느 결과를 쓸지만 정한다 — 두 Worker 가 같은 요청(구조화 복제)을 같은 `computeDiag` 로 계산하므로 어느 쪽이 이겨도 줄이 같다(case174·late-maknae × 예산 기본·64 테스트, Chromium 72/72·36/36).
    계획이 바뀌면 보낸 미리 진단을 취소하고 다시 디바운스한다. 무대를 바꾸면 취소하고 응답을 id 로 버린다. `diagBudget()` 훅은 결과 캐시를 비운다.
    버튼 줄(`.fail-card > .row:last-child`)은 `position: sticky; bottom: 0` 이고 패널은 아래 끝이 고정된 자리라, 줄을 채우면 위로 자라고 버튼은 움직이지 않는다.
    채우기 전에 닫거나 낡거나 새 패널로 바뀌면 남은 채우기를 버린다(`cancelDiagFill`). 채운 뒤 DOM 은 한 번에 그리던 때와 같다.
    열릴 때 줄이 캐시에 있으면 초점은 패널 안 첫 버튼(첫 고칠 것의 [N박 보기]), 아니면 패널 자체(alertdialog, tabindex −1 — 채우는 동안 Space 무시)이고, 채운 뒤에도 초점이 패널 자체면 첫 버튼으로 옮긴다(`diagSettled`·`fillFocusMove`).
    그 사이 사용자가 패널 안 버튼으로 옮긴 초점은 그대로 두고 보이게만 한다(`fillKeepFocusVisible`). 채운 뒤 `#sr-live` 에 ' · 고칠 것: …'을 한 번 덧붙인다(`diagReadyText`). 11단계 K1: 같은 조작의 박 진행 알림을 최대 600ms(`DIAG_ANNOUNCE_HOLD_MS`) 붙잡았다가 '박 알림 · 고칠 것: …'으로 한 번에 쓴다(`dom.ts` `holdAnnounce`·`releaseAnnounce` — 취소되거나 알릴 줄이 없으면 바로 놓음). Esc 로 닫을 때 초점이 패널 안이면 연 요소로 돌려주고, Tab 으로 뒤 화면에 나가 있으면 그 자리에 둔다.
    패널 마지막 버튼 다음 Tab 은 '⏮ 되감기'다. 패널이 떠 있는 동안 단축키는 Esc 와 Backspace 만 받는다(`overlayKeyAllowed`, 뒤 화면에 초점이 있어도).
    계획이 바뀌거나 커서가 실패 박 아래로 가면(`failPanelStaleReason` → 'plan'|'rewind', 같은 조작에서 여러 번 오면 `mergeStaleReason` 으로 'plan' 우선) 그 조작 알림 뒤에 패널을 닫고
    `#sr-live` 로 `stalePanelText` — '계획이 바뀌어 실패 원인 창을 닫음 — 다시 진행해 확인'(`STALE_PANEL_PLAN_TEXT`) 또는 '되감아 실패 원인 창을 닫음 — 다시 진행해 확인'(`STALE_PANEL_REWIND_TEXT`)을 낸다(1.2초 지킴).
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
    다시 걸어도 실패하면 `probeRelink.phaseFixAt`(실제 계획 편집 확인)이 있을 때만 '…는 자리는 맞음 — {b0}박 {못}을 그 장치로 옮겨 걸고 {b}박 조정을 주기 P·위상 p로 바꾸기(지금 …) — 그러면 {H}박 {부위} 교대 성공(다시 계산해 확인)'
    (insert 면 '…{b}박에 {배우}가 {바퀴}를 주기 P·위상 p로 조정(그 박 빈 칸에 넣기) — …')이고, 바로 다음 고칠 것 줄이 '함께 고칠 것({b0}박 옮겨 걸기와 함께) — {b}박 {배우}: …'[조정 박]이다.
    확인되지 않았고 `anySubposeOk` 면 '…는 자리는 맞지만 박자가 맞지 않음 — 옮겨 걸고 바퀴 주기·위상 확인'. 예산으로 확인을 다 못 했고 자세 하나도 맞지 않으면 중립 문구. 둘 다 아니면 위 T2 문구.
  - 멈춘 바퀴 교대 실패는 `probeWheelStart`(800박) 결과로 다섯 문구(`restartFixText`): 가동만 / 위상 바꾸기 + 가동 / 옮겨 걸기 + 가동 /
    '…어느 빈 박에 가동해도(다음 박부터 효력) N박 교대가 성립하지 않음(계산해 봄)' / 계산 못 함(예전 문구 + 단서). 교대 예약이 없으면 그 박에 교대를 넣어 한 박 계산한다(`noHandoverText`).
  - MISSED_BUS 교대 실패 처방 순서(11단계 바뀐 점은 아래 '11단계' 항 — K4 linkFirst·K6 퇴장 이동): 교대 예약 없음 → 멈춘 바퀴(start·retune·relink) → 옮겨 걸기 성공·`phaseFixAt` → `handoverBlameFor`(`blameHandover` culprit —
    `handoverEditFixText`: '{b}박 조정을 주기 P·위상 p로 바꾸기(지금 …) — 그러면 {H}박 {부위} 교대 성공(다시 계산해 확인)'·'{b}박 {행동}을 빼기 — …'·
    '{b}박 {도구} 설치 칸을 {칸}으로 바꾸기(지금 …) — …'·'{b}박에 {배우}가 {바퀴}를 … 조정(그 박 빈 칸에 넣기) — …', residual 이면 G3 꼬리 `handoverResidualText`)
    → 일반 문구 + `handoverCaveat` 단서. 창 안 장치에 신호가 없으면 `unlinkedSignalText`(작업대의 아직 안 쓴 못·캠, 거부된 연결의 바퀴, 연결 예약 박).
    - 10단계: 멈춘 바퀴·위상 편집은 J1 을 통과한 것만 처방하고, 걸린 시험은 '…하면 N박 교대는 되지만 {이유}(계산해 봄)' 단서(`restartFixText` 단서 갈래·`phaseEditClause`·`editRejectText`)로만 쓴 뒤 `blameHandover` 로 넘긴다.
      `handoverEditFixText` 에 연결 값('{b}박 {도구} 연결 바퀴를 {바퀴}로 바꾸기(지금 …)')·넣기('{b}박에 {배우}가 {행동}(그 박 빈 칸에 넣기)')·박 옮기기('{b}박 {행동}을 {b2}박으로 옮기기')·거부됨('(지금 … — 거부됨: …)') 문구.
      버튼은 `handoverEditGo`(넣기 = 넣을 박, 박 옮기기 = 새 박). 잔여·동반 꼬리 `editTailText`·`coFailureText`('(같은 박({F}박) … 실패는 이 패널의 다른 항목 — 따로 고침)' — 11단계부터는 아래 [K3] 확인을 통과할 때만).
      I-g 는 `unlinkedSignalFix`(attachTargets 로 그 배우가 그 박에 걸 수 있는 바퀴만, [거부된 예약 박]). 인사 래치 '이미 신호' 거부는 `latchBlockerFix`(signalLinkOf 로 앞선 연결을 짚고, 그 연결을 뺀 구조 진행으로 래치 연결이 받아들여질 때만 '다시 계산해 확인' — 13단계 M5 는 아래 '13단계').
    - 11단계: 막차 놓침 항목 계산은 `missedBusDecision`, 의심 항목은 `suspicionDecision`(패널 메모 — 같은 패널 다른 항목이 동반 처방으로 먼저 불러도 같은 값, 예산은 한 번).
      [K4] 멈춘 바퀴 처방이 있어도 `restart.probe.linkFirst`(그 역할 연결이 다른 역할 바퀴에 걸림)면 `handoverBlameFor(…, { wheelStart })` 를 먼저 쓰고, culprit 이 있으면 그것, 없으면 멈춘 바퀴 처방.
      [K6] 교대를 마쳤거나 역할이 없는 배우(마감 박 실패)는 '더 일찍 교대하고'를 빼고 `probeExitMove` 처방 — `exitMoveFixText`(옮기기 '{b}박 {배우} 퇴장 이동을 {b2}박으로 당기기|미루기'·
      경로 '{b}박 {배우} 퇴장 이동을 ‘{이동}’으로 바꾸기(지금 ‘…’ — 거부됨: …)'·넣기 '{b}박에 {배우}가 ‘{이동}’(그 박 빈 칸에 넣기)' + ' — 그러면 {N}박 탑승(다시 계산해 확인)'), 버튼 [편집 뒤 이동 박·그 배우].
      [K3] 동반 꼬리는 자리표로 두었다가 패널의 본 계산이 끝난 뒤 채운다(`makeTails` — 12단계 L6 부터 `diagnosePanel` 이 모든 항목 본 계산 뒤 항목 순으로 resolve). 동반 실패 항목의 원래 처방(`coFixOf`)을 이 편집과 함께
      `coFixHolds` 로 확인했을 때만(`coFixHoldsFor` — 이 편집이 그 처방 편집에 그대로 들어 있으면 다시 계산하지 않음) `coFailureText` '…따로 고침', 아니면(무너짐·확인 못 함·계산된 처방 없음)
      `coChangeText` '(같은 박({F}박) {부위·배우 실패}의 처방이 바뀔 수 있음 — 고친 뒤 다시 진행해 확인)'. 의심 원인 줄에도 같은 꼬리.
      [K5 → 12단계 L8 b] 래치 예약이 없고 커튼콜 박 시작에 머리 경첩에 계획 연결 신호가 있으면 `latchStealFix` '{b}박 {배우}의 {도구} 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 걸 수 없음 — '[b·그 배우] +
      그 항목을 래치로 바꾼 계획의 구조 진행 결과: 래치 연결이 받아들여지고 원래 성공하던 교대를 지키면 '그 연결을 래치로 바꾸기(그러면 {b}박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)' + 부작용 꼬리(`tailFacts`),
      교대를 잃으면 '그 연결을 래치로 바꾸면 … 받아들여지지만 {H}박 {부위} 교대를 잃음(계산해 봄)', 바꿔도 거부되면 '그 연결을 래치로 바꿔도 {b}박 인사 래치 연결이 거부됨(계산해 봄)', 예산 부족이면
      '그 연결을 래치로 바꾸기(래치 연결이 받아들여지는지는 다시 계산 한도를 넘어 확인하지 못함)'. 계산하지 않은 '빼기'는 쓰지 않는다(QA O-53). 인사 성공은 단정하지 않는다.
      예산 부족 갈래는 실제 레벨에서 도달할 수 없다(13단계 M6 — 엔진 증명: BOW 가 첫 실패인 패널은 110박 BOW 하나뿐이라 예산 64 를 다 받고, 구조 진행 비용 (110 − b + 1)/32 ≤ 3.44 < 64). 방어 경로로 남긴다(`latchBlockerFix`·14단계 `latchValueFix` 도 같음 — N1 후보 최대 2 + J5 하나 ≈ 10.3 < 64, 테스트는 예산 0~3 으로만 낸다). 단 의심 한도가 110박에 처음 닿아 SUSPICION 이 같은 패널 앞 항목이 되는 꼴은 이 증명 밖이다(잠금 뒤에도 큐 실패 없는 윤곽 오차가 있음 — RULES R-12.14d 단서. 14단계 N4 탐색 2649변형에서 0 — 증명은 아님, QA O-77).
    - 12단계(L1·L2·L4·L5·L6·L8 — 엔진 12단계 API 를 문구로):
      [L1·L5] 부작용 꼬리 `sideEffectTailText`(`newlyRejectedText`·`newlyAcceptedText` 도 이것): 묶음 ' (그러면 {목록}이 거부됨)'(목표 박 이하 K7 + 목표 박 뒤 `laterRejected`, 딸린 거부 제외) →
      ' (그러면 {목록}도 대상이 없어 거부됨)'(`dep`) → ' (그러면 {목록}이 새로 받아들여짐)'(`beforeGoal` + 목표 뒤 K7′ — 다른 목표의 제 계획도 같은 말) → 꼬리가 예산으로 끊기면 ' ({N}박부터 다른 행동에 미치는 영향은 다시 계산 한도를 넘어 확인하지 못함)'.
      목록 = '{b}박 {배우} {행동}' 박 순 앞 `TAIL_SHOW`(2)개를 '·'로 + ' 외 N개'(엔진 목록이 `ENGINE_TAIL_KEEP` 4(= 엔진 REJECT_KEEP)에 닿았으면 ' 외 N개 이상'), 같은 (박, 배우)는 한 번.
      역할 큐 지목의 잔여 예고는 `residual` 과 `freshFailure` 중 이른 것(새 실패면 `handoverResidualText` '(이것만 고치면 {b}박 {실패}({부위·배우})로 다시 멈춤 — …)', 그 박이 동반 실패보다 앞이면 동반 꼬리 생략).
      [L2 b] `editRejectText`: `breaks.origOk === false` 면 '{H}박 {부위} 교대를 고칠 길이 막힘', 아니면 '{H}박 {부위} 교대를 잃음'(단서 '…하면 N박 교대는 되지만 …(계산해 봄)').
      [L6] `diagnosePanel`(패널 캐시 — 키 = 레벨·보고서 길이·실패 박·실패 목록·한도 덮어쓰기·예산·계획): 1) 모든 항목 본 계산(`diagnoseLinesRaw` — 엔진 호출은 모두 `tails: false`, 캐시 키에 tails 포함, 꼬리는 `Tails.side`·`co`·`res` 자리표)
      2) L4 올릴 처방 고르기(`promoPick`) 3) 꼬리를 항목 순·만든 순으로 남은 예산에서(`tailFacts` — 같은 편집·목표는 패널 메모) 4) J6 정리(`dropRepeatedParts`) 5) L4 넣기(`promoteComputed`).
      `diagnoseFailure(f_k)` 는 패널 전체를 계산하고 k번째를 준다 — 어느 항목·경로(동기·Worker·미리 진단)·순서로 불러도 같은 줄. `diagnoseSingle` 은 예산 객체를 받는 호출(그 실패 하나, 승격 없음).
      [L4] 고칠 것 줄마다 `FixMeta`{computed, safe}: safe = 편집 첫 박..패널 박 Fp 판정 진행을 끊김 없이 했고 Fp 앞 새 실패가 없으며 Fp 의 실패는 원래 것뿐(`blameSafe`·`residualSafe`).
      첫 항목에 computed 줄이 없으면 첫 항목의 다른 부위 줄의 safe 교대 편집(`OtherRoleItem.promo` — '{부위} {H}박(●) 교대 실패 — {교대 편집 처방}{꼬리}', [편집 박·배우]) → 둘째 항목의 safe 처방 줄 → 그 항목의 다른 부위 줄 → … 순으로
      첫 것을 첫 항목의 첫 고칠 것 줄 바로 앞에 넣는다. 원인 줄 순서는 그대로이고 뒤 항목의 처방 줄도 그 항목에 그대로 남는다.
    - 13단계(M1·M2·M4·M5·M7 — UI 진단 담당 1·2차):
      [M1] 승격 확인 몫 `DIAG_PROMO_BUDGET` = 36(가중 판정 진행 박, 본 예산과 따로). L4 후보 가운데 확인이 본 예산에 끊긴 것(`FixMeta.pending` — 역할 큐 지목은 (iii)·(iv) 확인이 끊기고 freshFailure·Fp 앞 잔여가 없을 때 `blameMeta`,
      편집 확인 처방(교대·phaseFix·재가동·퇴장 이동)은 잔여 확인이 cut 이고 반증이 없을 때 `editMeta`, 다른 부위 줄은 `OtherPromo.pending`)만 `promoChecker` 로 확인한다 — 편집을 넣은 계획을 편집 첫 박 b 부터 패널 박 Fp 까지
      판정 진행(시작 = 구조 진행 상태 b − 1 + 원래 판정 보고서의 의심 — 엔진 확인기와 같은 시작), 넣은 행동이 모두 받아들여지고 b..Fp − 1 실패 없음·Fp 실패는 모두 원래 Fp 실패(같은 사유·역할·배우)면 확인(`remain` = Fp 실패),
      아니면 반증. 비용 (Fp − b + 1) × judged 가 남은 몫을 넘거나 Fp 가 인사 판정 박(`level.totalBeats`)이면 확인하지 않음(올리지 않음 — `promoCheckCount.over`). 같은 편집은 패널 안에서 한 번(메모). 후보 순서는 L4 그대로.
      [M2] `remainTailText(level, Fp, remain)` — 승격 줄 끝 ' (이것만 고치면 {Fp}박 {실패 요약}은/는 그대로 남음 — 그다음 고칠 것 참고)'(여러 실패는 '·', remain 이 비면 ''). remain: 승격 확인 몫으로 확인한 후보는 그 진행이 Fp 에 남긴 실패 전부,
      엔진 확인이 끝까지 간 다른 부위 줄은 `fpRemain` 가운데 첫 항목 자신의 실패(그 줄 동반 꼬리는 omitSelf), 확인된 뒤 항목 줄은 없음(그 줄의 잔여·동반 꼬리가 이미 말함). 모든 꼬리를 채운 뒤 줄 끝에 붙인다(M4 꼬리 뒤 맨 끝).
      [M7] `fixInfo`: 그 항목의 실패를 고치지 못함이 계산된 처방 줄(`FixMeta.refutes` — 의심 (3) 갈래 걸쇠 유지 지목에 `suspicionStaysText` '(이것만으로는 F박 의심이 한도 밑으로 내려가지 않음 — 계산해 봄)'이 붙은 줄)은
      computedFix 로 치지 않고 `refutedFix`. 첫 항목이 refutedFix 면 `promoPick` 이 strict — 후보의 remain(엔진 확인 `fpAll` 또는 승격 확인 진행)에 첫 항목 자신의 실패가 없을 때만 올린다(R145·MM4945).
      [M4] 인사 꼬리 `bowChangeText(sc, sideCut)`: (a) ' (그러면 인사가 {n}회가 됨 — 계산해 봄)'(이른 인사 수도 바뀌면 ' (그러면 인사 {n}회·이른 인사 {e}회가 됨 — 계산해 봄)'), (b) ' (그러면 {b}박부터 머리 움직임이 달라짐 — 인사는 끝까지 진행해 확인)',
      cut ' (인사에 미치는 영향은 다시 계산 한도를 넘어 확인하지 못함)'(같은 처방의 부작용 꼬리도 sideCut 박에서 멈췄으면 ' (인사와 {N}박부터 다른 행동에 미치는 영향은 다시 계산 한도를 넘어 확인하지 못함)' 하나로), 그 밖 ''(부작용 한도 단서만 그대로).
      `makeTails` 의 `side(main, edit, goal, skip?, bow = true)` 가 편집이 있으면 부작용 묶음 뒤에 인사 꼬리 자리표를 남긴다(부작용 한도 단서는 그 자리표 쪽에서 씀 — 사실 → 단서). J5 `latchBlockerFix`·K5 `latchStealFix` 호출부는 `bow = false`(목표가 인사).
      `diagnosePanel` 순서: 1) 본 계산 2) `promoPick`(M1·M7 — 다른 부위 줄에서 만들 승격 줄은 첫 항목 꼬리 순서에) 3) 꼬리 `resolve`(항목 순) 4) `budget.limit += W`(`DIAG_BOW_BUDGET` 16) 뒤 `resolveBow` — 승격 줄 → 항목 순, 항목 안은
      표시 순서(`displayOrdered` = `a11y.ts` `diagDisplayOrder` — 첫 고칠 것 → (15단계 V6) 바로 뒤 '함께 고칠 것' 줄(배우와 무관하게 모두 — O-91) → 원인 → 나머지 고칠 것), 줄 안은 글에 나온 순서, 같은 편집은 패널 메모 4′) (15단계 V5) `resolveHint`(항목 순·줄 순 — 미뤄 둔 힌트 교대 보존 확인, 남은 본 예산 + W) 5) J6 정리 6) L4 넣기 + M2 꼬리 7) (14단계 N2) 승격 줄이 없고 첫 항목에 계산된 처방이 없으면(`!computedFix`) 묶음 단계 `pairStage`(묶음 몫 Q — 아래 14단계). 캐시 키에 `P{P}`·`W{W}`·`Q{Q}`(`DiagnoseOptions.promoCheck`·`bowCheck`·`pairCheck` — 패널 캐시에 맞으면 묶음을 다시 찾지 않음).
      `diagnoseSingle`(예산 객체 — 측정·테스트)도 본 계산 → 꼬리 → 남은 예산 + W 로 인사 꼬리 → (15단계 V5) `resolveHint`(한도는 끝난 뒤 되돌림, 쓴 양에는 듦).
      [M5] `latchBlockerFix`(J5) 는 표지 없는 '…그 연결을 빼거나 다른 작동기로'를 내지 않는다: 빼도 래치가 거부되면(!latchOk — 계산이 반증) '— 그 연결을 빼도 {p}박 {래치} 연결이 거부됨(계산해 봄)'(처방 아님 — 편집 없음).
      (13·14단계의 예산 부족·계산 오류 단서와 받아들여지는 갈래는 '…빼거나 다른 작동기로(빼면 …)'였다 — 15단계 V2 에서 아래처럼 바꿈, QA O-81.)
      '…다른 작동기로 옮기기(… 교대를 잃음 — 계산해 봄)' 갈래는 14단계 N1 b 에서 사실 단서로 바뀌었다(아래).
    - 14단계(N1·N6 — UI 진단 담당 1차, N2 — UI 진단 담당 2차, 엔진 14단계 API 를 문구로 — RULES R-12.14d·R-12.14h):
      [공통 확인] `latchProbe(level, ctx, plan2, from, latch{beat, actor, actuator}, budget)` — J5 `latchBlockerFix`·K5 `latchStealFix`·N1 `latchValueFix` 가 같이 쓰는 구조 진행(from 박 → 끝 박, 가중 1/32 × 박 수 — 패널 본 예산 안,
      넘으면 'limit'·상태 없음·예외는 'error'). 결과 'ran' {latchOk, latchReason, lost(원래 성공하던 교대 가운데 H0 이하에 성공하지 못한 첫 것), reblock(N6 — 래치가 ACTUATOR_ALREADY_LINKED 면 그 박까지 그 작동기에 받아들여진 마지막 다른 연결)}.
      리팩터링 전후 줄이 같음을 말뭉치로 확인(UI 진단 1차).
      [N1 a] `latchRuleCandidates(level, la)`(export) — 래치 연결의 동력원이 커튼콜 박(`level.bow.cueBeat`)을 가진 큐가 아니거나 작동기가 bow2·머리 창에 닿을 수 있는 장치(`deviceWindowCells`)가 아니면 맞지 않는 칸만 규칙 값으로 바꾼 후보(레벨 순), 다 맞으면 [].
      `latchValueFix` 가 앞 `LATCH_VALUE_TRIES`(2)개를 `latchProbe` 로 시험 → 'ok'(래치 받아들여짐·교대 잃음 없음) 첫 고칠 것 '{p}박 {래치} 연결 동력원을 …로·작동기를 …로 바꾸기(지금 … — 거부됨: …) — 그러면 {p}박 {래치} 연결이 받아들여짐(다시 계산해 확인)'
      (글은 J2 `changeFixText` — 맞는 칸은 적지 않음) + `tl.side(…, bow = false)` 부작용 꼬리, [래치 박·그 배우], FixMeta {computed: true, safe: false}(승격하지 않음) / 'limit'(첫 후보를 시험하지 못함) 같은 글 + ' (래치 연결이 받아들여지는지는 다시 계산 한도를 넘어 확인하지 못함)' 한 줄만 /
      'refuted' J5 줄 뒤에 계산 사실 줄('…바꿔도 {p}박 … 거부됨(계산해 봄)( ({b'}박 {배우}의 {도구} 연결이 {작동기}에 이미 신호를 걸었음))'·'…바꾸면 … 받아들여지지만 {H}박 {부위} 교대를 잃음(계산해 봄)'). BOW 항목에서 N1 a 를 J5 보다 먼저 본다.
      [N1 b] `latchBlockerFix` 의 '잃음' 갈래는 '…— 그 연결을 빼면 {p}박 {래치} 연결은 받아들여지지만 {H}박 {부위} 교대를 잃음(계산해 봄)'(편집 없음 — 계산하지 않은 '다른 작동기로 옮기기' 없음).
      [N6] '빼도 거부됨' 줄 끝 ' (빼면 {b'}박 {배우}의 {도구} 연결이 [새로 ]받아들여져 {작동기}를 다시 막음)'(같은 진행의 reblock — 원래 받아들여지지 않던 항목이면 '새로').
      [N2] `DIAG_PAIR_BUDGET` = 64(묶음 몫 Q — 본 예산·P·W 와 따로 — 15단계 묶음 눈금으로 96, 아래), `DiagnoseOptions.pairCheck`(덮어쓰기, 0 = 끔), 계측 `pairCheckCount` {panels, tries, found, used}. 본 계산이 묶음 목표를 모은다(`CoreOut.pairTargets: PairTarget[]` {roleId, T, first: 본 계산 blameHandover, own} —
      MISSED_BUS 항목은 교대 처방이 계산 처방이 아니고 `hb.culprit` 이 없으면 자기 역할(own), `otherRoleItems` 는 살핀 교대 실패 가운데 단일 지목이 없는 것(다른 고칠 것 줄이 그 부위를 짚어 줄을 내지 않는 경우 포함), `CoreOut.latchTarget` = '이미 신호'로 거부된 래치 연결).
      `pairStage(level, ctx, opts, fs, outs, budget, Q)`: 목표 순(같은 역할·박 한 번)으로 `blameHandoverPair(…, { first, budget: createBlameBudget(Q), untilBeat: Fp, tails: false })` — 첫 항목 자신의 교대가 아니면 `residualSafe`(L4 와 같은 잣대) + M2 꼬리,
      첫 항목이 `refutedFix`(M7)면 패널 박에 첫 항목 실패가 남지 않는 것만, 함께 가동(alsoStart)이 낀 묶음은 버림(방어). 없으면 `latchTarget` 으로 `blameLatchPair`(두 연결 빼기만). 묶음 몫 객체의 패널 메모에 본 계산 메모를 옮겨 담아 꼬리를 센다.
      글: `pairFixText(level, steps, ctx, head, goal)` = '{head}두 곳을 함께 고치기: {편집1} · {편집2} — 그러면 {goal}(다시 계산해 확인)'(편집 글 `handoverEditStepText` — 기존 `handoverEditFixText` 본문을 떼어 낸 것, 기존 출력 같음),
      head = '{부위} {T}박(●) 교대 실패 — ' 또는 '{p}박 {래치} 연결 거부 — '. 버튼 = `handoverEditGo(steps[0])`. 두 편집의 배우가 다르면 `partnerLine` '함께 고칠 것({pairEditWord(편집1)}와 함께) — {배우}: {편집2}'[b2·그 배우] 줄을 더한다(같은 배우면 없음).
      `promoteComputed(lines, ...pairLines)` 가 첫 항목 첫 고칠 것 자리에 넣는다(줄 여러 개를 받도록 바꿈).
    - 15단계(V2·V3·V7 — UI 진단 담당 1차, V1 Q·V4·V5·V6 — UI 진단 담당 2차, 되살리기 묶음·Q 96 — 보완 담당, 엔진 15단계 API 를 문구로 — RULES R-12.14·R-12.14c·R-12.14d·R-12.14f·R-12.14h):
      [V2] `latchBlockerFix` 받아들여지는 갈래 '{머리}그 연결을 빼기(그러면 {p}박 {래치} 연결이 받아들여짐 — 다시 계산해 확인)'(편집 = 그 연결 빼기, FixMeta {computed: true, safe: false} — 승격하지 않음,
      `tl.side(…, skip = 래치 연결 자신, bow = false)` 부작용 꼬리·인사 꼬리 없음), 예산 부족 '{머리}그 연결을 빼면 {p}박 {래치} 연결이 받아들여지는지는 다시 계산 한도를 넘어 확인하지 못함', 계산 오류 '…받아들여지는지는 확인하지 못함'(명령 없음).
      BOW 분기는 래치 값이 인사 규칙 밖이면(`latchRuleCandidates` ≠ ∅) 이 '빼기' 줄에 `FixMeta.refutes`(M7 — 인사 실패를 고치지 못함이 규칙으로 정해짐)를 달아 묶음 단계가 돌게 한다. '다른 작동기로'는 어느 갈래에도 없다.
      [V3] `latchRepairFix(level, ctx, planned, bad, budget)` — 래치 연결 예약이 있고 '이미 신호'(N1 a·J5 몫)가 아닌 거부, 또는 받아들여졌는데 값이 규칙 밖일 때(받아들여졌고 규칙 값이면 null). 후보 `latchRepairCands`:
      (1) 같은 박 규칙 값(`latchRuleCandidates` 앞 `LATCH_VALUE_TRIES` 2 — 엔진 `validateAction` 이 받아들이거나 막는 것이 '이미 신호'뿐인 값) → (2) 같은 배우의 빈 박(그 배우 계획 항목 없음, 커튼콜 큐 박 앞)으로 옮기기 —
      |q − p| 거리 순·같으면 앞 박, 값은 규칙 값(맞으면 지금 값), `validateAction` ok 만. 검사마다 `LATCH_LEGAL_WEIGHT`(= structural / 4 = 1/128 가중 박 — 실측 2.0~3.2µs, export) — 모자라면 거기서 멈춤(scanned false). 모으는 상한 `LATCH_REPAIR_TRIES`(2, export).
      검사는 원래 구조 진행의 그 박 시작 상태(거부된 래치는 효과가 없어 편집 계획과 같음 — 같은 박 앞선 배우 차지는 못 보므로 '합법'은 `latchProbe` 가 마저 확인). 후보마다 `latchProbe`(편집 첫 박부터 끝까지 구조 진행) →
      'ok' = 래치 받아들여짐·교대 잃음 없음(받아들여진 래치는 + 엔진 `bowChangeOf` 정확 계산 `to.inWindow === 1 && to.early === 0`). 글: 값 바꾸기 J2 `changeFixText`(N1 a 문체) + ' — 그러면 {q}박 {래치} 연결이 받아들여짐(다시 계산해 확인)' |
      옮기기 '{p}박 {래치} 연결을 {q}박으로 옮기기(지금 {p}박에서는 거부됨: …)'·'…{q}박으로 옮기고 {칸들} 바꾸기(지금 {p}박 {값} — 거부됨: …)' | 받아들여진 래치 '… — 그러면 인사 1회·이른 인사 0회가 됨(다시 계산해 확인)'.
      [박·그 배우 — 옮기기면 새 박], FixMeta {computed, safe: false} + `tl.side(…, bow = false)`. 확인 못 함은 사실·단서: 'refuted'(마지막 후보 — '…바꿔도|옮겨도 {q}박 … 거부됨(계산해 봄)' + 막은 연결, '…바꾸면|옮기면 … 교대를 잃음(계산해 봄)',
      '…바꾸면 인사 n회·이른 인사 e회가 됨(계산해 봄)', '…바꿔도 인사 수가 그대로임(계산해 봄)'), 'limit'('… (래치 연결이 받아들여지는지는 | 인사가 한 번이 되는지는 다시 계산 한도를 넘어 확인하지 못함)' · 합법성 검사도 못 함 '{p}박 인사 래치 연결을 받아들여지게 고칠 값·박은 다시 계산 한도를 넘어 확인하지 못함'),
      'none'(모든 빈 박 검사 — '{p}박 {래치} 연결은 [인사 규칙 값(커튼콜 큐·인사 장치)으로 바꿔도·]같은 배우의 다른 빈 박으로 옮겨도 받아들여지지 않음(계산해 봄)' + 도구 주인이 다른 배우면 ' ({래치}는 {배우} 작업대 도구)').
      BOW 분기 순서: 예약 없음 → K5 → 일반 문구 / '이미 신호' → N1 a `latchValueFix` → J5 → (V7) — 셋 다 줄을 내지 못하면(규칙 값 래치에 사전 신호 등) 아래로 / 그 밖 → `latchRepairFix` / 받아들여졌고 규칙 값 → 안내
      '{p}박 인사 래치 연결은 인사 규칙 값으로 받아들여짐 — 103~110박 머리 창 그림자를 가리는 장치·배우를 확인'(편집 없음 — 말뭉치 0회).
      일반 문구 '‘설치 → 인사 래치’'는 래치 연결 예약이 없을 때만. 값 바꾸기가 '이미 신호'로 반증되고 `latchProbe.reblock`(막은 계획 연결)을 찾으면 `LatchPairHint`{latch, from, to, drop, rejectedReason}을 `CoreOut.latchPair` 로 남긴다(N1 a·V3 공통).
      [V7] '이미 신호' 갈래에서 `latchBlockerFix` 가 null(앞선 연결이 계획 연결이 아님 — 사전 신호)이고 N1 a 가 'refuted' 면 그 반증 사실 줄을 첫 고칠 것으로 두고 끝낸다(일반 문구 없음 — 단위 테스트로만 확인, QA O-89).
      [독립 검수 RV3] BOW 항목의 원인 줄은 래치 유무와 판정한 인사 수를 따로 적는다(처방·거부 원인 줄은 그대로 — 1538패널 같음).
      래치 연결 예약이 없으면 래치 줄(박 없음, 래치 주인 배우) '{래치} 연결 예약이 없음 — {C}박 커튼콜에 {경첩}은 {b}박 {배우}의 {도구} 연결로 {꼬리}'
      (`bowDeviceSignalText` — 엔진 `signalLinkOf` 로 커튼콜 박 인사 장치에 걸린 연결(계획 사실)을 찾음, 연결 갈래 '…{b}박에 걸린 {도구} 연결로…'·'…처음부터 걸린 {도구}(으)로…'·'…{경첩}에 걸린 신호가 없음'·출처 없음이면 맨 머리만).
      [재검수 RV8] {꼬리}는 연결과 커튼콜 박 C 의 신호 수신을 가른다 — `bowSignalFlow(level, {struct, plan}, sl, C)` → `BowSignalFlow`. 판정은 엔진 `resolveBeat`(core/resolve — 판정 경로 그대로, C박 시작 상태로 그 박의 `fired`·`camDriven`)이고 규칙을 다시 쓰지 않는다:
      'fires'(그 도구가 C박에 발화·구동 — bow2 진행 중 재발화 무시·캠이 같은 자세로 구동도 여기) '{동력원} 신호를 받음'(RV3 문구 그대로) |
      'stopped'{beat s, actor}(동력원 바퀴가 C박 시작에 멈춰 있음 — s = 구조 기록에서 마지막으로 가동 → 멈춤이 된 박, actor = 그 박에 받아들여진 자동 아닌 그 바퀴 '정지'의 배우) '{바퀴}에 이어져 있지만 {바퀴}가 {s}박 {배우}의 정지로 멈춰 있어 신호가 오지 않음'(기록을 못 찾으면 '{바퀴}가 멈춰 있어 …') |
      'idle'(0..C−1 박 끝 어디서도 가동된 적 없음) '{바퀴}에 이어져 있지만 {바퀴}가 가동되지 않아 신호가 오지 않음' |
      'quiet' wheel '{바퀴}에 이어져 있고 {바퀴}는 가동 중이지만 {C}박에는 {도구}가 발화하지 않아(캠이면 구동하지 않아) 신호가 오지 않음' · cue '{큐}에 이어져 있지만 {C}박에는 {도구}가 발화하지 않아(캠이면 구동하지 않아) 신호가 오지 않음' |
      'unknown'(그 박 시작 상태가 없거나 엔진 계산 오류) '{동력원}에 이어져 있음'(수신은 단정하지 않음).
      패널 예산을 쓰지 않는다(한 박 `resolveBeat` + 바퀴 상태 한 번 훑기 — p99 0.012ms, 결정적). K5 처방 줄 '…이미 신호를 걸어 인사 래치를 걸 수 없음'은 R-5.5(작동기 하나에 신호 연결 하나) 용어라 바퀴가 멈춰도 참이어서 그대로다.
      110박 인사 실패 1538패널 중 그 박에 신호가 없는데 '받음'이라 쓴 패널 15 → 0 이고 바뀐 것은 그 15패널의 래치 줄뿐이다(처방·판정·거부 원인 줄 바뀜 0). 처방 따라하기 열한 말뭉치는 열 묶음 패널 3,541 중 바뀐 패널 9(래치 줄만 — (X) 고정물 패널 바뀜 0)·연쇄 성공 2,001 그대로·수신 단정 38 모두 참(`1864b0b` 코드는 9 거짓).
      이어서 판정 줄 `bowJudgedLine(level, {reports, struct}, upto)` → {text, beat: C}([C박 보기]): '인사 판정: {ws}~{we}박 창 안 인사 {n}회[(구간)] · 이른 인사 {k}회[({b}박 시작)|(첫 시작 {b}박)][ · 창 밖 인사 {m}회(…)][ · {p}박에 시작한 인사는 끝나지 않음] — {C}박 커튼콜 {자세}'.
      자세는 '세부 자세 1~4 머리 모두 {말}' 또는 '세부 자세 1~4 머리: a·b·c·d'(`BOW_CLASS_WORD` {N: '안 숙임', B: '숙임', X: '어긋남'}), 숙임(B)이 하나도 없으면 끝이 '— {C}박 커튼콜에 머리가 숙여지지 않음({자세})'.
      인사 수는 보고서의 인사 분류로 R-8.2 를 다시 센 `replayBowTrack` 과 엔진 `bowCounts` 로 센다(패널 예산을 쓰지 않음 — p99 0.011ms, 신호 출처 0.005ms, QA O-105).
      래치 연결이 받아들여진 패널은 엔진 메시지 원인 줄 대신 이 판정 줄을 쓰고(엔진 메시지는 항목 머리 줄에 그대로), 래치 줄은 래치 예약이 없을 때만이다.
      [V1] `DIAG_PAIR_BUDGET` = **96**(엔진 `PAIR_COST` 눈금 — UI 진단 2차 80, 보완이 엔진 `origSame` 여유로 96, 팀장 확정 O-85 — 위 '성능 목표'). `pairScaled(qb, fn)`: 남은 몫 ÷ `PAIR_COST.scale` 을 한도로 fn(UI 계산)을 돌리고 쓴 양 × scale 을 몫에 더함(한도 소진도 옮김 — 결정적).
      [V3 묶음 (2′)] `latchPairStage(level, ctx, h: LatchPairHint, qb)` — 두 편집(막는 연결 빼기 · 래치 값 바꾸기)을 넣은 계획을 `pairScaled` 로 `latchProbe`(받아들여진 래치면 + `bowChangeOf` 인사 1·0)해 확인되면 N2 틀 줄:
      '{p}박 {래치} 연결 거부 — 두 곳을 함께 고치기: {b}박 {도구} 연결을 빼기 · {p}박 {래치} 연결 … 바꾸기(지금 … — 거부됨: …) — 그러면 {p}박 {래치} 연결이 받아들여짐(다시 계산해 확인)'(받아들여진 래치면 머리 '{창}박 인사 판정 실패 — '·목표 '인사 1회·이른 인사 0회가 됨')
      + `tl.side(…, skip 래치, bow = false)`, 버튼 박 순 첫 편집, 배우가 다르면 `partnerLine`. 엔진 `blameLatchPair(opts.values)` 와 같은 잣대이나 화면은 이 함수를 쓴다(엔진 옵션은 쓰지 않음).
      `pairStage` 순서(15단계): (1) 교대 묶음 `blameHandoverPair` → (1′) 되살리기 묶음 — `Tails.restore`(아래 V5 가 적은 `RestoreTarget`{drop, lost, rn})마다 엔진 `blameRestorePair(…, { budget: qb, untilBeat: Fp, tails: false })`,
      `!residual && !residualExhausted && !coFailures.length`(패널 박까지 실패 없음)인 첫 것 — 글 '{역할} 장치는 필수 박(●)마다 … — 두 곳을 함께 고치기: {편집1} · {편집2} — 그러면 {H}박 {부위} 교대 성공 · {Fp}박까지 실패 없음(다시 계산해 확인)' + `tl.side(pair, edit, H)`(인사 꼬리 포함)
      → (2′) `latchPairStage`(`CoreOut.latchPair` 가 있을 때) → (2) 막는 연결 둘 `blameLatchPair(…, { budget: qb })`. 묶음 단계는 첫 항목에 계산된 처방이 없거나 반증된 처방(`refutedFix` — V2 '빼기' 포함)만 있을 때 돈다.
      [V4] `windowFactText(level, hb, part, holder, reason)`(export) — MISSED_BUS 원인 줄 가운데 진단한 교대 실패 줄(`dec.hf`) 끝에, `hb.windowDevices` 가 빈 배열이고 엔진 사유 꼬리에 '창 안 장치:'가 없을 때만
      ' · {부위} 창 안에 설치된 장치 없음({배우} 작업대의 {장치·…} 설치 예약 없음)'(괄호는 `missingBench` 가 있을 때만 — 처방 아님). 엔진 'bench' 묶음은 N2 틀 그대로 J2 넣기 문체 '{b}박에 {배우}가 {장치}를 {칸}에 설치(그 박 빈 칸에 넣기)'.
      [V5] `roleBlameLines` 의 `hintText`: G7 단서(`g7Caveat` — 한도 '확인하지 못함'·'하나만 바꿔서는 …')가 붙은 D2 힌트(`stuckFixText`)가 정지(+ 짝 재가동)·옮기기·조정 빼기를 짚으면 그 빼기 묶음마다
      (a) 엔진 후보가 그 항목 하나를 빼 본 결과(`tested && fixes === false && breaks.origOk !== false`)가 있으면 그것(새 계산 없음), (b) 없으면 `Tails.defer` 로 미뤄 `Tails.keep(edit)`(= `handoverKeepProbe` — 편집 첫 박 b 부터
      원래 성공하던 교대(H0 ≥ b) 가운데 가장 늦은 박까지 판정 없는 진행, 가중 1/32 × 박, 패널 메모)로 확인. 잃으면 `stuckFixText(…, { lost })` 가 그 갈래를 '…을 빼면 {H}박 {부위} 교대를 잃음(계산해 봄)'(명령 없음 —
      조정의 '그 전 값'·옮기기의 '원래 자리로 되돌리기'도 내지 않고 '바퀴 (주기·)위상을 다시 맞추기' 갈래는 그대로)로, 지키거나 확인 못 하면 지금 힌트 그대로. 잃은 빼기 하나는 `Tails.lose(drop, lost, rn)` 로 (1′) 목표에 적는다.
      `Tails` 에 15단계 `keep`·`defer`·`resolveHint`(V5 — 인사 꼬리 뒤 남은 본 예산 + W 에서 항목 순·줄 순)·`lose`·`restore`(보완). 계측 `hintKeepCount`(export).
      [V6] 표시 순서 `displayOrdered` = a11y `diagDisplayOrder(줄)`(아래 표시 순서 항).
  - 교대 뒤 장치가 박자를 놓친 실패에는 `blameRoleCue` 의 culprit 을 첫 지목으로 쓴다(R-12.14). 대상은 잠금 뒤 걸쇠 유지 moved=false·moved=true(9단계 H5), 잠금 뒤 필수 박 큐 실패, 교대 뒤 큐 실패로 오른 의심이다.
    지목은 culprit → 묶음 → 값 바꾸기 `culpritChange`('{b}박 조정을 주기 P·위상 p로 바꾸기(지금 …)') 순이다.
    - 원인 줄: '{b}박 {배우}: {행동} — 이 행동을 빼면 {F}박(●) {부위} 큐가 통과함(다시 계산해 확인)'. F 가 걸쇠 유지면 '{F}박(○) {부위} 제자리가 통과함'. culprit 이 정지면 짝 재가동 줄을 둘째로 둔다.
    - 첫 고칠 것: '{부위} 장치는 필수 박(●)마다 움직이고 빈 박(○)엔 그 자세를 지켜야 함 — ' + 행동 종류별 처방 + [b박 보기].
      culprit.via = intruder 면 '{부위} 창에 다른 장치 그림자가 들면 {부위} 큐가(제자리가) 어긋남 — {b}박 {도구} 설치를 빼거나 {부위} 창에 그림자가 닿지 않는 칸에 두기'(옮기기도 같은 꼴).
      residual 이 있으면 끝에 '(이것만 고치면 {r}박(●|○) {부위} 큐에서 다시 어긋남 — 고친 뒤 다시 진행해 확인)'. 사전 설치 역할은 교대 줄 대신 '처음부터 장치가 맡은 {부위}(교대 없음) — …부터 어긋남'.
      정지는 다음 박이 그 역할 필수 박(●)이면 '정지(·짝 재가동)를 빼기', 빈 박이고 그 박에 그 배우가 빈 칸이며 재가동이 받아들여지면(`restartSlotOk`) '정지를 빼거나 바로 다음 박에 재가동'(짝 재가동이 더 늦으면 '…재가동을 다음 박으로 당기기'), 아니면 '정지를 빼기'.
      조정의 '그 전 값'은 후보의 `before` 값이고, 지금 값과 같으면 생략한다. 옮기기는 '원래 자리(…)로 되돌리기'.
    - culprit 이 없으면 같은 값 재조정(noop)을 뺀 'F 직전 마지막 장치·바퀴 행동' 첫 줄 끝에 '(이 행동 하나만 빼서는 고쳐지지 않음 — 여러 행동이 겹쳤을 수 있음)'을 붙인다.
      패널 공유 예산 때문에 시험하지 못했으면 `notCheckedFixText` '(다시 계산 한도를 넘어 고칠 행동을 확인하지 못함 — {F}박 앞 장치 행동들을 함께 확인)'.
      한 줄에 배우가 다른 편집이 둘이면 둘째를 '함께 확인할 것 — {배우}: …' 다음 줄로 나눈다(`partnerLine` — 버튼 배우 = 첫 편집 배우).
      원인 줄 끝에 J1 걸림 이유 '(이 행동을 빼면 F박(●) {부위} 큐는 통과하지만 {이유} — 계산해 봄)'.
      같은 값 재진술과 함께 빼면 통과하면(`culpritGroup`, M7 — F 뒤 untilBeat 전 재진술 포함, O4 → 20·22·24박) 묶음 줄 '…둘 다 빼면 … 통과함'[재진술 박 보기]과 '함께 빼기' 처방을 더한다. 그런 행동도 없으면 설치·연결 박.
      묶음도 없으면 첫 고칠 것 끝에 '(이 행동 하나만 바꿔서는 고쳐지지 않을 수 있음 — {F}박 앞 장치 행동들을 함께 확인)'(`mayNotFixText`).
  - 의심 한도 실패: (1) 오차 박에 실패한 역할 첫 둘의 `blameFor`(trackSuspicion) 지목(culprit → 묶음 → `culpritChange`) — `culpritSuspicion.ok` 일 때만
    (예산으로 의심 확인을 못 했으면 처방 끝에 `SUSPICION_UNCHECKED` '(이것으로 의심이 한도 밑으로 내려가는지는 다시 계산 한도를 넘어 확인하지 못함)') →
    (2) `blameSuspicion` culprit: 원인 줄 `suspicionCauseText`, 첫 고칠 것 `suspicionFixText`(값 바꾸기·넣기, 새로 성립한 교대 '…교대도 성립') →
    (3) 일반 문구, [N박 보기] = peak 구간 안 첫 오차·노출 박. (1)·(2) 처방은 노출 처방보다 앞에 두고, 지목이 있으면 '오차 박을 탭해 …' 줄은 내지 않는다.
    노출 처방(독립 검수 RV1 — RULES R-12.14b): `exposureFixText(level, {struct, plan}, beat, actor)` — 기본 `EXPOSURE_FIX_TEXT` '드러난 박에 그 배우를 날개가 올라가는 박(●)에 걷게 하거나, 서지 말고 수그려 걷기'.
    드러난 박이 날개 필수 박이고, 구조 진행 상태로 다시 그린 그 박 장면에서 실제 날개 그림자의 `holdIoU`(R-7.4b H)가 지정 서브포즈 가운데 하나라도 0.80 미만이고, 목표 날개 폴리곤을 caster 로 더하면 그 배우 노출이 네 서브포즈 모두 0.10 이하일 때만
    '{b}박은 날개 필수 박(●)이지만 실제 날개 그림자(장치·역할 소품)가 목표대로 움직이지 않아 드러남 — 목표 윤곽은 몸을 가려 주지 않음(날개가 목표대로 움직였다면 가려짐 — 계산해 봄): 그 박에 날개 장치가 목표대로 움직이게 고치거나, 서지 말고 수그려 걷기'(3225계획 중 RV1 로 +10 이 새로 생긴 19계획과 같음 — QA O-99).
    (3) 이라도 계산된 걸쇠 유지 지목 줄이 있으면 오차 박 줄 앞에 두고 단서(`holdSuspicionCaveat` — '이것만으로는 F박 의심이 한도 밑으로 내려가지 않음 — 계산해 봄' 또는 '확인하지 못함')를 붙인다.
  - MISSED_BUS·SUSPICION·POST_EXIT_CUE 패널에는 실패 박까지 어긋난 다른 역할마다 `otherRoleLines`(최대 2, 같은 (박, 배우) culprit·secured 역할은 뺌)
    '다른 부위도 어긋남: {부위} {F}박(●|○)부터 — {b}박 {배우}: {행동}' 줄을 첫 고칠 것 앞에 넣는다(9단계: 어긋난 역할을 판정 보고서로 먼저 정해 처음 어긋난 박 순으로 2개 찰 때까지만 계산,
    교대 실패 줄은 `handoverBlameFor`, 같은 패널 고칠 것 줄이 짚은 부위는 '원인 하나로 정해지지 않음' 줄 생략(`covered`), 한도에 걸리면 '(다시 계산 한도를 넘어 원인을 확인하지 못함)',
    주 지목 없는 의심 (3) 갈래는 머리 '부위별로 어긋남:'(`prefix`)). 같은 박 실패 여럿 패널에서는 앞 항목이 다룬 부위의 줄을 뒤 항목에서 생략한다(`dropRepeatedParts` — 항목 본 계산 결과 `CoreOut`{lines, spoke, other, …}).
    12단계 L8 (a): 행동을 짚은 줄은 계산한 사실의 표지를 가진다 — 교대 지목 '… — 이 행동을 빼면 | 조정을 … 바꾸면 {H}박 {부위} 교대 성공(다시 계산해 확인)', 역할 큐 빼기 '(이 행동을 빼면 통과 — 다시 계산해 확인)'·값 바꾸기 '(… 바꾸면 통과 — 다시 계산해 확인)',
    D1 연결 지목(계산하지 않음) '(연결된 장치가 {부위} 목표와 거의 겹치지 않음 — 이 연결을 고치면 {H}박 교대가 되는지는 확인하지 못함)', 못 찾으면 '(다시 계산 한도를 넘어 원인을 확인하지 못함)'.
    - 표시 순서는 첫 고칠 것(`.diag.fix.lead`) → 원인들 → 나머지 고칠 것(`a11y.ts` `diagDisplayOrder`). 휴대폰에서 첫 고칠 것과 [N박 보기]가 스크롤 없이 보인다(O-16).
      (15단계 V6 — O-82) `diagDisplayOrder(lines)` 는 kind 배열이나 `{kind, text}` 줄을 받는다. 줄을 주면 첫 고칠 것 바로 뒤(줄 순)에 이어진 '함께 고칠 것(' 줄(`isPartnerLine` — 머리 `DIAG_PARTNER_HEAD`, export)을 첫 고칠 것 바로 다음·원인들 앞에 둔다
      (kind 배열만 주면 예전 순서). 배우와 무관하게 이 머리의 줄을 모두 올린다 — N2 두 배우 묶음·V3 래치 묶음·V4 설치 넣기 묶음·되살리기 묶음·9단계 H4 같은 배우 두 편집 줄, 그 밖에 `partnerLine` 이 만드는 줄(J1 정지·재가동 빼기·M7 같은 값 빼기·멈춘 바퀴 함께 가동 등).
      계약 V6 의 '배우가 다른 묶음'보다 넓지만 한 처방의 둘째 편집을 바로 아래 둔다는 같은 원리라 팀장이 받아들였다(O-91 — 스크린샷 45·51 화소 변경은 이 결정의 결과). play.ts `diagItems` 가 줄 전체를 넘기고 그 줄에 class `partner`(`.diag.fix.partner .dtext` 굵기 600 — 첫 고칠 것과 같음)를 단다.
      `diagReadyText`(낭독 '고칠 것: {첫 고칠 것}')·버튼 줄 자리(K1)는 그대로. e2e: YY42 3단계 1280×800 둘째 줄 524~574px / 800·Tab diag-go-2 → diag-go-4 → diag-go-39, M5 Pixel 7 486~530px / 839.
    - 같은 계획·같은 실패는 `play.ts` diag 캐시(입력은 실패 박까지의 판정 보고서)·미리 진단 결과 캐시와 `diagnose.ts` 패널 캐시(`diagnosePanel`)·`blameFor`·`suspicionFor`·`handoverBlameFor`(LRU 24 — 키 = 입력 + 호출 시작 때 남은 예산·소진 여부,
      맞으면 그때 쓴 예산을 다시 더함) + 패널 메모(예산 객체마다)로 한 번만 계산한다. 패널 전체를 한 예산으로 같은 순서로 진단하므로 결과는 (계획, 실패, 예산)만의 함수다
      (`blameComputeCount`·`clearBlameCache` 는 테스트용).
  교대 전 퇴장 시도는 '🔒 … 먼저 N박(●)에 교대'(testid `still-bound`, `still-bound-go-N`)로 알린다.
- 검수 훅 `window.__game`(debug.ts): `panelsVisible()`(세 패널 화면 가시 비율), `ui()`, `point()`, `load()`, `goto()`, `setPlan()`, `select()`, `planBeat()`, `diagnose()`(실패 패널 줄),
  `backstage()`, `solutions()`, `step()`·`play()`·`pause()`·`rewind()`, `state()`·`report()`·`outcome()`, `inertCount()`(모달 배경 inert 수 — 닫히면 0),
  `diagStats(reset?)`(진단 계측 {calls, hits, ms, lastMs, openMs(10단계부터 껍데기만), shellMs(클릭 → 패널 DOM), fillMs(클릭 → 줄 채움 끝, 대기 중 null), deferred, canceled, lastKey, 11단계 K1 worker(Worker 로 채웠나)·workerMs·workerStructMs·postMs·applyMs·syncCalls(주 스레드 `diagnoseFailure` 수 — Worker 경로는 0)·workerCalls·fallbacks·dropped,
  12단계 L7 pf(마지막 패널의 미리 진단 사용 'hit'|'wait'|'miss'|'off'|null)·prefetch(누적 sent·done·hits·waits·waitHits·misses·mismatches·canceled·dropped·errors·skipped, lastMs·lastSimMs·lastStructMs·lastDiagMs·lastWallMs·lastBeat·postMs,
  13단계 M3 races·raceWinPrefetch·raceWinPanel·raceSync·raceLate·stalls, 14단계 N3 missRaces(miss 패널의 패널 Worker 요청이 기한을 넘겨 미리 진단 Worker 에도 보냄)·missWinPanel·missWinPrefetch·missSync·missLate·panelStalls(기한을 넘긴 패널 Worker 가 끝내 답하지 않아 복구)·
  fastRaces(처음 기다린 쪽 Worker 를 못 믿어 기한 0 으로 바로 경합 — wait·miss 합)), 13단계 M3 raceAt(마지막 경합 패널에서 경합을 시작한 때 — 패널 연 뒤 ms, 없으면 null — 14단계부터 wait·miss 두 방향)·raceWin('prefetch'|'panel'|'sync'|null),
  14단계 N3 raceFrom('wait'|'miss'|null — 마지막 패널이 경합 상태를 둔 쪽)·raceLimit(그 패널에 건 기한 ms — 0 = 기한 0)} — 시간은 표시용, 진단 입력에 쓰지 않음),
  11단계 K1·K2 `diagWorker(on?)`(경로 route·broken·disabled·created·errors·timeouts·budget — on 으로 Worker 경로 켜기·끄기, 끄면 미리 진단도 끔. 12단계 L7: health(ready|probing|down|broken)·probes·pongs·probeTimeouts·retries, 13단계 owing·stalls, 14단계 N3 distrusted(멈춤 판정 뒤 아직 계산 요청에 기한 안에 답한 적 없음 — 이 Worker 를 처음 기다리는 패널은 기한 0), prefetch = 미리 진단 Worker 의 같은 정보),
  12단계 L7 `diagPrefetch(on?, {clear?})`(미리 진단 켬·끔 — 끄면 다음 패널부터 11단계 K1 경로, clear = 결과 캐시 비움. 돌려주는 값 on·active·state(off·debounce·pending·ready·idle)·req·pred·cache·worker(13단계 M3 owing·stalls 포함)·stats·
  race(13단계 M3 — limitMs·fill(지금 패널의 경합 상태 wait|race|panel|done|null — 14단계 miss|raceMiss|alt 더함)·raced·raceId·waitMs·last{prefetchId, panelId, win, from}, 14단계 N3 from(지금 패널 wait|miss|null)·altId(미리 진단 Worker 에 보낸 경합 진단 요청 id)·
  limitNow(이 패널에 건 기한)·next{wait, miss}(지금 처음 기다리면 걸 기한 — 못 믿는 Worker 면 0)·distrusted{panel, prefetch})), `diagHold(ms?)`(줄 넣기를 늦춰 채우는 중 조작 점검 — e2e 용),
  13단계 M3 `diagRace(ms?|null)`(경합 기본 기한 덮어쓰기 — 측정용, null = 기본 `PREFETCH_RACE_MS`, 14단계부터 miss 경합에도 같은 값·못 믿는 Worker 면 이 값과 무관하게 0, 어느 결과를 쓸지만 바뀌고 줄은 같음),
  `diagBudget(n?)`(패널 예산 덮어쓰기 — 예산 측정용, n > 0 만 받고 0·음수·null 은 기본 예산으로 되돌림 — QA O-70), `longTasks(reset?)`(PerformanceObserver longtask 기록) 등.
  e2e 는 관측·준비에 쓰고 조작 단언은 실제 탭·키로 한다. 주요 testid: `title-heading`·`play-heading`·`sr-live`·`skip-action`·`judge-preview`·`menu-keys`·`inspect-q-0~3`·`fail-panel`·`diag-go-N`·`btn-fail-rewind`·`btn-fail-restore`·`btn-fail-continue`·`diag-list`·`diag-pending`(채우기 전 대기 줄 — 목록 `aria-busy`)·`tutorial`·`btn-tut-next`·`btn-tut-skip`·`tut-hold`(보류 중), 클래스 `.diag.fix.lead`·`.diag.fix.partner`(15단계 V6)·`.held`,
  독립 검수 수정 RV2 `lock-reason`(잠긴 커서의 잠금 이유)·`btn-lock-restore`('↺ {D}박으로 복원…' — 실패 맥락이 없으면 D = L−1. 재재검수 O-112·O-115 부터 글이 실패 맥락을 따르고 `aria-label` 이 있다, 새 testid 는 없음)·`restore-out`(복원 창 출력 — 잠긴 박이면 '— 🔒 …읽기만'),
  재검수 수정: 기존 `btn-restore-ok`·`restore-panel` 에 더해 새로 `btn-restore-cancel`(복원 창 '취소' — RV6)·`fail-tail`(실패 패널 꼬리 문구 — RV9)·`btn-result-failpanel`(결과 창 '✕ {b}박 실패 원인 보기' — RV10)·`btn-fail-reopen`(검사 막대 '{b}박 실패 원인 다시 보기' — RV10 이어하기가 되살림)·`btn-result-reopen`(진행 조작 줄 '🏁 결과' — RV6 보강).
  훅 주의(독립 검수 수정): `__game.setPlan`·`__game.schedule` 은 잠긴 커서에서도 계획을 바꾸고(RV2 UI 막음 밖 — QA O-98), `__game.goto(total)` 은 결과 창을 띄우지 않는다(RV5 결과 창은 한 박·재생·처음부터 관람·계속하기·마지막 박으로 리허설 복원 확정(재검수 RV6) 길 — 대신 '🏁 결과'가 이름 '결과 보기'로 나타나 누르면 결과 창).
- 휴대폰 세로·가로·태블릿 반응형. DOM 터치 대상 ≥ 44px. 무대 뒤 캔버스 칸은 좁은 폭(320·360px)에서 44px 보다 작을 수 있어 탭 스냅(가장 가까운 후보 칸)으로 보정한다.

## 테스트·검증 명령

- `npm test` — 엔진·UI 단위 + 인수(D1–D6) + 해법 회귀
- `npm run verify` — 저장된 해법을 헤드리스 재생해 기대(통과/실패)와 비교, 박별 요약
- `npm run e2e` — 빌드 미리보기(4173)를 Playwright(Chromium)로 열어 단언하고 스크린샷을 `docs/qa/` 에 덮어쓴다(120항목, 스크린샷 107장 — 재재검수 수정). FAIL 이 있으면 종료 1.
  - 재재검수 수정(`a97aae9` 재재검수 O-112·O-115 — 코드 커밋 `b966bf6`): 120항목(118 + N-47·N-48), 스크린샷 106·107 새로(모두 107장). 전체 실행 PASS 117·WARN 2(L-3·L-4)·FAIL 0·INFO 1(W-1) — 검수 담당 스크린샷 포함 1590.8초·`--no-shots` 1500.9초, 팀장 최종 트리(O-123 고침·N-48 보강 뒤) `--no-shots` 1477.2초(콘솔 오류 0).
    묶음 `rv` 는 `a97aae9` 빌드 PASS 14·FAIL 2(N-47 단언 12/30·N-48 12/28 통과 — 칩·안내·칩 복원 창 42, 보기 뒤 초점 btn-rewind·btn-fail-reopen·BODY, 칩 이름 없음), 재재검수 수정 최종 트리 PASS 16(N-47 30/30·N-48 28/28, 257.5초 — N-48 은 팀장 보강 earlier Space·O-123 이름 포함).
    같은 트리 `--only=a11y,keys,d5,fail,blame,hold,reh2 --no-build` 77항목 PASS 76·WARN 1(D5-UI-4 — 구조상)·FAIL 0(1424.6초) — 기존 단언은 바꾸지 않았다(N-37·N-41 S6 은 칩을 ◀ 로 열어 실패 맥락이 없고, N-44 는 F = C = 110 이라 D = L−1 = 34 로 같음).
    새 항목: N-47(O-112 — main-late-dul 50박(43박 잠김)에서 다시 연 35박 패널 꼬리 '(기본 34박)'·패널 복원 34 → '35박 보기' = 잠금 칩 '↺ 34박으로 복원…'·안내 '…고치려면 ‘34박으로 복원…’'·칩 복원 창 기본 34(빠른 칸 '잠기기 전(42박)'·잠금 이유 본문 '…42박 이전으로' 그대로),
    같은 커서의 다음 박·타임라인에서 유지·메뉴 복원 42, 결과 창 첫 실패 줄 '35박 보기'도 34 → 기본값대로 확정하면 34박·35박 둘째 편집, 되감기·무대 다시 불러오기·실패 맥락 없는 타임라인 보기는 42, RV9 계획 '9박 보기'는 34 — 1280×800·Pixel 7, 단언 30),
    N-48(O-115 — 잠긴 '9박 보기'(110박 인사 실패)·'35박 보기'(50박) 뒤 250ms 초점 = 잠금 칩(1280×800 Enter·Space·클릭, Pixel 7 탭 — 5.5초 뒤 안내가 끝나도, Space 는 커서 그대로), 칩 이름 ⊇ 보이는 글·'리허설 복원'·'{박}박 {배우}'·'고칠 수 있', 잠기지 않은 키보드 보기 = 분류 버튼, 배우 없는 줄 = 진행 조작 줄 버튼, 실패 맥락 없는 타임라인 보기 = 칩 42, 이미 퇴장한 배우의 박(막내 21박) 이름 = '…막내 퇴장 전 박의 계획…'(O-123) — 단언 28).
  - 재검수 수정(`1864b0b` 기준 RV6~RV10·RV6 보강 — 커밋 `56e668a`·`bcc01a7`·`1ba1c57` + 보강 `0212af7`): 118항목(112 + N-41~N-46), 스크린샷 105장(100~105 새로 · 바뀐 기존 13장 다시 찍음: 38·41·46·59·65·76·81·85·88·89·90·91·98). 전체 실행 PASS 115·WARN 2(L-3·L-4)·FAIL 0·INFO 1(W-1) — 스크린샷 포함 1532.4초, 깨끗한 전체 실행 `--no-shots` 1507.9초(판정 118/118 같음), `--only=lat` 단독 8/8 PASS(676.9초).
    묶음 `rv` 는 `1864b0b` 빌드 PASS 8·FAIL 6(N-41~N-46), 재검수 수정 트리 PASS 14. 같은 트리 `--only=a11y,keys,d5,fail,blame,hold,reh2` 75항목 PASS 74·WARN 1(D5-UI-4 — 구조상)·FAIL 0 — 기존 단언은 바꾸지 않았다.
    새 항목: N-41(RV6 — 결과 창(성공·실패)·실패 패널(리허설 1 16박·잠긴 46박)에서 연 복원 창의 취소·Esc·바깥 탭은 연 화면으로, 마지막 박으로 확정하면 결과 창, 잠금 이유에서 연 창은 닫기만 — Pixel 7·1280×800 터치),
    N-42(RV7 — 108박부터 재생 중 메뉴·복원 창·내보내기를 열면 3.8초 동안 박 그대로·결과 창이 덮지 않음·취소해도 다시 재생하지 않음), N-43(RV8 — 래치 줄 신호 갈래(멈춘 바퀴·가동 안 된 바퀴·가동 중 발화 없음)를 엔진 기록과 대조, 판정·처방 줄은 `1864b0b` 그대로),
    N-44(RV9 — 잠긴 110박 실패 패널 꼬리 '원인 확인 → 복원 → 수정'·기본 34박 = 패널·잠금 칩 복원 창 기본값, iPad Pro 11 프로필·Pixel 7), N-45(RV10 — 16박 실패 뒤 새로고침 → 계속하기 = 같은 16박 패널·'16박 실패 원인 다시 보기'(진단 Worker 3초 늦춤에도 같은 줄)·22박 '✕ 실패' 결과 창의 '✕ 16박 실패 원인 보기' — 1280×800 터치),
    N-46(RV6 보강 — 결과 창을 Esc·바깥 탭으로 닫은 뒤 '🏁 결과'(화면 안·44px·Tab 으로 닿음 → 같은 결과 창 → '다음 무대'), 마지막 박 전·모달·결과 창 열림에서는 숨김 — Pixel 7 세로·가로·1280×800 터치).
    바뀐 단언: N-40 래치 줄 정규식을 RV8 여섯 갈래로 넓힘(`rv8CheckLatch` — 갈래마다 엔진 기록 `bowSignalRecord` 와 대조).
  - 독립 검수 수정(`75cbe48` 기준 RV1~RV5 — 작업 트리): 112항목(105 + N-37·N-38·N-39·N-39b·N-39c·N-40·D3-UI-4), 스크린샷 99장(95~99 새로, 04·11·38·44·59·65·81·85·88·89·90·91 다시 찍음, 93 은 되돌림).
    첫 전체 실행(스크린샷 포함 — 1350.8초) PASS 106·WARN 2·FAIL 3(N-22·N-27·N-34 — RV3 원인 줄 문구 계약 변경에 15단계 단언이 걸림, QA O-109)·INFO 1 → 단언을 RV3 문구로 고친 뒤 `--only=blame --no-shots` 33/33,
    깨끗한 전체 실행 `--no-shots` **PASS 109·WARN 2(L-3·L-4)·FAIL 0·INFO 1(W-1)**(1289.3초, 콘솔 오류 0), `--only=lat` 단독 8/8(624.2초). 새 묶음 `rv`(N-37~N-40·D3-UI-4)는 `75cbe48` 빌드 PASS 1(E-1)·FAIL 7, 작업 트리 빌드 PASS 8.
    바뀐 단언: I-3i (4a)(RV2 — 잠긴 44박 패널은 읽기 전용, G8-3 은 잠기지 않은 main-late-mat 45박으로), D3-UI-2 42박 관측 0.010 → 0.023(RV1), N-22·N-27(R57)·N-34(EARLY) 원인 줄(RV3). 문구 계약을 바꾼 담당은 `--only=blame,hold` 를 먼저 돌린다(O-109).
    새 항목: N-37(RV2 — 해법 A 43박 잠김, 초상·계획 박·키·칸 탭·끌기·타임라인 모두 계획 그대로, '↺ 42박으로 복원…'·실패 패널 '리허설 복원…'(main-double-yawn 46박 → 기본 42박) 뒤 편집), N-38(RV4 — 첫 리허설 집게 끌기·탭 뒤 4/7 '설치' 버튼, Pixel 7 가로·iPad Pro 11 가로),
    N-39·N-39b·N-39c(RV5 — 리허설 1 22박·리허설 2 16박·종합 무대 110박을 첫 완주·처음부터 관람·새로고침 뒤 계속하기로: 결과 창, 리허설은 '다음 무대'), N-40(RV3 — NAIL·NOLATCH·EARLY 인사 패널 두 줄을 엔진 기록 `bowTrack`·105박 `bowClass` 로 대조),
    D3-UI-4(RV1 — 날개 정지 42박·가동 지연 10박 141/383·+10, 해법 A 같은 박 +0·42박 최대 2.34%).
  - 15단계 검수 1회차(보완 전 트리 — Q 80): 105항목(101 + N-33·N-34·N-35·N-36), 스크린샷 93장(88~93 새로, 45·51·59·77·81·87 다시 찍음) — 1회 전체 실행 PASS 101·WARN 2(L-3·L-4)·FAIL 1(P-12 a-miss 535.1ms — 처방 따라하기 검증관 Node 작업과 겹침, O-90)·INFO 1(W-1),
    2회 PASS 102·WARN 2·FAIL 0·INFO 1, `--only=lat` 재측정 8/8 PASS. 새 항목·바뀐 단언(N-19·N-30·N-32·N-33·N-34·N-35·N-36)은 14단계 커밋 `7053181` 빌드에서 모두 FAIL(QA.md §8 '15단계 대조 확인'). 새 단언 꼴: `fit`(V6 — 둘째 줄 class·전문·[N박 보기] 순서·창 안·스크롤 0·Tab 순서), `bench`(V4 — T−1 박 상태의 작업대·무대·계획 설치 항목), `hos.dev0`(장치 IoU 가 모두 0).
  - 15단계 검수 2회차(보완 뒤 최종 트리 — Q 96): 105항목, 스크린샷 94장(94 새로 — W2_2s2 되살리기 묶음) — 두 전체 실행(1회 옛 호스트 1260.7초·2회 새 호스트 1178.6초 — O-96) 모두 PASS 102·WARN 2(L-3·L-4)·FAIL 0·INFO 1(W-1), `--only=lat` 8/8 PASS.
    2회차 단언 N-32 OO37(Q 96 으로 되찾은 묶음)·N-35 O2_4 설치 넣기 묶음·N-36 W2_2S2 되살리기 묶음 첫 줄, `7053181` 빌드 대조 32항목 중 FAIL 7(N-19·N-30·N-32·N-33·N-34·N-35·N-36) 그대로. 검토관 단독 `--no-shots` 1회 같은 판정(1141.4초).
  - 14단계 검수: 101항목(98 + N-31·N-32·P-14), 스크린샷 87장(85~87 새로) — 1회 전체 실행 PASS 97·WARN 2(L-3·L-4)·FAIL 1(P-12 — 부하 겹침)·INFO 1(W-1), 2회 PASS 98·WARN 2·FAIL 0·INFO 1, `--only=lat` 단독 8/8 PASS. 새 항목·바뀐 단언 7개(N-8d·N-19·N-27·N-30·N-31·N-32·P-14)는 13단계 커밋 `bc3ed38` 빌드에서 모두 FAIL(QA.md §8 '14단계 대조 확인').
  - 대상: 터치 첫 플레이(D6), D1~D5 화면판, 세 패널 동시 표시(P-*, 세 패널 모두 ≥ 60% 아니면 FAIL), 새 규칙 화면판(N-*), 반사실·침입·잔여·의심·다른 부위·위상·사전 설치·가동 박 처방(N-8d·N-8e·N-9c·N-10·N-11~N-14), 교대 실패 편집·위상 편집 두 줄(N-15), 교대 보존·걸쇠 유지 지목·다른 부위 줄 모순 0(N-16), 교대 처방이 의심을 늘리지 않음(N-17), 모든 편집 처방의 교대 보존·연결 바퀴(N-18), 신호 거부·래치·줄 정리·버튼 배우(N-19), 값 순서·동반 실패(N-20), 대기 역할 장치 보호·공유 바퀴 retune 금지(N-21), 래치 자리 뺏김·퇴장 이동·부작용 꼬리(N-22), 새로 받아들여짐 꼬리(N-23), 12단계 부작용 밝힘·피함(N-24 — YY42·R15·Y27), K4 과차단 바로잡기·거짓 단서 없음(N-25 — W6·W26), SPEC 반대 전략 퇴장 이동·딸린 거부(N-26 — main-late-maknae·main-late-mat·X89), 계산 처방 승격·원인 줄 복구·다른 부위 줄 표지(N-27 — Y33·YY53, `scenarioBlame10` 표지 불변식), 13단계 승격 확인 몫·'제자리' 꼬리·반증된 처방 뒤 승격(N-28 — MM756·Q107·MM4945·R145, 스크린샷 78·79), 인사 부위 변화 꼬리(N-29 — Y117·YY65·R185·YY42, 스크린샷 80), 래치 차단 '빼도 … 거부됨'·예산 단서(R177 + `diagBudget(2)`)·말뭉치에 없던 꼴 DEP3·DEP4·L2_BLOCKED·L2_LOST·FRESH·K5_REJECT·K5_LOST(N-30, 스크린샷 81~84 — 14단계 M5 는 인사 래치 묶음 + 함께 고칠 것 [8박·둘째] + N6 꼬리로 바뀜, 6·8박을 함께 빼면 끝까지 성공),
    14단계 인사 래치 값 바꾸기(N-31 — BB10 Pixel 7·Y187 1280, 13단계 '…다른 작동기로 옮기기' 없음·따르면 끝까지 성공, 대조: 13단계 명령대로 2박 하품 캠을 옮기면 20박 막차 놓침, 스크린샷 85)·두 편집 묶음(N-32 — WW13 Pixel 7 같은 배우·함께 고칠 것 줄 없음, YY42 3단계 1280 배우가 다름·함께 고칠 것 [4박·맏이], 하나씩만 고치면 그 교대 실패·둘 다면 끝까지 성공, 스크린샷 86·87),
    14단계 바뀐 단언 N-8d T2·N-19 Z119·N-27 YY53(첫 고칠 것이 묶음 줄 — 원래 첫 고칠 것은 그다음, 묶음대로·하나씩 고친 계획을 다시 계산),
    15단계 J5 '빼기'(N-33 — R177 Pixel 7, '다른 작동기로' 없음·따르면 9박 래치 받아들여짐·끝까지 성공, 대조: 14단계 글대로 6박을 꼬리 부채로 옮기면 35박 의심 한도, 스크린샷 88)·래치 값·박(N-34 — RB 옮기기·NSA·EARLY 인사 1·0·NOLEGAL 사실(4·7·9·12박으로 옮겨 다시 계산 — 모두 거부)·
    V_4 래치 값 묶음 1280(둘째 줄 함께 고칠 것 520~570px·Tab 7 → 9 → 9, 7박만 빼면 110박 이른 인사·값만 바꾸면 거부), 스크린샷 89~91)·설치 빠뜨림(N-35 — O2_10 Pixel 7 묶음·원인 줄 창 사실을 8박 시작 상태로 대조, 설치만·연결만은 8박 실패, O2_4 1280 원인 줄 사실, 스크린샷 92)·
    힌트 대신 잃음 사실(N-36 — OO44 3단계 1280·W2_2 2단계 Pixel 7, 빼거나 그 전 값이면 39박 날개 교대 실패·원래는 성공, 스크린샷 93),
    15단계 보완 반영(검수 2회차 스크립트 — N-32 에 Q 96 으로 되찾은 OO37 묶음, N-35 O2_4 는 설치 넣기 묶음 [1박·맏이]·하나씩은 39박 실패, N-36 W2_2 2단계는 되살리기 묶음 [4박·맏이]이 첫 고칠 것·V5 사실 단서는 그다음, 스크린샷 94 — 실행 결과는 QA.md), 15단계 바뀐 단언 N-19 R109·N-30 R177@2(V2 문구)·N-32 YY42 3단계·N-30 M5(V6 위치) — 처방대로 고친 계획을 브라우저 엔진으로 다시 계산해 대조(밝힌 인사 수·남는 실패·거부도 — `outs.early` 포함), 실패 패널 화면 맞춤(O-16), 실패 패널 보임(P-9 — 미리 진단 끔)·패널 먼저 표시(I-3j — 미리 진단 끔)·진단 Worker·버튼 자리 고정·채우는 중 탭·폴백(P-11)
  - 대상(12단계 L7·13단계 M3·M8): 실제 흐름 줄 채움(P-10 — 계획을 넣고 실패 박 앞으로 가 1초 뒤 '한 박', < 300ms PASS·300~500 WARN), 미리 진단(P-12 — (a-wait) 계획·박을 넣자마자 Playwright '한 박'(왕복 사이 디바운스가 지나 대개 wait)·(a-miss) 같은 `evaluate` 안에서 `setPlan`·`goto` 뒤 디바운스 전에 `element.click()`(miss — 11단계 K1 경로) 각각 < 500ms (b) 실제·차가운·동기 경로 줄 같음 (c) 편집 연타·되감기 뒤 낡은 미리 진단 없음 (d) 답하지 않는 Worker — 첫 패널만 5초 기한, 다음 패널은 < 1.5초·동기·같은 줄),
    미리 진단 기다림 경합(P-13 — `diagWorker-*.js` 앞에 'prefetch 를 한 번이라도 받은 Worker 는 그 뒤 모든 메시지 무시' 코드를 붙여 미리 진단 Worker 만 멈춤, 실제 흐름 R237·case174·R145 × 1280·Pixel 7 패널마다 줄 채움 < 1.5초·(b) 동기 줄과 같음, `raceAt`·`raceWin` 은 관측),
    14단계 대칭 경합·기한 원리(P-14 — (a) 'warm 을 받은 Worker(패널 Worker)는 그 뒤 모든 메시지 무시' 코드로 패널 Worker 만 멈춤 + miss(같은 `evaluate` 안 `element.click()`) R237 → 멈춤 판정 뒤 miss case174·R145: 셋 다 < 1.5초·첫 패널 `raceFrom` 'miss',
    (b) P-13 코드로 미리 진단 Worker 멈춤 판정·복구 뒤 case174 를 넣고 200ms 뒤 한 박: `raceLimit` 0·`raceAt` < 100ms·< 1.5초 — 줄은 모두 P-12 (b) 동기 줄과 같음, 멈춤 판정 뒤 600ms 이상은 관측)
  - 대상: 입력(I-*). 키보드·접근성 I-3~I-3j 는 1280×800·iPad Pro 11 가로에서 본다(I-3i 는 Pixel 7 터치도).
  - 대상: 세로/가로 레이아웃(L-*), 콘솔 오류(E-1)
  - 옵션: `--no-shots`, `--no-build`, `--only=d6,drag,d2,main,fail,judge,bound,hold,reh2,d5,layout,keys,a11y,blame,lat,webkit,rv`(13단계: P-13 은 fail·lat, N-28·N-29 는 bound·blame, N-30 은 hold·blame 묶음. 14단계: P-14 는 fail·lat, N-31 은 hold·blame, N-32 는 bound·blame 묶음. 15단계: N-33·N-34·N-36 은 hold·blame, N-35 는 bound·blame 묶음. 독립 검수 수정: N-37·N-39 계열은 d5·rv, N-38 은 drag·rv, N-40 은 hold·blame·rv, D3-UI-4 는 judge·rv. 재검수 수정: N-41·N-42·N-44·N-45·N-46 은 d5·rv, N-43 은 hold·blame·rv. 재재검수 수정: N-47 은 d5·rv, N-48 은 d5·a11y·rv)
