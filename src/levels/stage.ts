/**
 * 공통 무대 기하 — 리허설 1·2 와 종합 무대가 같은 용·같은 무대를 쓴다.
 *
 * 좌표: 스크린 16×9 단위(1단위 = 논리 마스크 20픽셀), 광원 (8, 4.5), 스크린 z = 10,
 * 레일 z = 4 / 6 / 8 → 배율 2.5 / 1.667 / 1.25. 용은 왼쪽을 본다.
 *
 * 모든 모양은 먼저 **스크린 좌표(목표 자세 p=0)** 로 그린 뒤, 놓일 칸의 열 기준점을 빼고
 * 그 레일 배율로 나눠 로컬 폴리곤으로 바꾼다(toLocal). 같은 열이면 레일만 바꿔도 피벗이 같은 점에 투영되므로
 * 장치를 정본과 다른 레일에 두려면 로컬 크기만 배율 비로 키우거나 줄이면 된다.
 *
 * 열(u 오름차순) — 인접 열끼리만 손이 닿는다(체비셰프 1):
 *  0 턱 열   (4.3, 5.05)  턱 경첩 = 머리 끄덕임 축.  1레일 머리 경첩(고정물), 2레일 집게 자리, 3레일 턱 정본.
 *  1 어깨 열 (6.4, 3.4)   날개 어깨 축(가슴 속).    2레일 맏이 자리·날개 정본, 3레일 막내 자리.
 *  2 통로 열 (8.0, 4.45)  날개 뒤 통로(2레일) — 트랩(출구)으로 내려가는 유일한 칸.
 *  3 엉덩 열 (9.6, 3.4)   2레일 둘째 자리.
 *  4 꼬리 열 (12.0, 3.6)  꼬리 뿌리. 2레일 꼬리 정본.
 *
 * 엄폐 설계(핵심, 노출은 다른 실제 그림자(장치·세트·역할 소품·다른 배우)로만 가려진다 — 목표 윤곽 T 는 가려 주지 않는다, R-3.4):
 *  (a) 자리(어깨·엉덩 열, v=3.4)는 몸통 아랫부분이라 웅크림·걷기 실루엣 모두 몸통 안에 숨는다. 통로 칸 웅크림도 숨는다.
 *  (b) 통로 칸(2레일·3열, v=4.45)에서 걷기 실루엣은 머리·어깨가 몸통 윗선(v≈5.0) 위로 튀어나온다(노출 37%).
 *      날개는 쉴 때 몸통 속에 접혀 보이지 않고, 날개 필수 박(n≡2 올림, n≡3 내림)에 어깨 축으로 76° 돌아 통로 위를 덮는다.
 *      자리→통로 걷기의 진행률 f 와 날개 자세 p 가 같은 박에서 함께 0.25→1 로 커지므로 튀어나오는 만큼 날개가 먼저 와 있고,
 *      다음 박(내림)에는 통로→트랩으로 몸통 속을 향해 내려가며 날개가 따라 내려간다 → 10·11 / 26·27 / 42·43 노출 ≤ 0.03(해법 A 최대 42박 2.34% — 15단계까지 T 를 엄폐로 셀 때 1.04%).
 *      같은 길을 날개 쉬는 박에 걸으면 통로 칸 근처 서브포즈(q2·q3)에서 노출 0.12~0.37.
 *  (c) 서서 달리기(2칸)는 q1 에 통로 칸에 서는데 그때 날개는 언제나 p=0.5(n≡2·3 모두)다. 날개 모양은 p=0.5 에서
 *      걷기 머리 높이까지만 덮고 선 사람의 머리·어깨(v 5.0~6.4)는 비워 두도록 깎았다 → 날개 아래에서도 노출 ~0.48.
 *      1걸음 달리기(자리→통로, 통로→트랩)는 걷기와 같은 진행률로 움직여 통로 칸에 서는 순간(q3)이 날개 p=1 과 겹친다.
 *      그래서 n≡2 박의 1걸음 달리기 진입(노출 ≤ 0.07)과 n≡3 박의 1걸음 달리기 퇴장은 가려진다 — 다 펼친 날개는 선 사람도 덮는다는
 *      의도다. 걷기보다 빠르지 않아 이득은 없다. 날개 쉬는 박의 1걸음 달리기는 걷기처럼 드러난다(0.51).
 *  (d) 트랩 위치는 통로 아래·스크린 쪽(투영 (9.4, 2.7))이라 퇴장 박 q0~q2 보간 위치가 몸통 속으로 내려간다.
 *  (e) 맏이의 마지막 퇴장(42·43)은 39박 교대 뒤 자기가 만든 장치 날개(실제 그림자)가 덮는다 — 목표 날개 T 는 덮지 않는다.
 *      40박에 날개 바퀴를 멈추면 42박 몸 383px 중 141px(36.8%)가 드러나 의심 +10(독립 검수 RV1).
 *
 * 부위 창(판정 창)은 각 부위의 "몸통·머리 밖으로 보이는" 운동 범위만 감싼다 — 작은 턱·날개 오차가 몸통에 묻히지 않게.
 * 턱 창 (1.6,3.45)-(4.55,4.95): 닫힌(멈춘) 집게는 0.57, 맞는 집게 0.93~0.98. 날개 창 (5.5,4.95)-(10.45,7.3): 턱 쪽 장치가
 * 장치 마스크에 섞이지 않도록 왼쪽을 잘랐다. 지정 서브포즈: 턱 [1,3](활짝 p=1 · 닫힘 p=0), 꼬리 [1,3],
 * 날개 [0,1](n≡3 의 q3 는 날개가 몸통 속이라 비어 있음).
 *  - 턱 q3(닫힘)는 벌린 채 멈춘 장치를 거른다: 바퀴를 세워 집게를 p=1 로 얼려 두면 q1 은 맞지만 q3 창 IoU 0.58·교대 장치 IoU 0.14
 *    → 큐·교대 실패(대조군 main-frozen-jaw). 닫힌 채 멈춘 장치는 q1 에서 0.57 로 걸린다.
 *  - 날개 n≡2 박의 q0(목표 p=0.25)은 날개 끝이 아직 창 아래(몸통 속)라 목표 날개 ∩ 창 = 0 픽셀이다. 그래서 이 서브포즈는
 *    "장치·역할 소품도 아직 창에 들어오지 않았는가"만 본다(둘 다 비면 IoU 1, R-3.3). 미리 올라가 있는 장치(p ≥ 0.5 면 창 안 434px 이상)는
 *    여기서 0 으로 걸리고, 올라가는 모양은 q1(p=0.5)이 검사한다. n≡3 박 q0(p=0.75)·q1(p=0.5)은 둘 다 창 안에 실제 목표가 있다.
 */
