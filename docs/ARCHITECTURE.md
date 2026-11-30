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
| `src/core/index.ts` | 공개 API 재수출 | 엔진 |
| `src/levels/*` | 리허설 2 + 종합 무대 + 해법·대조군 | 콘텐츠 |
| `scripts/verify.ts`, `scripts/render-level.ts` | 헤드리스 검증기, PNG 미리보기 | 콘텐츠 |
| `src/ui/*`, `index.html`, `public/*` | 화면·입력·렌더·저장 | UI |
| `tests/core.*.test.ts` | 엔진 단위 테스트(감사 회귀 `core.audit`, 4·5단계 규칙 고정 `core.rules4`·`core.rules5` 포함) | 엔진 |
| `tests/fixtures/*` | 엔진 테스트 고정물(미니 레벨 `miniLevel.ts`, 걸쇠 유지·장치 마스크 독립 판정기 `holdOracle.ts`) | 엔진 |
| `src/ui/*.test.ts` | UI 순수 함수 단위 테스트 | UI |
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

// 메시지
export function describeAction(level: LevelData, a: Action): string; // 한국어 한 줄 (engine.ts 또는 별도 파일)
export function rejectMessage(reason: RejectReason): string;          // 한국어
```

그 밖의 보조 재수출(테스트·UI 가 씀): `cellIn`·`polygonBounds`·`shapeAngle`(geom), `rasterizeWindow`·`maskSub` 등(mask), `findRole`·`findPart`(choreo),
`castersMask`(judge), `bowCounts`(engine), `normalizePlan`·`planFrom`(plan), `parseClock`(clock), `boundExitMessage`·`cellLabel`·`josa`(messages),
`stableStringify`·`hashString`(stable). 정확한 목록은 `src/core/index.ts`.

보조 파일: `resolve.ts`(박 해결 1~3단계, scene·engine 공유), `messages.ts`(한국어 문구), `stable.ts`(정렬 JSON·FNV 해시).
UI 전용 설정(소리 켜기)은 SaveData 가 아닌 별도 키 `dragon-last-bus.ui.v1` 에 저장한다(SaveData 는 `dragon-last-bus.save.v1`).

### 성능 목표
- 종합 무대 110박 전체 판정 시뮬레이션: Node 에서 1.5초 이하, 판정 끈 구조 시뮬레이션 50ms 이하.
- UI 는 계획을 고칠 때마다 구조 시뮬레이션(`planIssues`)을 돌리고, 판정 시뮬레이션은 진행·재생 시 한 박씩 계산해 캐시한다.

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
- 입력: 탭 선택→대상 탭(설치) **과** 드래그(작업대 도구→칸, 배우→칸, 장치→칸) 둘 다. 키보드: 숫자 1·2·3 배우 선택, 화살표/Tab 대상 이동,
  Enter 확정, Space 한 박 진행, P 재생, Backspace 되감기, Esc 취소.
- 50박 전 마지막 퇴장 뒤에는 승강장, 50박부터 차창 화면. 같은 엔진이 공연을 계속한다.
- 배치 모드 세 가지(`.play` 의 `m-wide`/`m-land`/`m-narrow`, 훅 `__game.ui().mode`):
  - **wide** — 태블릿 가로·데스크톱. 세 패널을 나란히/위아래로 둔다.
  - **land** — 휴대폰 가로(키 ≤ 520px). 왼쪽 스크린·안내·행동 바·조작, 오른쪽 무대 뒤 + 그 아래 **미니 타임라인**. 도크는 흐름 안에 둔다(도면을 가리지 않음).
  - **narrow** — 세로 휴대폰·세로 태블릿. 아래 고정 도크 안(조작 버튼 바로 위)에 **미니 타임라인**, 전체 타임라인은 '⇅ 전체' 버튼으로 아래에서 본다.
- 미니 타임라인(`miniTimeline.ts`, testid `mini-timeline`·`mini-grid`·`btn-mini-all`): 초점 박 주변 6~31박(폭에 따라: 320px 6박 · 360px 7박 · 412px 9박, ⌊(폭−28)/34⌋), 칸마다 ● ○ 예약 글자·⚠ ✕ ◉, 막차·인사 구간·마감선.
  띠를 탭한 가로 위치로 박, 세로 줄로 배우를 고른다.
- 판정 막대의 큐는 `data-cue="required|hold"` 로 구별한다(필수 박 큐 / 빈 박 걸쇠 유지 '제자리').
  교대 전 퇴장 시도는 '🔒 … 먼저 N박(●)에 교대'(testid `still-bound`, `still-bound-go-N`)로 알린다.
- 검수 훅 `window.__game`(debug.ts): `panelsVisible()`(세 패널 화면 가시 비율), `ui()`, `point()`, `load()`, `goto()`, `setPlan()`, `select()`, `planBeat()`, `diagnose()`(실패 패널 줄),
  `backstage()`, `solutions()`, `step()`·`play()`·`pause()`·`rewind()`, `state()`·`report()`·`outcome()` 등. e2e 는 관측·준비에 쓰고 조작 단언은 실제 탭·키로 한다.
- 휴대폰 세로·가로·태블릿 반응형. DOM 터치 대상 ≥ 44px. 무대 뒤 캔버스 칸은 좁은 폭(320·360px)에서 44px 보다 작을 수 있어 탭 스냅(가장 가까운 후보 칸)으로 보정한다.

## 테스트·검증 명령

- `npm test` — 엔진·UI 단위 + 인수(D1–D6) + 해법 회귀
- `npm run verify` — 저장된 해법을 헤드리스 재생해 기대(통과/실패)와 비교, 박별 요약
- `npm run e2e` — 빌드 미리보기(4173)를 Playwright(Chromium)로 열어 터치 첫 플레이(D6)·세 패널 동시 표시(P-*, 세 패널 모두 ≥ 60% 아니면 FAIL)·
  새 규칙 화면판(N-*)·입력(I-*)·세로/가로 레이아웃(L-*)을 단언하고 스크린샷을 `docs/qa/` 에 덮어쓴다. 옵션 `--no-shots`·`--no-build`·`--only=…`. FAIL 이 있으면 종료 1.
