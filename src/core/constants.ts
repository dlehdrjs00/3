/** 규칙 상수 — docs/RULES.md 와 1:1 대응. 변경은 통합 책임자만. */

/** 고정 논리 마스크 해상도(스크린 전체). 픽셀 (i,j) 의 중심 (i+0.5, j+0.5) 가 폴리곤 안이면 1. */
export const MASK_W = 320;
export const MASK_H = 180;

/** 박당 서브포즈 수 */
export const SUBPOSES = 4;

/** 전체 IoU 기준: 4개 서브포즈 최솟값이 이보다 작으면 오차 */
export const IOU_GLOBAL_MIN = 0.9;
/** 노출 기준: 배우 노출 비율 최댓값이 이보다 크면 노출 */
export const EXPOSURE_MAX = 0.1;
/** 부위 큐 기준: 지정 서브포즈에서 창 안 IoU 가 이 값 이상이어야 충족 */
export const CUE_IOU_MIN = 0.8;
/** 교대 기준: 장치 마스크·역할 마스크 IoU 각각 이 값 이상 */
export const HANDOVER_IOU_MIN = 0.8;

/** 의심 가중치 (박당 각 1회) */
export const SUSPICION_ERROR = 4;
export const SUSPICION_EXPOSURE = 10;

/** 손이 닿는 거리(체비셰프, 칸) */
export const REACH = 1;
/** 걸음 수: walk 1칸, run 최대 2칸 */
export const WALK_STEPS = 1;
export const RUN_STEPS = 2;

/** 종합 무대 시계 */
export const MAIN_START_SEC = 20 * 3600 + 54 * 60 + 30; // 20:54:30
export const BEAT_SEC = 3;

/** snap 동작의 서브포즈 자세 */
export const SNAP_PROFILE: readonly number[] = [0.5, 1, 0.5, 0];

export const ACTION_CATEGORY: Record<string, 'move' | 'install' | 'adjust' | 'act' | 'wait'> = {
  wait: 'wait',
  perform: 'act',
  handover: 'act',
  move: 'move',
  install: 'install',
  attach: 'install',
  tune: 'adjust',
  start: 'adjust',
  stop: 'adjust',
  shift: 'adjust',
};

export const ACTION_LABEL: Record<string, string> = {
  wait: '대기',
  perform: '수동 연기',
  handover: '교대',
  move: '이동',
  install: '설치',
  attach: '고정·연결',
  tune: '주기·위상 조정',
  start: '가동',
  stop: '정지',
  shift: '장치 옮기기',
};