import type {
  ActorSilhouettes,
  CellRef,
  ColumnSpec,
  ExitSpec,
  LevelData,
  PartSpec,
  Polygon,
  RailSpec,
  Rect,
  RigidShape,
  RoleSpec,
  SetPieceSpec,
  ToolSpec,
} from '../core/types';
import { MAIN_START_SEC, BEAT_SEC } from '../core/constants';
import { dcos, dsin } from '../core/detMath';

// ───────────────────────────── 무대 ─────────────────────────────

export const SCREEN = { z: 10, width: 16, height: 9 } as const;
export const LIGHT = { x: 8, y: 4.5 } as const;

export const RAILS: RailSpec[] = [
  { id: 'r1', name: '1레일(조명 쪽)', z: 4 },
  { id: 'r2', name: '2레일', z: 6 },
  { id: 'r3', name: '3레일(스크린 쪽)', z: 8 },
];

/** 열 번호 */
export const C = { JAW: 0, SHOULDER: 1, PASS: 2, HIP: 3, TAIL: 4 } as const;

export const COLUMNS: ColumnSpec[] = [
  { id: 'jaw', name: '턱 열', u: 4.3, v: 5.05 },
  { id: 'shoulder', name: '어깨 열', u: 6.4, v: 3.4 },
  { id: 'pass', name: '통로 열', u: 8.0, v: 4.45 },
  { id: 'hip', name: '엉덩 열', u: 9.6, v: 3.4 },
  { id: 'tail', name: '꼬리 열', u: 12.0, v: 3.6 },
];

