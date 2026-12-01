/**
 * 엔진 공개 API (docs/ARCHITECTURE.md). UI·콘텐츠·검수는 이 파일에서만 가져다 쓴다.
 */
export * from './types';
export * from './constants';

export { dsin, dcos } from './detMath';
export {
  type Vec3,
  cellAnchor,
  project,
  placeShape,
  placeSilhouette,
  lerp3,
  chebyshev,
  inGrid,
  sameCell,
  cellIn,
  polygonBounds,
  shapeAngle,
} from './geom';
export {
  Mask,
  rasterize,
  rasterizeWindow,
  maskOr,
  maskAnd,
  maskSub,
  maskCount,
  iou,
  windowToPixels,
  pixelCenter,
} from './mask';
export { isRequiredBeat, requiredBeats, targetP, roleOfActor, findRole, findPart } from './choreo';
export { sceneAt, sceneOfState } from './scene';
export { judgeScene, handoverIoU, holdIoU, linkedActuators, devicesInWindow, castersMask, type SceneMasks } from './judge';
export {
  initialState,
  validateAction,
  stepBeat,
  simulate,
  actionsForBeat,
  planIssues,
  legalActions,
  cloneState,
  stateHash,
  maskHash,
  computeOutcome,
  bowCounts,
} from './engine';
export {
  emptyPlan,
  setAction,
  getAction,
  truncatePlan,
  serializePlan,
  parsePlan,
  normalizePlan,
  planFrom,
} from './plan';
export { clockSec, formatClock, clockLabel, parseClock } from './clock';
export { checkLevel } from './levelCheck';
export { describeAction, rejectMessage, boundExitMessage, cellLabel, josa } from './messages';
export { stableStringify, hashString } from './stable';
export {
  blameRoleCue,
  blameSuspicion,
  blameHandover,
  probeRelink,
  probeWheelStart,
  phaseFreeHandoverDevices,
  handoverCandidateDevices,
  deviceWindowCells,
  attachTargets,
  signalLinkOf,
  requiredMinPeriod,
  tunePeriodOrder,
  createBlameBudget,
  BLAME_BUDGET_WEIGHTS,
  BLAME_PANEL_BUDGET,
  type BlameBudget,
  type CoFailure,
  type EditCheck,
  type EditReject,
  type WheelStartReject,
  type HandoverBlame,
  type HandoverBlameOptions,
  type HandoverCandidate,
  type HandoverChange,
  type HandoverGroup,
  type SignalLink,
  type HandoverResidual,
  type PhaseFixAt,
  type BlameActionKind,
  type BlameBefore,
  type BlameCandidate,
  type BlameDevices,
  type BlameOptions,
  type BlameResidual,
  type BlameResult,
  type BlameSim,
  type BlameStepCandidate,
  type BlameVia,
  type RelinkPhaseFix,
  type RelinkProbe,
  type RoleBeat,
  type SuspicionBlame,
  type SuspicionCandidate,
  type SuspicionChange,
  type SuspicionOptions,
  type SuspicionRun,
  type WheelStartAt,
  type WheelStartProbe,
} from './blame';