export const CLOCK = { startSec: MAIN_START_SEC, beatSec: BEAT_SEC };

export function cell(r: number, c: number): CellRef {
  return { r, c };
}

/** 레일 배율 m = Zs / z_r */
export function mag(r: number): number {
  return SCREEN.z / RAILS[r]!.z;
}

/** 스크린 폴리곤(p=0) → 칸 c 의 로컬 폴리곤: (P − 열 기준점) / m_r */
export function toLocal(screen: Polygon, at: CellRef): Polygon {
  const col = COLUMNS[at.c]!;
  const m = mag(at.r);
  return screen.map((p) => ({ x: r6((p.x - col.u) / m), y: r6((p.y - col.v) / m) }));
}

function r6(x: number): number {
  return Math.round(x * 1e6) / 1e6;
}

function pts(a: number[][]): Polygon {
  return a.map(([x, y]) => ({ x: x!, y: y! }));
}

/** 피벗 기준 극좌표(도, 스크린 단위) → 스크린 폴리곤. R-1.4: 결정적 삼각함수(detMath)만 쓴다. */
function polar(pivot: { u: number; v: number }, list: number[][]): Polygon {
  return list.map(([deg, rad]) => ({ x: pivot.u + rad! * dcos(deg!), y: pivot.v + rad! * dsin(deg!) }));
}

// ───────────────────────────── 용 (스크린 좌표, p=0) ─────────────────────────────

const SHOULDER = COLUMNS[C.SHOULDER]!;

/** 몸통(목·다리 포함, 고정) */
export const BODY_SCREEN: Polygon = pts([
  [4.75, 4.55], // 목 앞(멱)
  [5.0, 3.95],
  [5.15, 3.1],
  [5.45, 2.35],
  [5.35, 1.6],
  [5.05, 1.1], // 앞발톱
  [4.85, 0.95],
  [5.2, 1.0],
  [5.45, 0.92],
  [5.6, 1.0],
  [5.85, 0.95],
  [6.0, 1.05],
  [6.15, 1.6],
  [6.35, 2.05],
  [7.0, 1.92],
  [8.2, 1.85],
  [9.4, 1.92],
  [9.95, 2.0],
  [9.85, 1.45],
  [9.6, 1.05], // 뒷발톱
  [9.4, 0.92],
  [9.8, 0.97],
  [10.05, 0.9],
  [10.25, 0.98],
  [10.5, 0.92],
  [10.65, 1.05],
  [10.8, 1.6],
  [11.2, 2.15],
  [11.9, 2.45],
  [12.4, 3.05],
  [12.5, 3.8],
  [12.2, 4.4],
  [11.85, 4.6], // 등 가시
  [11.75, 4.98],
  [11.5, 4.72],
  [11.2, 4.84],
  [11.0, 5.28],
  [10.8, 4.92],
  [10.45, 5.0],
  [10.2, 5.45],
  [9.95, 5.02],
  [9.6, 5.05],
  [9.35, 5.4],
  [9.15, 5.05],
  [8.9, 5.05],
  [7.6, 5.02],
  [6.6, 5.06],
  [6.35, 5.22], // 목 가시
  [6.3, 5.6],
  [6.0, 5.32],
  [5.85, 5.48],
  [5.75, 5.92],
  [5.55, 5.75],
  [5.25, 6.1],
  [4.95, 6.2],
  [4.6, 5.6],
]);

/** 머리(인사 부위). 피벗 = 턱 경첩 (4.3, 5.05). 닫힌 아래턱 자리를 품는다. */
export const HEAD_SCREEN: Polygon = pts([
  [5.25, 6.1],
  [5.1, 6.5],
  [5.55, 7.2], // 뿔
  [4.8, 6.65],
  [4.2, 6.62],
  [3.45, 6.45],
  [2.75, 6.15],
  [1.95, 5.88],
  [1.55, 5.58], // 코끝
  [1.58, 5.25],
  [1.68, 4.95],
  [2.35, 4.66],
  [3.5, 4.52],
  [4.4, 4.58],
  [4.95, 4.5],
  [5.05, 5.0],
]);

/** 아래턱(턱 역할). 피벗 = 경첩. 닫히면 머리 속에 숨는다. 열리면 +32° 로 처진다. */
export const JAW_SCREEN: Polygon = pts([
  [4.5, 5.12],
  [3.3, 5.1],
  [3.1, 5.22], // 송곳니
  [2.95, 5.08],
  [2.2, 5.02],
  [2.05, 5.16], // 앞니
  [1.92, 5.0],
  [1.78, 4.98],
  [1.8, 4.82],
  [2.4, 4.72],
  [3.5, 4.6],
  [4.45, 4.66],
]);
export const JAW_OPEN_DEG = 32;

/** 꼬리(꼬리 역할). 피벗 = 꼬리 뿌리. p=0 늘어짐, p=1 +32° 치켜듦. */
export const TAIL_SCREEN: Polygon = pts([
  [11.6, 4.25],
  [12.7, 3.95],
  [13.7, 3.35],
  [14.5, 2.7],
  [15.05, 2.35],
  [15.45, 2.45],
  [15.75, 2.05],
  [15.2, 1.95],
  [14.4, 2.2],
  [13.5, 2.62],
  [12.5, 2.92],
  [11.6, 3.0],
]);
export const TAIL_UP_DEG = 32;

/**
 * 날개(날개 역할). 피벗 = 어깨 (6.4, 3.4). p=0 은 몸통 속에 접힘, p=1 은 +76° 로 펼쳐 어깨 위로 선다.
 * 극좌표(쉴 때 각도°, 반지름) — 쉴 때 몸통 윗선(5.0)·배(1.9) 안에 들도록 반지름을 제한했다.
 * 쉴 때 −46°~+6° 는 크게(통로 위를 덮는 손가락), +9°~+44° 는 반지름 ≤2.2 로 작게(p=0.5 에서 선 사람 머리를 비움).
 */
export const WING_DEG = 76;
export const WING_POLAR: number[][] = [
  [-46, 0.35],
  [-42, 1.95],
  [-37, 2.45],
  [-31, 2.68],
  [-26, 3.05],
  [-20, 3.45], // 손가락 1
  [-15, 3.25],
  [-9, 3.75], // 손가락 2
  [-3, 3.5],
  [2, 3.85], // 손가락 3 (날개 끝)
  [6, 2.95],
  [9, 2.2],
  [16, 2.12],
  [24, 2.1],
  [30, 2.02],
  [36, 1.85],
  [44, 1.25],
  [53, 0.6],
  [60, 0.3],
];
export const WING_SCREEN: Polygon = polar(SHOULDER, WING_POLAR);

// ───────────────────────────── 장치 모양 (스크린 좌표, p=0) ─────────────────────────────

/** 빨래집게: 아래턱보다 조금 굵고 끝이 뭉툭하다 */
export const CLAMP_SCREEN: Polygon = pts([
  [4.5, 5.1],
  [3.2, 5.08],
  [2.1, 5.0],
  [1.82, 4.92],
  [1.88, 4.76],
  [2.5, 4.68],
  [3.6, 4.6],
  [4.45, 4.68],
]);

/** 턱 부채: 접부채 한 살 모양(아래턱을 넉넉히 덮는 쐐기) */
export const JAW_FAN_SCREEN: Polygon = pts([
  [4.45, 5.1],
  [3.0, 5.12],
  [1.85, 5.02],
  [1.75, 4.85],
  [2.2, 4.72],
  [3.3, 4.58],
  [4.4, 4.62],
]);

/** 꼬리 회전팔: 직선 막대 + 끝 삽 모양 */
export const TAIL_ARM_SCREEN: Polygon = pts([
  [11.6, 4.2],
  [13.0, 3.75],
  [14.5, 2.75],
  [15.4, 2.4],
  [15.75, 2.05],
  [15.15, 1.95],
  [14.3, 2.25],
  [12.9, 2.85],
  [11.6, 3.05],
]);

/** 꼬리 부채: 굵은 부채꼴 */
export const TAIL_FAN_SCREEN: Polygon = pts([
  [11.7, 4.15],
  [12.9, 3.85],
  [14.0, 3.15],
  [15.0, 2.5],
  [15.6, 2.25],
  [15.55, 1.98],
  [14.6, 2.1],
  [13.4, 2.6],
  [12.3, 2.95],
  [11.7, 3.05],
]);

/** 날개 회전팔: 손가락 없이 곧은 테두리 */
export const WING_ARM_SCREEN: Polygon = polar(SHOULDER, [
  [-46, 0.35],
  [-42, 1.95],
  [-37, 2.45],
  [-31, 2.7],
  [-26, 3.05],
  [-20, 3.38],
  [-15, 3.35],
  [-9, 3.65],
  [-3, 3.58],
  [2, 3.75],
  [6, 3.0],
  [9, 2.2],
  [24, 2.08],
  [36, 1.85],
  [44, 1.25],
  [53, 0.6],
  [60, 0.3],
]);

/** 날개 부채: 손가락 없이 매끈한 부채꼴 */
export const WING_FAN_SCREEN: Polygon = polar(SHOULDER, [
  [-46, 0.3],
  [-42, 1.95],
  [-37, 2.45],
  [-31, 2.72],
  [-25, 3.15],
  [-17, 3.42],
  [-8, 3.62],
  [0, 3.72],
  [4, 3.55],
  [7, 2.75],
  [10, 2.15],
  [22, 2.1],
  [32, 1.95],
  [44, 1.2],
  [55, 0.4],
]);

/** 우산(미끼): 펼친 우산 — 조명 앞(1레일)에 두면 스크린 전체를 덮는다 */
export const UMBRELLA_SCREEN: Polygon = polar(COLUMNS[C.PASS]!, [
  [0, 9.6],
  [30, 9.6],
  [60, 9.6],
  [90, 9.6],
  [120, 9.6],
  [150, 9.6],
  [180, 9.6],
  [210, 9.6],
  [240, 9.6],
  [270, 9.6],
  [300, 9.6],
  [330, 9.6],
]);

// ───────────────────────────── 배우 실루엣 (로컬, 월드 단위) ─────────────────────────────

export const SILHOUETTES: ActorSilhouettes = {
  // 웅크림: 머리를 숙인 등
  idle: pts([
    [-0.24, -0.18],
    [0.24, -0.18],
    [0.26, 0.0],
    [0.18, 0.1],
    [0.09, 0.12],
    [0.11, 0.2],
    [0.03, 0.26],
    [-0.06, 0.24],
    [-0.08, 0.14],
    [-0.2, 0.1],
    [-0.26, 0.0],
  ]),
  // 걷기: 허리를 반쯤 굽힌 사람
  walk: pts([
    [-0.22, -0.25],
    [-0.06, -0.25],
    [0.0, -0.12],
    [0.06, -0.25],
    [0.22, -0.25],
    [0.17, 0.12],
    [0.2, 0.42],
    [0.12, 0.6],
    [0.06, 0.64],
    [0.1, 0.74],
    [0.04, 0.84],
    [-0.06, 0.84],
    [-0.1, 0.74],
    [-0.07, 0.64],
    [-0.16, 0.58],
    [-0.2, 0.38],
    [-0.17, 0.12],
  ]),
  // 달리기: 곧게 선 사람
  run: pts([
    [-0.2, -0.3],
    [-0.06, -0.3],
    [0.0, -0.15],
    [0.06, -0.3],
    [0.2, -0.3],
    [0.14, 0.2],
    [0.18, 0.7],
    [0.1, 0.9],
    [0.05, 0.95],
    [0.09, 1.07],
    [0.03, 1.18],
    [-0.06, 1.18],
    [-0.1, 1.07],
    [-0.06, 0.95],
    [-0.13, 0.9],
    [-0.18, 0.7],
    [-0.14, 0.2],
  ]),
};

// ───────────────────────────── 칸 배치 ─────────────────────────────

export const CELLS = {
  headHinge: cell(0, C.JAW),
  clampRight: cell(1, C.JAW), // 집게 맞는 자리(조명 쪽)
  jawCanon: cell(2, C.JAW), // 턱 정본·턱 부채 자리
  wingArm: cell(0, C.SHOULDER),
  matPost: cell(1, C.SHOULDER), // 맏이 자리·날개 정본
  maknaePost: cell(2, C.SHOULDER), // 막내 자리·날개 부채 자리
  cue: cell(0, C.PASS),
  pass: cell(1, C.PASS), // 날개 뒤 통로
  jawWheel: cell(2, C.PASS),
  tailWheel: cell(0, C.HIP),
  dulPost: cell(1, C.HIP),
  wingWheel: cell(2, C.JAW),
  tailArm: cell(0, C.TAIL),
  tailCanon: cell(1, C.TAIL),
  tailFan: cell(2, C.TAIL),
  body: cell(2, C.PASS),
} as const;

// ───────────────────────────── 부위·도구 생성기 ─────────────────────────────

function shapeAt(screen: Polygon, at: CellRef, deg1: number): RigidShape {
  return { polygon: toLocal(screen, at), angle0: 0, angle1: deg1 };
}

/** 스크린 사각형 창 (u0,v0,u1,v1) */
function win(u0: number, v0: number, u1: number, v1: number): Rect {
  return { u0, v0, u1, v1 };
}

export const WINDOWS = {
  head: win(1.4, 4.0, 5.6, 7.55),
  jaw: win(1.6, 3.45, 4.55, 4.95),
  tail: win(11.9, 1.85, 16.0, 4.55),
  wing: win(5.5, 4.95, 10.45, 7.3),
} as const;

export const BODY_SHAPE: RigidShape = shapeAt(BODY_SCREEN, CELLS.body, 0);
export const HEAD_SHAPE_BOW_DEG = 22;

export function bodyPart(): PartSpec {
  return { id: 'body', name: '몸통', cell: CELLS.body, shape: BODY_SHAPE, restP: 0, window: null, motion: { kind: 'static' } };
}
export function bodySet(): SetPieceSpec {
  return { id: 'body', name: '몸통 판', cell: CELLS.body, shape: BODY_SHAPE };
}

export function headShape(bow: boolean): RigidShape {
  return shapeAt(HEAD_SCREEN, CELLS.headHinge, bow ? HEAD_SHAPE_BOW_DEG : 0);
}
export function headPart(bow: boolean): PartSpec {
  return {
    id: 'head',
    name: '머리',
    cell: CELLS.headHinge,
    shape: headShape(bow),
    restP: 0,
    window: WINDOWS.head,
    motion: bow ? { kind: 'bow' } : { kind: 'static' },
  };
}
export function headSet(): SetPieceSpec {
  return { id: 'head', name: '머리 판', cell: CELLS.headHinge, shape: headShape(false) };
}

export function jawPart(): PartSpec {
  return {
    id: 'jaw',
    name: '턱',
    cell: CELLS.jawCanon,
    shape: shapeAt(JAW_SCREEN, CELLS.jawCanon, JAW_OPEN_DEG),
    restP: 0,
    window: WINDOWS.jaw,
    motion: { kind: 'role', roleId: 'jaw' },
  };
}
export function tailPart(): PartSpec {
  return {
    id: 'tail',
    name: '꼬리',
    cell: CELLS.tailCanon,
    shape: shapeAt(TAIL_SCREEN, CELLS.tailCanon, TAIL_UP_DEG),
    restP: 0,
    window: WINDOWS.tail,
    motion: { kind: 'role', roleId: 'tail' },
  };
}
/** 리허설용 고정 꼬리(역할 없음): 늘어진 자세 그대로 세트가 그린다 */
export function tailFixedPart(): PartSpec {
  return {
    id: 'tailFixed',
    name: '꼬리(고정)',
    cell: CELLS.tailCanon,
    shape: shapeAt(TAIL_SCREEN, CELLS.tailCanon, 0),
    restP: 0,
    window: null,
    motion: { kind: 'static' },
  };
}
export function tailSet(): SetPieceSpec {
  return { id: 'tail', name: '꼬리 판', cell: CELLS.tailCanon, shape: shapeAt(TAIL_SCREEN, CELLS.tailCanon, 0) };
}

export function wingPart(): PartSpec {
  return {
    id: 'wing',
    name: '날개',
    cell: CELLS.matPost,
    shape: shapeAt(WING_SCREEN, CELLS.matPost, WING_DEG),
    restP: 0,
    window: WINDOWS.wing,
    motion: { kind: 'role', roleId: 'wing' },
  };
}

export const ROLES: Record<'jaw' | 'tail' | 'wing', RoleSpec> = {
  jaw: {
    id: 'jaw',
    name: '턱',
    partId: 'jaw',
    required: { period: 4, residues: [0] },
    gesture: 'snap',
    // 활짝(q1, p=1)과 닫힘(q3, p=0) 둘 다 — 벌린 채 멈춘 장치(정답 모양만 맞는 장치)를 거른다
    designatedSubposes: [1, 3],
    post: CELLS.maknaePost,
  },
  tail: {
    id: 'tail',
    name: '꼬리',
    partId: 'tail',
    required: { period: 2, residues: [1] },
    gesture: 'toggle',
    designatedSubposes: [1, 3],
    post: CELLS.dulPost,
  },
  wing: {
    id: 'wing',
    name: '날개',
    partId: 'wing',
    required: { period: 4, residues: [2, 3] },
    gesture: 'toggle',
    designatedSubposes: [0, 1],
    post: CELLS.matPost,
  },
};

/** 작동기 도구: 스크린 모양을 놓일 칸 기준 로컬로 바꾼다 */
function actuator(
  id: string,
  name: string,
  kind: 'clamp' | 'pivot' | 'fan' | 'umbrella' | 'hinge',
  screen: Polygon,
  designedFor: CellRef,
  deg1: number,
  nailGesture: 'snap' | 'toggle' | 'bow2' | 'hold',
): ToolSpec {
  return { id, type: 'actuator', name, kind, shape: shapeAt(screen, designedFor, deg1), restP: 0, nailGesture };
}

export const TOOLS = {
  headHinge: (): ToolSpec => ({
    id: 'headHinge',
    type: 'actuator',
    name: '머리 경첩',
    kind: 'hinge',
    shape: headShape(true),
    restP: 0,
    nailGesture: 'bow2',
  }),
  /** 빨래집게 — 2레일(조명 쪽)에 꽂을 때 아래턱 크기 */
  clamp: (): ToolSpec => actuator('clamp', '빨래집게', 'clamp', CLAMP_SCREEN, CELLS.clampRight, JAW_OPEN_DEG, 'snap'),
  jawNail: (): ToolSpec => ({ id: 'jawNail', type: 'nail', name: '못', pins: [0] }),
  /** 턱 부채 — 3레일 정본 자리용, 하품 캠과 함께 */
  jawFan: (): ToolSpec => actuator('jawFan', '턱 부채', 'fan', JAW_FAN_SCREEN, CELLS.jawCanon, JAW_OPEN_DEG, 'snap'),
  jawCam: (): ToolSpec => ({
    id: 'jawCam',
    type: 'cam',
    name: '하품 캠',
    period: 4,
    profile: [
      [0.5, 1, 0.5, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ],
  }),
  tailArm: (): ToolSpec => actuator('tailArm', '꼬리 회전팔', 'pivot', TAIL_ARM_SCREEN, CELLS.tailArm, TAIL_UP_DEG, 'toggle'),
  tailNail: (): ToolSpec => ({ id: 'tailNail', type: 'nail', name: '꼬리 못', pins: [1] }),
  tailFan: (): ToolSpec => actuator('tailFan', '꼬리 부채', 'fan', TAIL_FAN_SCREEN, CELLS.tailFan, TAIL_UP_DEG, 'toggle'),
  tailCam: (): ToolSpec => ({
    id: 'tailCam',
    type: 'cam',
    name: '꼬리 캠',
    period: 4,
    profile: [
      [0, 0, 0, 0],
      [0.25, 0.5, 0.75, 1],
      [1, 1, 1, 1],
      [0.75, 0.5, 0.25, 0],
    ],
  }),
  wingArm: (): ToolSpec => actuator('wingArm', '날개 회전팔', 'pivot', WING_ARM_SCREEN, CELLS.wingArm, WING_DEG, 'toggle'),
  wingNail: (): ToolSpec => ({ id: 'wingNail', type: 'nail', name: '쌍못', pins: [0, 1] }),
  wingFan: (): ToolSpec => actuator('wingFan', '날개 부채', 'fan', WING_FAN_SCREEN, CELLS.maknaePost, WING_DEG, 'toggle'),
  wingCam: (): ToolSpec => ({
    id: 'wingCam',
    type: 'cam',
    name: '날개 캠',
    period: 4,
    // 위상 2 로 맞추면 c = (n+2) mod 4 → n≡2: c=0(올림), n≡3: c=1(내림)
    profile: [
      [0.25, 0.5, 0.75, 1],
      [0.75, 0.5, 0.25, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ],
  }),
  latch: (): ToolSpec => ({ id: 'bowLatch', type: 'latch', name: '인사 래치' }),
  umbrella: (): ToolSpec => actuator('umbrella', '큰 우산', 'umbrella', UMBRELLA_SCREEN, cell(1, C.PASS), 0, 'hold'),
};

// ───────────────────────────── 출구 ─────────────────────────────

/** 트랩(무대 바닥 쪽문): 통로 칸에서만 내려갈 수 있다. 위치는 통로 아래·스크린 쪽(몸통 속으로 투영). */
export function trapExit(from: CellRef[]): ExitSpec {
  // 스크린 투영 (9.4, 2.7), 깊이 z = 7 (2·3레일 사이)
  const z = 7;
  const u = 9.4;
  const v = 2.7;
  return {
    id: 'trap',
    name: '트랩',
    from,
    pos: { x: LIGHT.x + ((u - LIGHT.x) * z) / SCREEN.z, y: LIGHT.y + ((v - LIGHT.y) * z) / SCREEN.z, z },
  };
}

/** 레벨 공통 뼈대 */
export function baseLevel(over: Partial<LevelData> & Pick<LevelData, 'id' | 'title' | 'kind' | 'order'>): LevelData {
  return {
    clock: { ...CLOCK },
    totalBeats: 110,
    busBeat: null,
    suspicionLimit: 100,
    light: { ...LIGHT },
    screen: { ...SCREEN },
    rails: RAILS.map((r) => ({ ...r })),
    columns: COLUMNS.map((c) => ({ ...c })),
    blocked: [],
    exits: [],
    setPieces: [],
    parts: [],
    roles: [],
    actors: [],
    tools: [],
    wheels: [],
    cues: [],
    preinstalled: [],
    preinstalledSignals: [],
    bow: null,
    briefing: [],
    ...over,
  };
}
