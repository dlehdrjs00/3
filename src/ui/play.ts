/**
 * 플레이 화면: 관객 스크린 · 무대 뒤 · 박자 타임라인 + 배우 초상 · 행동 바 · 진행 조작.
 * 모든 진행(한 박·연속 재생·되감기)은 Session 의 stepBeat 캐시를 쓴다.
 */
import {
  actionsForBeat,
  cellLabel,
  clockLabel,
  describeAction,
  getAction,
  judgeScene,
  parsePlan,
  rejectMessage,
  sceneAt,
  sceneOfState,
  serializePlan,
  truncatePlan,
  validateAction,
} from '../core';
import type { SceneMasks } from '../core';
import type {
  Action,
  ActionCategory,
  ActorId,
  BeatReport,
  CellRef,
  FailRecord,
  LevelData,
  Plan,
  RejectReason,
  Scene,
  SimState,
  SolutionSpec,
  Subpose,
  ToolId,
} from '../core/types';
import { click } from './audio';
import {
  BackstageLayout,
  describeCell,
  dropTarget,
  drawBackstage,
  hasTarget,
  hitTest,
  resolvePointer,
  targetCenter,
  type Pt,
} from './backstage';
import {
  adjustSubs,
  byCategory,
  canvasTargets,
  emptyPick,
  installSubs,
  matchTarget,
  toolIcon,
  toolTypeLabel,
  visibleCandidates,
  type Pick,
} from './candidates';
import { announce, clear, fitCanvas, h, hideToast, holdAnnounce, prefersReducedMotion, releaseAnnounce, replaceChildren, toast } from './dom';
import {
  actionTargets,
  actorShape,
  actorStatus,
  candidateLabel,
  CATEGORY_ICON,
  CATEGORY_LABEL,
  CATEGORY_ORDER,
  categoryOf,
  failLabel,
  fix2,
  isExitRef,
  pct,
  roleName,
  sameTarget,
  SHAPE_CHAR,
  targetKey,
  type Target,
} from './labels';
import type { SaveStore } from './save';
type DisplayOutcomeLike = { boarded: Record<string, boolean | null>; exitBeats: Record<string, number | null> };
import { drawScreen, type FrameKind, type ScreenFrame } from './screenRender';
import { beatAnnouncement, cueLabel, diagnoseFailure, holdWhy, previewInfo, previewParts, stillBoundText, worstCueSubpose, type DiagLine } from './diagnose';
import { planGoals, type GoalItem } from './goals';
import { Session } from './session';
import { MiniTimeline } from './miniTimeline';
import { Timeline } from './timeline';
import { TutorialRunner } from './tutorial';
import type { DiagPrefetchRequest, DiagPrefetchResponse, DiagRequest, DiagResponse, DiagWorkerIn, DiagWorkerOut } from './diagWorker';
import {
  actorSelectText,
  controlDisabled,
  controlFallback,
  DIAG_ANNOUNCE_HOLD_MS,
  DIAG_FILL_FALLBACK_MS,
  DIAG_PENDING_TEXT,
  DIAG_WORKER_TIMEOUT_MS,
  diagDisplayOrder,
  isPartnerLine,
  diagReadyText,
  diagResponseAction,
  diagResponseValid,
  diagRoute,
  diagSettled,
  failAckKey,
  lruGet,
  lruPut,
  nextPanel,
  panelPending,
  PREFETCH_CACHE_MAX,
  PREFETCH_DEBOUNCE_MS,
  PREFETCH_RACE_MS,
  prefetchKey,
  prefetchPlanKey,
  prefetchRaceDelay,
  prefetchStale,
  prefetchUse,
  raceLimitMs,
  raceStart,
  waitRaceNext,
  waitRaceOwed,
  workerTrustNext,
  type RaceCanSend,
  type WaitRace,
  type WaitRaceEvent,
  WORKER_RETRY_MAX,
  workerHealthNext,
  workerUsable,
  type WorkerHealth,
  type WorkerHealthEvent,
  failPanelStaleReason,
  failTailText,
  fillFocusMove,
  FOCUSABLE,
  fillKeepFocusVisible,
  focusables,
  HOLD_BUTTON_TITLE,
  holdStopsPlay,
  intentSelectors,
  keyboardFocused,
  menuKeysText,
  mergeStaleReason,
  overlayKeyAllowed,
  planEditBlock,
  plannedStepSatisfied,
  repeatBlocked,
  rescueOrder,
  restoreDefaultBeat,
  resultDue,
  resultRearm,
  shortcutOf,
  spaceSteps,
  stalePanelFocus,
  stalePanelText,
  trapTarget,
  tutorialHoldsBeat,
  tutorialHoldText,
  tutorialReplayFrom,
  resumeFailBeats,
  type ControlId,
  type DiagRoute,
  type DiagSlotLike,
  type FocusIntent,
  type StaleReason,
  type FocusZone,
} from './a11y';
// 재검수(1864b0b) RV6·RV7: 리허설 복원 창을 닫은 뒤 돌아갈 창·모달 창을 열면 재생 멈춤
import { overlayPauses, restoreOrigin, restoreReturn } from './a11y';
// 재검수(1864b0b) RV6 보강: 결과 창을 Esc·바깥 탭으로 닫은 뒤 진행 조작 줄 '🏁 결과'로 다시 열기
import { resultReopenVisible } from './a11y';
// 재재검수(a97aae9) O-112·O-115: 잠긴 커서의 'N박 보기' — 실패 맥락 복원 박·잠금 칩 글·이름·초점
import {
  jumpFocusPlan,
  keepFocusOnRedraw,
  lockedFailContext,
  lockedJumpText,
  lockRestoreLabel,
  lockRestoreTarget,
  lockRestoreText,
  type LockedFailContext,
} from './a11y';

export interface PlayHost {
  store: SaveStore;
  goTitle(): void;
  startLevel(id: string, opts?: { resume?: boolean; tutorial?: boolean; plan?: Plan; briefing?: boolean }): void;
  nextLevelId(id: string): string | null;
  solutions(levelId: string): SolutionSpec[];
  levelExists(id: string): boolean;
}

interface DragState {
  kind: 'actor' | 'actuator' | 'tool' | 'none';
  id: string; // actorId / toolId
  owner: ActorId | null; // tool 소유 배우
  x0: number;
  y0: number;
  active: boolean;
  pointerId: number;
  ghost: HTMLElement | null;
  over: Target | null;
  action: { actorId: ActorId; action: Action } | null;
  reason: string | null;
  fromCanvas: boolean;
}

/** 실패 패널 항목 하나의 진단 줄 자리(10단계 J7): lines = 채운 줄(null = 대기), list = 대기 중인 '원인 계산 중…' 목록(채우면 줄 목록이 됨) */
interface DiagSlot {
  f: FailRecord;
  lines: DiagLine[] | null;
  list: HTMLElement | null;
  /** (12단계 L7) 패널을 열 때 미리 진단 결과로 채움(캐시에 없던 항목 — 알림·계측은 채운 항목처럼) */
  pre?: boolean;
}

/** 실패 패널 줄 채우기 예약(10단계 J7) — 패널(card) 하나에 하나 */
interface DiagFill {
  card: HTMLElement;
  slots: DiagSlot[];
  /** 클릭(박 진행 시작) 시각 — fillMs 계측 */
  t0: number;
  /** 패널을 띄울 때의 계획 — 바뀌었으면(낡은 패널 — 곧 닫힘) 채우지 않는다 */
  planKey: string;
  /** 채운 뒤 첫 줄을 #sr-live 로 한 번 알릴까(패널을 열 때 첫 줄이 대기였음) */
  announce: boolean;
  raf: number;
  /** 동기 경로: 다음 작업 타이머·rAF 예비 타이머. Worker 경로: 응답 기한 타이머(DIAG_WORKER_TIMEOUT_MS) */
  timer: number;
  /** (11단계 K1) 진단 Worker 에 보낸 요청 id — 응답이 이 id 일 때만 이 패널에 채운다. null = 동기 경로(10단계 J7 방식) */
  reqId: number | null;
  /** (11단계 K1) 같은 조작의 박 진행 알림을 붙잡아 두었나(dom.ts holdAnnounce) — 채울 때 '박 알림 · 고칠 것: …'으로 잇고, 취소·알릴 줄 없음이면 놓는다 */
  heldLive: boolean;
  /** (12단계 L7) reqId 를 낸 곳: 'panel' = 패널 Worker 요청(11단계 K1), 'prefetch' = 계산 중인 미리 진단(같은 키 — 새 요청 없이 그 응답을 기다림) */
  src: 'panel' | 'prefetch';
  /** (12단계 L7) 이 패널의 미리 진단 키(기다리는 미리 진단의 응답 키가 같을 때만 채움) */
  pfKey: string | null;
  /**
   * (13단계 M3) 미리 진단을 기다리는 패널(src 'prefetch')의 경합 상태(a11y.ts waitRaceNext — wait·race·panel·done), 아니면 null(지금 경로 그대로).
   * 기다리는 미리 진단을 보낸 지 PREFETCH_RACE_MS 가 지나도 답이 없으면 같은 대기 항목을 패널 Worker 에도 보내 먼저 온 결과를 쓴다(같은 키 — 같은 줄).
   * (14단계 N3 (a)) 패널 Worker 에 보낸 miss 패널(src 'panel', 미리 진단 켬)도 경합 상태(miss·raceMiss·alt·done)를 둔다 — 그 요청을 보낸 지 기한이 지나도 답이 없으면
   * 같은 대기 항목을 미리 진단 Worker 에도 진단 요청으로 보내 먼저 온 결과를 쓴다. 미리 진단을 끈 페이지(검수 훅)는 null — 11단계 K1 경로 그대로.
   */
  race: WaitRace | null;
  /** (13단계 M3) 경합으로 패널 Worker 에 보낸 요청 id(보내기 전·버린 뒤 null) — 응답이 이 id 일 때만 이 패널에 */
  raceId: number | null;
  /** (14단계 N3 (a)) 경합으로 미리 진단 Worker 에 보낸 진단 요청 id(miss 패널 — 보내기 전·버린 뒤 null) */
  altId: number | null;
  /** (13단계 M3) 경합 기한 타이머 */
  raceTimer: number;
  /** (13단계 M3) 기다리는 미리 진단을 보낸 시각(performance.now) — 경합 기한·멈춤 감시의 기준 */
  pfSentAt: number | null;
  /** (14단계 N3 (a)) miss 패널의 패널 Worker 요청을 보낸 시각(performance.now) — 경합 기한·멈춤 감시(패널 Worker owe)의 기준 */
  sentAt: number | null;
  /** (14단계 N3 (b) 계측) 이 패널에 건 경합 기한(ms — 처음 기다린 쪽 Worker 를 못 믿으면 0, 아니면 PREFETCH_RACE_MS) — 경합 상태 없음 null */
  raceLimit: number | null;
  /** (13단계 M3 계측) 패널을 연 시각(performance.now) — 경합 시작까지(diagStats.raceAt) */
  openAt: number;
  /** (13단계 M3 계측) 경합 기한을 넘겨 패널 경로에도 보냈나(미리 진단 실패로 옮긴 것은 경합 아님) — 14단계 N3: miss 패널이 미리 진단 Worker 에도 보냈나 */
  raced: boolean;
}

/** (13단계 M3) 마지막으로 끝난 경합(늦게 온 진 쪽 응답을 세려고 — diagStats.prefetch.raceLate·missLate). 진 쪽 응답은 패널에 넣지 않는다 */
interface RaceLast {
  /** 미리 진단 Worker 쪽 요청 id — wait 패널이면 그 미리 진단, miss 패널이면 경합으로 보낸 진단 요청(14단계 N3) */
  prefetchId: number | null;
  /** 패널 Worker 쪽 요청 id — wait 패널이면 경합으로 보낸 요청, miss 패널이면 처음 보낸 요청(14단계 N3) */
  panelId: number | null;
  win: 'prefetch' | 'panel' | 'sync';
  /** (14단계 N3) 경합한 패널: wait(미리 진단이 먼저)·miss(패널 Worker 가 먼저) */
  from: 'wait' | 'miss';
}

/** (12단계 L7 (a)) 미리 진단 결과(키 → 대기 항목 줄, Worker 진단 시간) */
interface PrefetchEntry {
  lines: DiagLine[][];
  ms: number;
}

/**
 * (12단계 L7 계측) 미리 진단: sent = 보낸 수, done = 받아 쓸 수 있게 둔 수, hits = 패널을 열 때 결과로 바로 채움, waits = 계산 중인 같은 키를 기다림,
 * waitHits = 그 기다림이 채워짐, misses = 쓰지 못함(지금 경로), mismatches = 키 어긋남(같은 계획의 결과가 있었지만 박·항목이 다름, 응답 키 불일치),
 * canceled = 취소(계획 바뀜·예측 낡음·패널 계산과 겹침), dropped = 버린 낡은 응답, errors = 계산 실패, skipped = 정규화 꼴이 아닌 계획이라 보내지 않음.
 * last* = 마지막 응답의 Worker 안 시간(ms — 전체·판정·구조·진단)·보내고 받기까지(wall)·찾은 패널 박, postMs = 보내기(구조화 복제) 주 스레드 시간.
 */
interface PrefetchStats {
  sent: number;
  done: number;
  hits: number;
  waits: number;
  waitHits: number;
  misses: number;
  mismatches: number;
  canceled: number;
  dropped: number;
  errors: number;
  skipped: number;
  lastMs: number | null;
  lastSimMs: number | null;
  lastStructMs: number | null;
  lastDiagMs: number | null;
  lastWallMs: number | null;
  lastBeat: number | null;
  postMs: number | null;
  /**
   * (13단계 M3) 경합: races = 기다리던 미리 진단이 기한(PREFETCH_RACE_MS)을 넘겨 패널 경로에도 보낸 수, raceWinPrefetch·raceWinPanel = 먼저 와서 쓴 쪽,
   * raceSync = 경합 뒤 동기 경로로 물러섬(패널 Worker 실패·둘 다 기한 넘김), raceLate = 진 쪽 응답이 늦게 옴(패널에 넣지 않음 — 미리 진단이면 캐시에만),
   * stalls = 기한을 넘긴 미리 진단 Worker 가 끝내 답하지 않아(보낸 지 DIAG_WORKER_TIMEOUT_MS) 복구(새 Worker·ping)한 수
   */
  races: number;
  raceWinPrefetch: number;
  raceWinPanel: number;
  raceSync: number;
  raceLate: number;
  stalls: number;
  /**
   * (14단계 N3 (a) 대칭 경합) missRaces = miss 패널의 패널 Worker 요청이 기한을 넘겨 미리 진단 Worker 에도 보낸 수, missWinPanel·missWinPrefetch = 먼저 와서 쓴 쪽,
   * missSync = 경합 뒤 동기 경로로 물러섬, missLate = 진 쪽 응답이 늦게 옴(패널에 넣지 않음), panelStalls = 기한을 넘긴 패널 Worker 가 끝내 답하지 않아(보낸 지
   * DIAG_WORKER_TIMEOUT_MS) 복구한 수. (14단계 N3 (b)) fastRaces = 처음 기다린 쪽 Worker 를 못 믿어(멈춤 판정 뒤 제때 답한 적 없음) 기한 0 으로 바로 경합한 수(wait·miss 합)
   */
  missRaces: number;
  missWinPanel: number;
  missWinPrefetch: number;
  missSync: number;
  missLate: number;
  panelStalls: number;
  fastRaces: number;
}
function emptyPrefetchStats(): PrefetchStats {
  return {
    sent: 0,
    done: 0,
    hits: 0,
    waits: 0,
    waitHits: 0,
    misses: 0,
    mismatches: 0,
    canceled: 0,
    dropped: 0,
    errors: 0,
    skipped: 0,
    lastMs: null,
    lastSimMs: null,
    lastStructMs: null,
    lastDiagMs: null,
    lastWallMs: null,
    lastBeat: null,
    postMs: null,
    races: 0,
    raceWinPrefetch: 0,
    raceWinPanel: 0,
    raceSync: 0,
    raceLate: 0,
    stalls: 0,
    missRaces: 0,
    missWinPanel: 0,
    missWinPrefetch: 0,
    missSync: 0,
    missLate: 0,
    panelStalls: 0,
    fastRaces: 0,
  };
}

/** (12단계 L7) 진단 Worker 응답 처리기(무대마다) */
interface DiagHandler {
  /** 진단 요청 응답 — role = 보낸 Worker(14단계 N3: 미리 진단 Worker 도 경합 진단 요청에 답함) */
  onResponse(r: DiagResponse, role: 'panel' | 'prefetch'): void;
  onPrefetch(r: DiagPrefetchResponse): void;
  onBroken(role: 'panel' | 'prefetch'): void;
  /** (13단계 M3) 기한을 넘긴 요청(owe)에 끝내 답하지 않아 복구 직전 — 그 Worker 로 보낸 요청은 잃음 */
  onStall(role: 'panel' | 'prefetch'): void;
  /** (13단계 M3) ping 에 답함(ready 로 돌아옴) — 미리 진단 Worker 면 지금 계획으로 다시 미리 진단 */
  onReady(role: 'panel' | 'prefetch'): void;
}

/** (11단계 K1) Worker 로 보낸 진단 요청의 대기 항목 — 응답 줄은 이 순서(패널 순서의 대기 자리) */
interface DiagSent {
  failures: FailRecord[];
  /** (14단계 N3) 보낸 Worker — 'prefetch' = miss 패널 경합으로 미리 진단 Worker 에 보낸 진단 요청 */
  via: 'panel' | 'prefetch';
}

/**
 * (14단계 N3) 요청 id — 두 Worker 손잡이가 같이 쓰는 증가 수(페이지에서 되풀이되지 않음). 미리 진단 Worker 도 진단 요청에 답하므로 응답 id 만으로 어느 패널·어느 요청인지
 * 가린다(13단계까지는 손잡이마다 따로 세어 두 Worker 의 id 가 겹칠 수 있었다 — 진단 요청은 패널 Worker 로만 보내 문제가 없었음).
 */
let diagSeq = 0;
/** (14단계 N3 (b)) 손잡이마다 보낸 시각을 기억할 계산 요청 수 — 한 번에 기다리는 요청은 많아야 둘(패널·경합) */
const SENT_MEMO = 16;

/**
 * 진단 Worker 손잡이(11단계 K1, O-46 — diagWorker.ts). 무대 사이에 하나를 같이 쓴다: 무대에 들어올 때(PlayScreen 생성) 만들고 예열해 두어
 * 첫 실패 패널에서 모듈 적재·첫 실행 비용을 내지 않는다. 응답은 그때 무대(PlayScreen)의 처리기로 보내고, 무대는 요청 id 로 낡은 응답을 버린다.
 * Worker 를 만들 수 없거나(브라우저에 없음·생성 예외) 오류(스크립트 적재 실패·error·messageerror)가 나면 broken — 이 페이지에서는 다시 만들지 않고
 * 실패 패널은 지금 방식(다음 작업에서 동기 계산)으로 채운다(a11y.ts diagRoute).
 * 12단계 L7: 같은 스크립트로 둘을 둔다 — role 'panel'(패널 요청·예열, 11단계 K1)과 'prefetch'(미리 진단 — 낡은 미리 진단이 패널 요청을 막지 않게 따로).
 * 응답 기한을 넘기면(L7 (b)) 그 Worker 를 버리고 새로 만들어 ping 을 보내며, 짝 Worker 도 ping 으로 확인한다(같은 스크립트). ping 에 답할 때까지(probing)·
 * 기한 안에 답이 없으면(down) 동기 경로를 바로 쓴다 — 패널마다 5초씩 기다리지 않음(a11y.ts workerHealthNext). down 은 다음 무대에 들어올 때 다시 확인(최대 WORKER_RETRY_MAX).
 * 13단계 M3: 패널이 기다리던 미리 진단이 기한(PREFETCH_RACE_MS)을 넘겨 경합을 시작하면 그 미리 진단 Worker 가 빚진 답을 지켜본다(owe) — 어떤 메시지든 오면 풀고,
 * 보낸 때 + DIAG_WORKER_TIMEOUT_MS 까지 아무것도 오지 않으면 기다리는 패널이 없어도 복구(timeout). ping 에 답하면(pong) 처리기에 알려 미리 진단을 다시 보낸다.
 * 14단계 N3: (a) 미리 진단 Worker 손잡이도 진단 요청(request)을 보낸다 — miss 패널의 패널 Worker 요청이 기한을 넘기면 같은 대기 항목을 이쪽에도 보내 먼저 온 결과를 쓰고,
 * 그때 패널 Worker 가 빚진 답을 지켜본다(owe — 두 손잡이가 같은 규칙). 요청 id 는 두 손잡이가 같이 쓰는 증가 수(diagSeq)라 응답 id 로 요청을 가린다.
 * (b) 멈춤 판정을 받은 손잡이는 계산 요청에 기한 안에 답할 때까지 못 믿음(distrusted) — 그 Worker 를 처음 기다리는 패널은 경합 기한 0. 빚진 답을 지켜보는 중(owing)도 기한 0.
 */
class DiagWorkerClient {
  private worker: Worker | null = null;
  /** 상태(12단계 L7 (b)): ready·probing·down·broken(만들기 실패·오류 — 이 페이지는 동기 경로) */
  health: WorkerHealth = 'ready';
  /** 검수 훅 __game.diagWorker(false)·diagPrefetch(false) — 동기 경로와 비교할 때 */
  disabled = false;
  private warmed = new Set<string>();
  private lastLevel: string | null = null;
  private handler: DiagHandler | null = null;
  /** 보낸 ping(응답을 기다림) — fresh = 새로 만든 Worker 에 보냄(아니면 지금 Worker 에) */
  private probe: { id: number; timer: number; fresh: boolean } | null = null;
  private retries = 0;
  /** 짝 Worker(같은 스크립트) — 이 Worker 가 기한을 넘기면 짝도 ping 으로 확인 */
  peer: DiagWorkerClient | null = null;
  /**
   * (13단계 M3) 답을 빚진 때: 기한(PREFETCH_RACE_MS)을 넘긴 미리 진단 때문에 경합을 시작하면 그 미리 진단을 보낸 때부터 지켜본다 — 이 Worker 에서 어떤 메시지든
   * (응답·pong) 오면 풀고, 보낸 때 + DIAG_WORKER_TIMEOUT_MS 까지 아무것도 오지 않으면 멈춘 것으로 보고 복구(timeout — 새 Worker·ping, 12단계 L7 (b)).
   * 패널이 경합으로 먼저 채워져 기다리는 패널이 없어도, 또 그 사이 그 미리 진단이 취소돼(취소한 미리 진단은 답하지 않음) 새 미리 진단을 보내도 지켜보기는 이어진다.
   */
  private owed: { timer: number } | null = null;
  /**
   * (14단계 N3 (b)) 못 믿음: 이 페이지에서 이 손잡이의 Worker 가 멈춤 판정(응답 기한 넘김·빚진 답 없음·ping 무응답)을 받은 뒤 아직 계산 요청에 기한(PREFETCH_RACE_MS) 안에
   * 답한 적이 없음(a11y.ts workerTrustNext). 못 믿는 Worker 를 처음 기다리는 패널은 경합 기한 0 — 바로 다른 Worker 에도 보낸다(raceLimitMs). 빚진 답을 지켜보는 중(owing —
   * 경합을 시작한 요청에 아직 아무 답도 없음, 멈춤 판정 전)도 같다.
   */
  distrusted = false;
  /** (14단계 N3 (b)) 보낸 계산 요청(진단·미리 진단)의 보낸 시각 — 답이 기한 안에 왔는지(prompt) 보려고. 최근 SENT_MEMO 개만 */
  private sentAt = new Map<number, number>();
  /** 계측: 만든 수·오류 수·기한 넘김 수(11단계 K1), ping·pong·ping 기한 넘김·다시 확인 수(12단계 L7 (b)), 빚진 답을 끝내 받지 못해 복구한 수(13단계 M3) */
  readonly stats = { created: 0, errors: 0, timeouts: 0, probes: 0, pongs: 0, probeTimeouts: 0, retries: 0, stalls: 0 };

  constructor(readonly role: 'panel' | 'prefetch') {}

  /** 만들기 실패·오류가 난 적 있음(11단계 K1 이름 그대로) */
  get broken(): boolean {
    return this.health === 'broken';
  }

  private apiRoute(): DiagRoute {
    return diagRoute({ workerApi: typeof Worker !== 'undefined', broken: this.health === 'broken', disabled: this.disabled });
  }

  /** 요청을 Worker 로 보낼 수 있나 — Worker 가 있고(끄지 않음·오류 없음) 상태가 ready 일 때만, 아니면 동기 경로 */
  route(): DiagRoute {
    return this.apiRoute() === 'worker' && workerUsable(this.health) ? 'worker' : 'sync';
  }

  attach(hd: DiagHandler): void {
    this.handler = hd;
  }

  detach(hd: object): void {
    if (this.handler === hd) this.handler = null;
  }

  /** Worker 를 만들어 두고(없으면) 패널 Worker 는 그 레벨로 예열한다. retry = 무대에 들어옴 — down 이면 다시 확인. 쓸 수 있으면 true */
  ensure(levelId: string, retry = false): boolean {
    this.lastLevel = levelId;
    if (this.apiRoute() !== 'worker') return false;
    if (retry && this.health === 'down' && this.retries < WORKER_RETRY_MAX) {
      this.retries++;
      this.stats.retries++;
      this.apply('retry');
    }
    if (!workerUsable(this.health)) return false;
    if (!this.worker && !this.spawn()) return false;
    if (this.role === 'panel' && !this.warmed.has(levelId)) {
      this.warmed.add(levelId);
      this.post({ type: 'warm', levelId });
    }
    return !!this.worker;
  }

  private spawn(): boolean {
    try {
      // Vite 표준 문법 — 빌드에서 Worker 청크(assets/diagWorker-*.js)로 나뉜다(두 손잡이가 같은 청크)
      const w = new Worker(new URL('./diagWorker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<DiagWorkerOut>) => {
        if (this.worker === w) this.onMessage(e.data);
      };
      w.onerror = (e: ErrorEvent) => {
        e.preventDefault();
        if (this.worker === w) this.apply('error');
      };
      w.onmessageerror = () => {
        if (this.worker === w) this.apply('error');
      };
      this.worker = w;
      this.warmed.clear();
      this.stats.created++;
      return true;
    } catch {
      this.apply('error');
      return false;
    }
  }

  private onMessage(m: DiagWorkerOut): void {
    if (!m || typeof m !== 'object') return;
    // 13단계 M3: 이 Worker 가 살아 있음 — 빚진 답 지켜보기를 푼다
    this.clearOwed();
    if (m.type === 'pong') {
      if (this.probe && m.id === this.probe.id) {
        window.clearTimeout(this.probe.timer);
        this.probe = null;
        this.stats.pongs++;
        this.apply('pong');
        // 되살아난 패널 Worker 는 그 레벨로 다시 예열(새 Worker 라 차가움)
        if (this.role === 'panel' && this.lastLevel) this.ensure(this.lastLevel);
        this.handler?.onReady(this.role);
      }
      return;
    }
    // 14단계 N3 (b): 계산 요청에 보낸 때부터 기한 안에 답했으면 다시 믿음(멈춤 판정 뒤 정상이라는 근거) — ping 답은 근거가 아님
    if ((m.type === 'prefetch' || m.type === 'diag') && typeof m.id === 'number') {
      const at = this.sentAt.get(m.id);
      this.sentAt.delete(m.id);
      if (at !== undefined) this.distrusted = workerTrustNext(this.distrusted, performance.now() - at <= prefetchRaceMs ? 'prompt' : 'slow');
    }
    if (m.type === 'prefetch') this.handler?.onPrefetch(m);
    else if (m.type === 'diag') this.handler?.onResponse(m, this.role);
  }

  /** (14단계 N3 (b)) 보낸 계산 요청 시각 기록(최근 SENT_MEMO 개 — 취소돼 답이 오지 않는 요청이 쌓이지 않게) */
  private noteSent(id: number): void {
    this.sentAt.set(id, performance.now());
    while (this.sentAt.size > SENT_MEMO) this.sentAt.delete(this.sentAt.keys().next().value as number);
  }

  /** 상태 바꿈(a11y.ts workerHealthNext)과 그에 따른 일(버림·새로 만듦·ping) */
  private apply(ev: WorkerHealthEvent): void {
    const next = workerHealthNext(this.health, ev);
    this.health = next;
    switch (ev) {
      case 'error':
        this.stats.errors++;
        this.clearProbe();
        this.terminate();
        this.handler?.onBroken(this.role);
        break;
      case 'timeout':
        this.stats.timeouts++;
        // 14단계 N3 (b): 멈춤 판정 — 다음 패널부터 이 Worker 를 처음 기다리면 경합 기한 0(제때 답할 때까지)
        this.distrusted = workerTrustNext(this.distrusted, 'stall');
        this.clearProbe();
        this.terminate();
        if (next === 'probing') this.startProbe(true);
        break;
      case 'suspect':
        if (next === 'probing' && !this.probe) this.startProbe(false);
        break;
      case 'retry':
        if (next === 'probing') this.startProbe(true);
        break;
      case 'probeTimeout':
        this.stats.probeTimeouts++;
        this.distrusted = workerTrustNext(this.distrusted, 'stall');
        this.terminate();
        break;
      case 'pong':
        break;
    }
  }

  /**
   * ping 보내기: fresh = 새 Worker 를 만들어(기한 넘긴 Worker 는 이미 버림), 아니면 지금 Worker(없으면 새로)에. 기한 안에 pong 이 없으면 —
   * 지금 Worker 에 보낸 ping 이면 그 Worker 도 멈춘 것으로 보고 버린 뒤 새 Worker 로 한 번 더(timeout), 새 Worker 도 답이 없으면 down.
   */
  private startProbe(fresh: boolean): void {
    this.clearProbe();
    if (fresh) this.terminate();
    const made = !this.worker;
    if (!this.worker && !this.spawn()) return;
    const id = ++diagSeq;
    this.stats.probes++;
    const timer = window.setTimeout(() => {
      if (this.probe?.id !== id) return;
      const wasFresh = this.probe.fresh;
      this.probe = null;
      this.apply(wasFresh ? 'probeTimeout' : 'timeout');
    }, DIAG_WORKER_TIMEOUT_MS);
    this.probe = { id, timer, fresh: fresh || made };
    this.post({ type: 'ping', id });
  }

  private clearProbe(): void {
    if (this.probe) window.clearTimeout(this.probe.timer);
    this.probe = null;
  }

  private terminate(): void {
    this.clearOwed();
    this.sentAt.clear();
    this.worker?.terminate();
    this.worker = null;
  }

  /** (13단계 M3) since(그 요청을 보낸 performance.now)부터 답을 지켜본다 — 이미 지켜보는 중이면 그대로(더 이른 기준) */
  owe(since: number): void {
    if (this.owed || !this.worker || this.health !== 'ready') return;
    const wait = Math.max(0, since + DIAG_WORKER_TIMEOUT_MS - performance.now());
    const timer = window.setTimeout(() => {
      if (this.owed?.timer !== timer) return;
      this.owed = null;
      this.stats.stalls++;
      // 처리기가 먼저 이 Worker 로 보낸 요청을 잃은 것으로 정리(기다리던 패널은 다른 쪽·패널 경로로) — 그 뒤 버리고 새 Worker·ping(12단계 L7 (b))
      this.handler?.onStall(this.role);
      this.timeout();
    }, wait);
    this.owed = { timer };
  }

  private clearOwed(): void {
    if (this.owed) window.clearTimeout(this.owed.timer);
    this.owed = null;
  }

  /** (13단계 M3 검수) 빚진 답을 지켜보는 중인가 */
  get owing(): boolean {
    return !!this.owed;
  }

  /** 진단 요청을 보낸다 — 요청 id(되풀이되지 않는 증가 수), 보낼 수 없으면 null(동기 경로로) */
  request(r: Omit<DiagRequest, 'type' | 'id'>): number | null {
    if (!this.ensure(r.levelId)) return null;
    const id = ++diagSeq;
    if (!this.post({ type: 'diag', id, ...r })) return null;
    this.noteSent(id);
    return id;
  }

  /** (12단계 L7 (a)) 미리 진단을 보낸다 — 요청 id, 보낼 수 없으면 null */
  prefetch(r: Omit<DiagPrefetchRequest, 'type' | 'id'>): number | null {
    if (!this.ensure(r.levelId)) return null;
    const id = ++diagSeq;
    if (!this.post({ type: 'prefetch', id, ...r })) return null;
    this.noteSent(id);
    return id;
  }

  /** 아직 시작하지 않은 요청은 계산하지 않게(이미 계산 중이면 패널 요청은 끝까지, 미리 진단은 다음 단계에서 버림 — 응답은 id 로 버려짐) */
  cancel(id: number): void {
    this.post({ type: 'cancel', id });
  }

  /** 응답 기한을 넘김(11단계 K1 → 12단계 L7 (b)): 이 Worker 는 버리고 새 Worker 에 ping, 짝 Worker 도 ping 으로 확인 — 답할 때까지 동기 경로 */
  timeout(): void {
    this.apply('timeout');
    this.peer?.apply('suspect');
  }

  private post(m: DiagWorkerIn): boolean {
    if (!this.worker) return false;
    try {
      this.worker.postMessage(m);
      return true;
    } catch {
      this.apply('error');
      return false;
    }
  }

  /** 검수 훅용 상태 */
  info(): {
    route: DiagRoute;
    health: WorkerHealth;
    broken: boolean;
    disabled: boolean;
    owing: boolean;
    distrusted: boolean;
    created: number;
    errors: number;
    timeouts: number;
    probes: number;
    pongs: number;
    probeTimeouts: number;
    retries: number;
    stalls: number;
  } {
    return { route: this.route(), health: this.health, broken: this.broken, disabled: this.disabled, owing: this.owing, distrusted: this.distrusted, ...this.stats };
  }
}

/** 모든 무대가 같이 쓰는 진단 Worker 손잡이(11단계 K1) — 패널 요청·예열 */
const diagWorker = new DiagWorkerClient('panel');
/** (12단계 L7 (a)) 미리 진단 Worker 손잡이(같은 스크립트의 둘째 Worker) */
const prefetchWorker = new DiagWorkerClient('prefetch');
diagWorker.peer = prefetchWorker;
prefetchWorker.peer = diagWorker;
/** (12단계 L7 (a)) 미리 진단 결과(키 → 줄) — 무대 사이에 같이 씀(키에 레벨 id·계획·예산이 들어 있음), 크기 한도 PREFETCH_CACHE_MAX(LRU) */
const prefetchCache = new Map<string, PrefetchEntry>();
/** (12단계 L7 검수 훅 __game.diagPrefetch) 미리 진단 켬·끔 — 끄면 패널은 11단계 K1 경로 그대로 */
let prefetchOn = true;
/** (13단계 M3 측정 훅 __game.diagRace) 미리 진단 기한 덮어쓰기(ms) — 기본 PREFETCH_RACE_MS. 어느 결과를 쓸지만 바뀌고 줄은 같다 */
let prefetchRaceMs = PREFETCH_RACE_MS;
/** 검수 훅 __game.diagBudget — 패널 예산 덮어쓰기(K2 예산 측정용, 없으면 DIAG_PANEL_BUDGET). 동기·Worker 경로 모두 */
let diagBudgetOverride: number | undefined;
/** 검수 훅 __game.diagHold — 계산된 줄을 패널에 넣기 전에 이만큼(ms) 더 기다림(채우는 중 조작을 사람 반응 시간으로 점검하는 e2e 용, 기본 0) */
let diagHoldMs = 0;

const SUB_MS = 260; // 1× 에서 서브포즈 하나의 표시 시간(박당 약 1초)

function isTextInput(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (el as HTMLElement).isContentEditable;
}

export class PlayScreen {
  readonly root: HTMLElement;
  readonly level: LevelData;
  readonly session: Session;
  private host: PlayHost;

  selectedActor: ActorId | null = null;
  pick: Pick = emptyPick();
  pending: Action | null = null;
  private canvasFocus = -1;
  guides: boolean;
  speed: number;
  playing = false;
  anim: { beat: number; q: Subpose } | null = null;
  inspect: { beat: number; q: Subpose } | null = null;
  private failAck = new Set<string>();
  private failPanelBeat: number | null = null;
  /** 떠 있는 실패 원인 패널(카드·실패 박) — 계획이 바뀌거나 커서가 실패 박 아래로 가면 닫는다(G8-3) */
  private openFail: { card: HTMLElement; beat: number } | null = null;
  /**
   * 낡은 패널 닫기 예약(같은 조작의 다른 알림 뒤에 #sr-live 로 알리려고 마이크로태스크로 미룸). inPanel = 그때 초점이 패널 안이었나,
   * reason = 닫는 까닭(계획 바뀜 'plan' / 되감기만 'rewind' — 9단계 H7, 같은 틱의 알림을 합침)
   */
  private staleClose: { inPanel: boolean; reason: StaleReason } | null = null;
  /**
   * 실패 패널 줄 채우기 예약(10단계 J7, O-39·O-44): showFailure 가 머리·실패 사실·버튼 줄을 먼저 그리고, 진단 캐시에 없는 항목의
   * 진단 줄 자리에는 '원인 계산 중…'(aria-busy="true")을 둔다. 화면이 한 번 그려진 뒤(rAF → 다음 작업) 한 작업에서 앞 항목부터
   * diagnoseFailure 로 채운다. 패널이 닫히거나(closeOverlay — Esc·'⏮ 직전 박'·'계속 보기'·[N박 보기]·낡은 패널 닫기) 다른 창·새 패널로
   * 바뀌면(overlay — 복원·다음 실패) 취소해 낡은 결과를 다른 패널에 넣지 않는다(cancelDiagFill).
   */
  private diagFill: DiagFill | null = null;
  /** 다음 그리기에서 초점을 진행 조작 버튼으로(낡은 패널을 닫을 때 초점이 패널 안이었으면 — G8-3) */
  private focusControlNext = false;
  /** 사용자가 시작한 연속 재생인가(‘재생’·P·‘계속 보기’) — 박마다 안내 보류를 본다(G8-1). 검수 훅 play() 는 false */
  private userRun = false;
  private resultShown = false;
  private drag: DragState | null = null;
  private tutorial: TutorialRunner | null = null;
  private playToken = 0;
  private rafId = 0;
  private dirtyDom = true;
  private loading: string | null = null;
  private reduceMotion: boolean;
  private layout: BackstageLayout | null = null;
  private disposed = false;
  private unsub: Array<() => void> = [];

  // DOM refs
  private elClockTime!: HTMLElement;
  private elClockBeat!: HTMLElement;
  private elClockNext!: HTMLElement;
  private elGauge!: HTMLElement;
  private elGaugeFill!: HTMLElement;
  private elGaugeLabel!: HTMLElement;
  private elPortraits!: HTMLElement;
  private screenCanvas!: HTMLCanvasElement;
  private bsCanvas!: HTMLCanvasElement;
  private elFrameLabel!: HTMLElement;
  private elJudge!: HTMLElement;
  private elBsHint!: HTMLElement;
  private elBsDetail!: HTMLElement;
  /** 마지막으로 탭·가리킨 칸(상세 줄) */
  private detailCell: { r: number; c: number } | null = null;
  /** 드래그 중 놓을 수 있는 대상(스냅용) */
  private dragValid: Target[] = [];
  private elAction!: HTMLElement;
  private elControls!: HTMLElement;
  private elOverlay!: HTMLElement;
  private elInspect!: HTMLElement;
  private btnPlay!: HTMLButtonElement;
  private btnStep!: HTMLButtonElement;
  private btnRewind!: HTMLButtonElement;
  private btnMenu!: HTMLButtonElement;
  /** (RV6 보강) 마지막 박에서 결과 창을 닫은 뒤 다시 여는 '🏁 결과'(btn-result-reopen) — 보일 때만(a11y.ts resultReopenVisible) */
  private btnResultReopen!: HTMLButtonElement;
  private btnGuides!: HTMLButtonElement;
  private speedBtns: HTMLButtonElement[] = [];
  private timeline!: Timeline;
  private panels: Record<string, HTMLElement> = {};
  private ro: ResizeObserver | null = null;
  private elDock!: HTMLElement;
  private elGrid!: HTMLElement;
  private elBsPanel!: HTMLElement;
  private wideMq: MediaQueryList | null = null;
  /** 키 낮은 가로(휴대폰 가로): 왼쪽 스크린+도크, 오른쪽 도면+미니 타임라인 */
  private landMq: MediaQueryList | null = null;
  /** 배치 모드: wide(태블릿 가로·데스크톱) · land(휴대폰 가로) · narrow(세로 휴대폰·세로 태블릿) */
  mode: 'wide' | 'land' | 'narrow' = 'narrow';
  private mini!: MiniTimeline;
  /** narrow: 배우를 고르지 않았을 때의 도크 높이(첫 화면 배치 기준 — 배우를 고르면 배치를 고정해 칸이 움직이지 않게) */
  private dockRef = 0;
  private fitRaf = 0;
  private fitRo: ResizeObserver | null = null;
  private listOpen = false;
  /**
   * 예약 확인 문구(도크 머리줄에 잠깐 표시 — 화면을 가리는 알림 대신).
   * lockJump = 잠긴 커서의 'N박 보기' 안내(재재검수 O-112 — 커서·계획이 바뀌면 실패 맥락과 함께 지운다)
   */
  private flash: { text: string; until: number; kind: 'ok' | 'info'; lockJump?: boolean } | null = null;
  private goalsMemo: { v: number; items: GoalItem[] } | null = null;
  /** 마지막으로 실패 패널을 띄운 박(검사 막대에서 '실패 원인' 다시 열기) */
  private lastFailBeat: number | null = null;
  private flashTimer = 0;
  private ghostInfo = new WeakMap<object, { info: string; warn: string }>();

  private showBriefingOnMount = false;
  /** 맨 앞 '행동 바로 건너뛰기'(키보드 초점일 때만 보임) */
  private skipLink!: HTMLButtonElement;
  /** 키보드로 고른 뒤 다시 그린 행동 바에서 초점을 옮길 다음 단계 */
  private focusIntent: FocusIntent | null = null;
  /** 재생 중 '한 박'이 막혀 초점을 '재생/정지'로 옮겨 둠(B1) — 멈추면 '한 박'으로 돌려준다(Space = 한 박 유지) */
  private parkedStep = false;
  /** 다시 그린 뒤 초점을 줄 분류 버튼(안내가 예약을 거부해 분류가 풀렸을 때 — 다시 고르게) */
  private focusCat: string | null = null;
  /** 다시 그린 뒤 초점을 줄 배우 초상(Esc 로 선택을 풀 때) */
  private focusPortrait: ActorId | null = null;
  /** 마지막 입력이 키보드였는가(포인터를 누르면 false) — 안내 '박 진행' 단계에서 초점을 '한 박'으로 옮길지(O-13) */
  private lastKb = false;
  /** 다음 그리기에서 초점을 '▶ 한 박'으로(안내가 박 진행 단계로 넘어갔고 키보드 사용자일 때) */
  private focusStepNext = false;
  /** 마지막으로 스크린리더에 알린 박(박 진행 알림은 하나의 polite 영역 — O-18) */
  private spokenBeat = -1;
  /** 무대 뒤 상세 줄을 마지막으로 알린 사용자 선택(끌기 칸·후보·탭한 칸) */
  private detailKey = '';
  /** 겹침 창을 연 요소(닫으면 초점 복원) — 창 안에서 다른 창을 열면 처음 연 요소를 유지 */
  private overlayReturn: { el: HTMLElement | null; testid: string | null; fallback: 'skip' | 'step' } | null = null;
  /** 떠 있는 겹침 창을 Esc·바깥 탭으로 닫을 때 부를 것(RV6 — 리허설 복원 창은 '취소'와 같게 연 화면으로 돌아감). null 이면 closeOverlay */
  private overlayDismiss: (() => void) | null = null;
  /**
   * 재재검수 O-112: 잠긴 커서에서 실패 원인 패널(패널 박 F)·결과 창 첫 실패 줄(그 실패 박 F)의 'N박 보기'로 연 실패 맥락(a11y.ts lockedFailContext —
   * F·그 패널 복원 기본 박 D·만든 커서·잠금 박). 있는 동안 행동 바 잠금 칩·그 칩이 여는 복원 창 기본값·보기 안내가 D 를 쓴다(lockRestoreTarget).
   * 커서·계획이 바뀌는 알림(복원·되감기·goto·한 박·setPlan·가져오기·해법 불러오기·truncate 복원)과 실패 맥락 없는 jumpTo 에서 지운다.
   * 무대가 바뀌면 PlayScreen 을 새로 만들므로 함께 사라진다. 같은 커서에서 '이전/다음 박'·타임라인으로 다른 박을 열어도 그대로다.
   */
  private lockFail: LockedFailContext | null = null;
  /** 재재검수 O-115: 잠긴 커서의 'N박 보기' 뒤 다음 그리기에서 초점이 BODY 로 떨어졌으면 진행 조작 줄 버튼으로(잠금 칩을 못 찾았거나 배우 없는 줄) */
  private jumpFocusGuard = false;

  constructor(host: PlayHost, level: LevelData, opts: { plan?: Plan | null; cursor?: number; tutorial?: boolean; briefing?: boolean }) {
    this.host = host;
    this.level = level;
    this.session = new Session(level, opts.plan ?? null);
    const st = host.store.data.settings;
    this.guides = st.showGuides;
    this.speed = st.speed;
    this.reduceMotion = st.reduceMotion || prefersReducedMotion();
    document.documentElement.classList.toggle('reduce-motion', this.reduceMotion);
    this.root = this.build();
    this.unsub.push(
      this.session.on((c) => {
        if (c.plan) {
          this.failAck.clear();
          this.resultShown = false;
          // 계획을 고쳐 되감겼으면 지난 세부 자세 검사(그 박 판정이 지워짐)를 닫는다
          if (this.inspect && this.inspect.beat > this.session.cursor) this.inspect = null;
          if (this.lastFailBeat !== null && this.lastFailBeat > this.session.computedUntil) this.lastFailBeat = null;
        }
        // RV5(독립 검수): 커서가 마지막 박 아래로 내려가면(처음부터 관람·되감기·복원·검수 훅 goto 등 어느 길이든) 다음에 마지막 박에 닿을 때 결과 창을 다시 띄운다
        if (c.cursor && resultRearm(this.session.cursor, this.session.total)) this.resultShown = false;
        // 재재검수 O-112: 커서·계획이 바뀌면 'N박 보기'의 실패 맥락을 지운다(잠금 칩은 다시 마지막 퇴장 직전 박 L−1).
        // 그 보기의 안내('…읽기만 — 고치려면 ‘{D}박으로 복원…’')가 아직 떠 있으면 함께 지운다 — 복원·되감기 뒤에 낡은 복원 박·'읽기만'을 보이지 않게
        if (c.cursor || c.plan) {
          this.lockFail = null;
          if (this.flash?.lockJump) this.flash = null;
        }
        this.checkStalePanel(!!c.plan);
        this.syncFailTail();
        // 12단계 L7 (a): 계획이 바뀌면(편집·복원·검수 훅) 미리 진단을 다시(디바운스), 커서만 움직였으면 예측이 낡았을 때만
        if (c.plan) {
          this.pf.pred = null;
          this.schedulePrefetch();
        } else if (c.cursor) this.prefetchCheck();
        this.persist();
        this.invalidate(true);
      }),
    );
    const target = Math.max(0, Math.min(level.totalBeats, opts.cursor ?? 0));
    if (target > 0) {
      this.loading = `이어서 불러오는 중… 0/${target}박`;
      void this.session
        .ensureAsync(target, (d, t) => {
          this.loading = `이어서 불러오는 중… ${d}/${t}박`;
          this.invalidate(true);
        })
        .then((ok) => {
          this.loading = null;
          if (ok) this.session.goto(target);
          // RV10: 저장 커서 이하에서 가장 늦게 실패한 박을 '실패 원인 다시 보기'(검사 막대)로 되살리고, 끝 박 전 실패 박이면 그 실패 패널을 다시 띄운다
          const rf = ok && !this.disposed ? resumeFailBeats(this.session.cursor, this.session.total, (b) => !!this.session.report(b)?.failures.length) : null;
          if (rf?.last != null) this.lastFailBeat = rf.last;
          // RV5: 완주한 무대를 '계속하기'로 열어 저장 커서가 마지막 박이면 결과 창('다음 무대')을 다시 띄운다(한 박·재생으로 닿은 것과 같게)
          if (ok && !this.disposed && resultDue(this.session.cursor, this.session.total, this.resultShown)) this.showResult();
          // RV10: 끝 박 전 실패 박에서 저장했으면 그 박에서 '한 박'으로 실패에 닿았을 때와 같은 패널(진단 Worker 가 아직 적재 중이면 동기 줄 채우기).
          // 불러오는 동안 사용자가 연 모달(메뉴·소개 카드)은 덮지 않는다 — 그때는 검사 막대의 '다시 보기'로 연다
          else if (rf?.panel != null && !this.modalOpen()) this.showFailure(rf.panel);
          this.invalidate(true);
        });
    }
    const tut = level.tutorial;
    if (opts.tutorial && tut && tut.length) this.startTutorial();
    else if (opts.briefing) this.showBriefingOnMount = true;
    // 11단계 K1: 진단 Worker 를 무대에 들어올 때 만들어 예열(첫 실패 패널에서 모듈 적재·첫 실행 비용을 내지 않게). 응답은 이 무대가 받는다
    diagWorker.attach(this.diagHandler);
    diagWorker.ensure(level.id, true);
    // 12단계 L7 (a): 무대에 들어오면 지금 계획의 다음 실패 패널을 미리 진단(11단계 warm 확장 — 미리 진단 Worker, 디바운스 뒤)
    prefetchWorker.attach(this.diagHandler);
    prefetchWorker.ensure(level.id, true);
    this.schedulePrefetch();
    this.invalidate(true);
  }

  // ───────────────────────────── 구성 ─────────────────────────────

  private build(): HTMLElement {
    const L = this.level;
    const home = h('button', { class: 'btn icon', type: 'button', 'aria-label': '처음 화면으로', 'data-testid': 'btn-home' }, '‹');
    home.addEventListener('click', () => this.host.goTitle());
    this.elClockTime = h('span', { class: 'time', 'data-testid': 'clock' });
    this.elClockBeat = h('span', { class: 'beat', 'data-testid': 'beat' });
    this.elClockNext = h('span', { class: 'next' });
    this.elGaugeFill = h('div', { class: 'g-fill' });
    this.elGaugeLabel = h('span', { class: 'g-label' });
    this.elGauge = h(
      'div',
      { class: 'gauge', role: 'meter', 'aria-valuemin': '0', 'aria-valuemax': String(L.suspicionLimit), 'data-testid': 'gauge' },
      h('div', { class: 'g-track' }, this.elGaugeFill, h('div', { class: 'g-limit', title: '한도' })),
      this.elGaugeLabel,
    );
    const top = h(
      'header',
      { class: 'topbar' },
      home,
      // 화면 제목 = h1(O-18 heading). 박 진행 알림은 하나의 polite 영역(announceBeat)으로 — 시계는 live 영역이 아님
      h('div', { class: 'tb-title' }, h('h1', { class: 'tb-h1', 'data-testid': 'play-heading', tabindex: '-1' }, L.title), L.subtitle ? h('span', null, L.subtitle) : null),
      h('div', { class: 'tb-clock' }, this.elClockTime, this.elClockBeat, this.elClockNext),
      this.elGauge,
    );

    this.elPortraits = h('section', { class: 'portraits', 'aria-label': '배우', 'data-focus': 'portraits' });
    this.elPortraits.style.setProperty('--n-actors', String(Math.max(1, L.actors.length)));
    this.elPortraits.addEventListener('click', (ev) => {
      const b = (ev.target as HTMLElement).closest('[data-actor]');
      if (!b) return;
      const kb = this.kbdClick(ev);
      this.selectActor(b.getAttribute('data-actor'), true);
      // 키보드로 배우를 고르면 초점은 행동 바의 분류 버튼으로(해제면 같은 초상에 남음)
      if (kb && this.selectedActor) this.focusIntent = 'cats';
    });

    // 관객 스크린
    this.screenCanvas = h('canvas', { class: 'screen-canvas', role: 'img', 'aria-label': '관객 스크린', 'data-testid': 'screen' });
    this.btnGuides = h('button', { class: 'btn toggle small guides-btn', type: 'button', 'aria-pressed': 'false', 'data-testid': 'btn-guides' }, '◌ 목표 윤곽');
    this.btnGuides.addEventListener('click', () => this.setGuides(!this.guides));
    this.elFrameLabel = h('span', { class: 'frame-label' });
    this.elJudge = h('div', { class: 'judge-line', 'data-testid': 'judge-line' });
    this.elInspect = h('div', { class: 'inspect-bar', hidden: true });
    const screenPanel = h(
      'section',
      { class: 'panel screen-panel', 'aria-label': '관객 스크린', 'data-focus': 'screen' },
      h('div', { class: 'panel-title slim' }, h('h2', { class: 'pt-h' }, '관객 스크린'), this.elFrameLabel),
      h('div', { class: 'screen-wrap', style: { aspectRatio: `${L.screen.width} / ${L.screen.height}` } }, this.screenCanvas, this.btnGuides),
      this.elInspect,
      this.elJudge,
    );

    // 무대 뒤
    this.bsCanvas = h('canvas', {
      class: 'bs-canvas',
      tabindex: '0',
      role: 'application',
      'aria-label': '무대 뒤 도면: 배우·칸·장치를 탭하세요. 화살표로 후보를 고르고 Enter 로 확정(Tab 은 다음 영역으로)',
      'data-testid': 'backstage',
    });
    this.elBsHint = h('span', { class: 'bs-hint' });
    // 상세 줄은 live 영역이 아니다 — 사용자가 고른 칸·후보·끌기 설명이 바뀔 때만 하나뿐인 polite 영역(#sr-live)으로 알린다(O-18)
    this.elBsDetail = h('div', { class: 'bs-detail', 'data-testid': 'bs-detail' });
    const bsPanel = h(
      'section',
      { class: 'panel backstage-panel', 'aria-label': '무대 뒤', 'data-focus': 'backstage' },
      h('div', { class: 'panel-title slim' }, h('h2', { class: 'pt-h' }, '무대 뒤', h('span', { class: 'bs-title-more' }, ' · 위에서 본 도면')), h('span', { class: 'spacer' }), this.elBsHint),
      h('div', { class: 'bs-wrap' }, this.bsCanvas),
      this.elBsDetail,
    );
    this.bindCanvas();

    // 타임라인
    this.timeline = new Timeline(L, {
      onCell: (beat, actorId) => this.onTimelineCell(beat, actorId),
      onHead: (beat) => this.onHeadCell(beat),
    });

    // 미니 타임라인(좁은 화면: 도크 안 / 휴대폰 가로: 도면 아래) — 탭한 위치로 박·배우 선택
    this.mini = new MiniTimeline(L, {
      onCell: (beat, actorId) => {
        const wasSel = this.selectedActor;
        this.onTimelineCell(beat, actorId);
        if (actorId && !wasSel) this.ensureBackstageVisible();
      },
      onHead: (beat) => this.onHeadCell(beat),
      onAll: () => this.toggleFullTimeline(),
    });

    // 행동 바 + 조작
    this.elAction = h('section', { class: 'action-panel', 'aria-label': '행동', 'data-testid': 'action-panel', 'data-focus': 'workbench' });
    this.elControls = this.buildControls();
    const dock = h('div', { class: 'dock', 'data-testid': 'dock' }, this.elAction, this.mini.el, this.elControls);
    this.elDock = dock;

    this.elOverlay = h('div', { class: 'overlay-host' });

    const grid = h('div', { class: 'stage-grid' }, screenPanel, bsPanel, this.timeline.el);
    this.elGrid = grid;
    this.elBsPanel = bsPanel;
    // 키보드: 맨 앞 Tab 정지 — 누르면 행동 바(고른 배우의 분류 버튼, 배우가 없으면 배우 초상)로 초점을 옮긴다
    this.skipLink = h('button', { class: 'skip-link', type: 'button', 'data-testid': 'skip-action' }, '행동 바로 건너뛰기');
    this.skipLink.addEventListener('click', () => this.focusActionBar());
    const root = h('div', { class: 'play', 'data-testid': 'play' }, this.skipLink, top, this.elPortraits, grid, dock, this.elOverlay);
    this.panels = {
      screen: screenPanel,
      backstage: bsPanel,
      timeline: this.timeline.el,
      portraits: this.elPortraits,
      controls: this.elControls,
      workbench: this.elAction,
    };
    return root;
  }

  private buildControls(): HTMLElement {
    this.btnRewind = h('button', { class: 'btn ctl', type: 'button', 'data-testid': 'btn-rewind', 'aria-label': '직전 박 되감기 (Backspace)', 'aria-keyshortcuts': 'Backspace' }, h('span', { class: 'ico' }, '⏮'), h('span', null, '되감기'));
    this.btnStep = h('button', { class: 'btn ctl primary', type: 'button', 'data-testid': 'btn-step', 'aria-label': '한 박 진행 (N)', 'aria-keyshortcuts': 'N' }, h('span', { class: 'ico' }, '▶'), h('span', null, '한 박'));
    this.btnPlay = h('button', { class: 'btn ctl', type: 'button', 'data-testid': 'btn-play', 'aria-label': '연속 재생 (P)', 'aria-keyshortcuts': 'P' }, h('span', { class: 'ico' }, '⏵⏵'), h('span', null, '재생'));
    this.btnRewind.addEventListener('click', () => this.rewind());
    this.btnStep.addEventListener('click', () => this.userStep());
    this.btnPlay.addEventListener('click', () => (this.playing ? this.pause() : this.userPlay()));
    // RV6 보강: 마지막 박에서 결과 창을 Esc·바깥 탭으로 닫으면(한 박·재생 비활성) 여기서 결과 창을 다시 연다. 평소에는 숨김(자리 차지 없음),
    // 보이는 동안은 비활성 '재생' 대신 그 자리(syncResultReopen)
    this.btnResultReopen = h(
      'button',
      { class: 'btn ctl result-reopen', type: 'button', 'data-testid': 'btn-result-reopen', 'aria-label': '결과 다시 보기', hidden: true },
      h('span', { class: 'ico' }, '🏁'),
      h('span', null, '결과'),
    );
    this.btnResultReopen.addEventListener('click', () => this.reopenResult());
    const speeds = h('div', { class: 'seg', role: 'group', 'aria-label': '배속' });
    const SPEEDS = [1, 2, 4];
    for (const sp of SPEEDS) {
      const b = h('button', { class: 'btn seg-btn', type: 'button', 'data-testid': `btn-speed-${sp}`, 'aria-pressed': 'false', 'aria-label': `배속 ${sp}×` }, `${sp}×`);
      // 아주 좁은 폭(≤ 359px)은 지금 배속 버튼 하나만 보이고, 누르면 다음 배속으로 바뀐다(44px 대상 7개가 한 줄에 안 들어감)
      b.addEventListener('click', () => {
        let compact = false;
        try {
          compact = window.matchMedia('(max-width: 359px)').matches;
        } catch {
          compact = false;
        }
        this.setSpeed(compact && sp === this.speed ? SPEEDS[(SPEEDS.indexOf(sp) + 1) % SPEEDS.length]! : sp);
      });
      this.speedBtns.push(b);
      speeds.appendChild(b);
    }
    const menu = h('button', { class: 'btn ctl', type: 'button', 'data-testid': 'btn-menu', 'aria-label': '메뉴' }, h('span', { class: 'ico' }, '☰'), h('span', null, '메뉴'));
    menu.addEventListener('click', () => this.openMenu());
    this.btnMenu = menu;
    return h(
      'nav',
      { class: 'controls', 'aria-label': '진행 조작', 'data-focus': 'controls' },
      h('h2', { class: 'sr-only' }, '진행 조작'),
      this.btnRewind,
      this.btnStep,
      this.btnPlay,
      this.btnResultReopen,
      speeds,
      menu,
    );
  }

  mount(parent: HTMLElement): void {
    parent.appendChild(this.root);
    this.ro = new ResizeObserver(() => {
      this.layout = null;
      this.invalidate(false);
      this.tutorial?.position();
    });
    this.ro.observe(this.screenCanvas);
    this.ro.observe(this.bsCanvas);
    const dockRo = new ResizeObserver(() => {
      document.documentElement.style.setProperty('--dock-h', `${Math.ceil(this.elDock.getBoundingClientRect().height)}px`);
      this.tutorial?.position();
      this.scheduleFit();
    });
    dockRo.observe(this.elDock);
    this.unsub.push(() => dockRo.disconnect());
    // 첫 화면 배치 맞춤: 도크 안 요소·머리줄 크기가 바뀌면 스크린·도면 높이를 다시 계산
    this.fitRo = new ResizeObserver(() => this.scheduleFit());
    for (const el of [this.elAction, this.elControls, this.mini.el, this.elPortraits, this.root.querySelector('.topbar'), this.elInspect, this.elJudge]) if (el) this.fitRo.observe(el);
    const onKey = (e: KeyboardEvent) => this.onKey(e);
    window.addEventListener('keydown', onKey);
    this.unsub.push(() => window.removeEventListener('keydown', onKey));
    // 마지막 입력 방식(키보드/포인터): 안내가 '한 박' 단계로 넘어갈 때 키보드 사용자만 초점을 옮긴다
    const kbOn = (e: KeyboardEvent) => {
      if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) this.lastKb = true;
    };
    const kbOff = () => {
      this.lastKb = false;
    };
    window.addEventListener('keydown', kbOn, true);
    window.addEventListener('pointerdown', kbOff, true);
    this.unsub.push(() => {
      window.removeEventListener('keydown', kbOn, true);
      window.removeEventListener('pointerdown', kbOff, true);
    });
    const onResize = () => {
      this.tutorial?.position();
      this.scheduleFit();
    };
    window.addEventListener('resize', onResize);
    this.unsub.push(() => window.removeEventListener('resize', onResize));
    // 넓은 화면: 행동 바를 타임라인 옆 칸으로, 좁은 화면: 아래 도크로
    try {
      // 키 낮은 가로(휴대폰 가로)는 행동 바를 아래 도크에 둔다 — 타임라인 옆 칸은 화면 밖으로 밀려나기 때문
      this.wideMq = window.matchMedia(
        '(min-width: 760px) and (orientation: landscape) and (min-height: 521px), (min-width: 980px) and (min-height: 521px)',
      );
      this.landMq = window.matchMedia('(orientation: landscape) and (max-height: 520px)');
    } catch {
      this.wideMq = null;
      this.landMq = null;
    }
    const place = () => {
      const wide = !!this.wideMq?.matches;
      this.mode = wide ? 'wide' : this.landMq?.matches ? 'land' : 'narrow';
      for (const m of ['wide', 'land', 'narrow'] as const) this.root.classList.toggle(`m-${m}`, this.mode === m);
      document.documentElement.classList.toggle('land-phone', this.mode === 'land');
      if (wide && this.elAction.parentElement !== this.elGrid) {
        this.elGrid.appendChild(this.elAction);
        this.elAction.classList.add('panel', 'in-grid');
      } else if (!wide && this.elAction.parentElement !== this.elDock) {
        this.elDock.insertBefore(this.elAction, this.elControls);
        this.elAction.classList.remove('panel', 'in-grid');
        // 실패 패널 호스트가 도크에 있으면 다시 진행 조작 줄 바로 앞으로(G8-5 — 패널 다음 Tab 이 '되감기')
        if (this.elOverlay.parentElement === this.elDock) this.placeOverlayHost(false);
      }
      this.dockRef = 0;
      this.invalidate(true);
      this.scheduleFit();
    };
    place();
    for (const mq of [this.wideMq, this.landMq]) {
      if (!mq) continue;
      mq.addEventListener?.('change', place);
      this.unsub.push(() => mq.removeEventListener?.('change', place));
    }
    if (this.tutorial) this.mountTutorialEl();
    if (this.showBriefingOnMount) {
      this.showBriefingOnMount = false;
      this.openBriefing(true);
    }
    this.invalidate(true);
  }

  private isWide(): boolean {
    return !!this.wideMq?.matches;
  }

  private mountTutorialEl(): void {
    if (!this.tutorial) return;
    this.elDock.prepend(this.tutorial.el);
    this.fitRo?.observe(this.tutorial.el);
  }

  /** 화면에서 rect 아래쪽이 보이는 한계(y): 고정 도크가 가로로 겹칠 때만 도크 윗변 */
  visibleBottomFor(r: { left: number; right: number }): number {
    const d = this.elDock.getBoundingClientRect();
    if (d.height <= 0 || getComputedStyle(this.elDock).position !== 'fixed') return window.innerHeight;
    const overlap = Math.min(r.right, d.right) - Math.max(r.left, d.left);
    return overlap > 0 ? Math.min(window.innerHeight, d.top) : window.innerHeight;
  }

  private scheduleFit(): void {
    if (this.disposed || this.fitRaf) return;
    this.fitRaf = requestAnimationFrame(() => {
      this.fitRaf = 0;
      this.fitLayout();
    });
  }

  private setPx(name: string, px: number | null): void {
    const v = px === null ? '' : `${Math.round(px)}px`;
    if (this.root.style.getPropertyValue(name) === v) return;
    if (v) this.root.style.setProperty(name, v);
    else this.root.style.removeProperty(name);
  }

  /**
   * 첫 화면 배치 맞춤(좁은 화면·휴대폰 가로): 관객 스크린·무대 뒤·박자 타임라인(미니)이 스크롤 없이 함께 보이도록
   * 스크린 캔버스와 도면 캔버스 높이를 계산해 CSS 변수(--screen-h, --screen-w, --bs-h)로 준다.
   * - narrow: 도크(안내·할 일·미니 타임라인·조작)를 뺀 높이를 도면 약 60% · 스크린 나머지로 나눈다. 배우를 고른 동안은
   *   배치를 고정한다(도크가 커져도 칸이 움직이지 않게 — 대신 도면이 가리면 스크롤로 보여 준다).
   * - land: 오른쪽 도면은 화면 높이를 다 쓰고(미니 타임라인 제외), 왼쪽 스크린은 안내·행동 바·조작을 뺀 나머지.
   */
  fitLayout(): void {
    if (this.disposed || !this.root.isConnected) return;
    if (this.mode === 'wide') {
      for (const n of ['--screen-h', '--screen-w', '--bs-h', '--act-max']) this.setPx(n, null);
      return;
    }
    const L = this.level;
    const ratio = L.screen.width / Math.max(1e-6, L.screen.height);
    const sp = this.panels.screen;
    const wrap = sp.querySelector<HTMLElement>('.screen-wrap');
    const bw = this.elBsPanel.querySelector<HTMLElement>('.bs-wrap');
    if (!wrap || !bw) return;
    const vh = window.innerHeight;
    // 세부 자세 막대(검사 중)도 스크린 칸 높이에 넣는다 — 휴대폰 가로에서 왼쪽 줄이 화면 밖으로 밀리지 않게
    const sChrome = sp.offsetHeight - wrap.offsetHeight;
    const bChrome = this.elBsPanel.offsetHeight - bw.offsetHeight;
    const cs = getComputedStyle(sp);
    const innerW = sp.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
    const maxHs = Math.max(60, innerW / ratio);
    let hs: number;
    let hb: number;
    if (this.mode === 'narrow') {
      if (!this.selectedActor && !this.drag?.active) this.dockRef = this.elDock.offsetHeight;
      const dock = this.dockRef || this.elDock.offsetHeight;
      const top = this.elGrid.getBoundingClientRect().top + window.scrollY;
      const gap = parseFloat(getComputedStyle(this.elGrid).rowGap) || 5;
      const avail = vh - dock - top - sChrome - bChrome - gap - 6;
      const tablet = innerW >= 560;
      const hbMax = tablet ? 300 : 280;
      hb = Math.max(190, Math.min(hbMax, avail * 0.6));
      hs = avail - hb;
      if (hs > maxHs) {
        hs = maxHs;
        hb = Math.max(hb, Math.min(avail - hs, hbMax + 40));
      }
      if (hs < 100) {
        hs = Math.min(maxHs, 100);
        hb = Math.max(190, Math.min(hb, avail - hs));
      }
      this.setPx('--act-max', null);
    } else {
      const row2Top = sp.getBoundingClientRect().top + window.scrollY;
      const gap = parseFloat(getComputedStyle(this.root).rowGap) || 5;
      const row5 = Math.max(this.mini.el.offsetHeight, this.elControls.offsetHeight);
      const span = vh - row2Top - gap - row5 - (parseFloat(getComputedStyle(this.root).paddingBottom) || 6) - 1;
      hb = Math.max(150, span - bChrome);
      const tutH = this.tutorial?.el.isConnected ? this.tutorial.el.offsetHeight : 0;
      const actMax = Math.max(96, span - 2 * gap - tutH - sChrome - 64);
      this.setPx('--act-max', actMax);
      const actH = Math.min(this.elAction.offsetHeight, actMax);
      hs = Math.max(48, Math.min(maxHs, span - 2 * gap - tutH - actH - sChrome));
    }
    this.setPx('--screen-h', hs);
    this.setPx('--screen-w', Math.min(innerW, hs * ratio));
    this.setPx('--bs-h', hb);
  }

  /** 미니 타임라인의 '전체': 아래 전체 타임라인으로 스크롤, 이미 보이면 맨 위로 */
  toggleFullTimeline(): void {
    const tl = this.timeline.el;
    const r = tl.getBoundingClientRect();
    const bottom = this.visibleBottomFor(r);
    const behavior: ScrollBehavior = this.reduceMotion ? 'auto' : 'smooth';
    const fully = r.top >= -1 && r.bottom <= bottom + 1;
    if (fully) window.scrollTo({ top: 0, behavior });
    else window.scrollBy({ top: r.top < 0 ? r.top - 6 : Math.min(r.top - 6, r.bottom - bottom + 6), behavior });
    this.timeline.scrollTo(this.session.planBeat, this.session.cursor, true);
  }

  /**
   * 세 패널의 화면 가시 비율(0~1, 스크롤 없이 지금 보이는 면적 / 전체 면적). 고정 도크에 가린 부분은 뺀다
   * (도크 안의 미니 타임라인은 가리지 않음). timeline = max(전체 타임라인, 미니 타임라인).
   */
  panelsVisible(): { screen: number; backstage: number; timeline: number; timelineFull: number; timelineMini: number; mode: string } {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const d = this.elDock.getBoundingClientRect();
    const dockFixed = d.height > 0 && getComputedStyle(this.elDock).position === 'fixed';
    const vis = (el: Element | null): number => {
      if (!el || !el.isConnected) return 0;
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden') return 0;
      const r = el.getBoundingClientRect();
      const area = r.width * r.height;
      if (area <= 0) return 0;
      const x0 = Math.max(0, r.left);
      const x1 = Math.min(vw, r.right);
      const y0 = Math.max(0, r.top);
      const y1 = Math.min(vh, r.bottom);
      if (x1 <= x0 || y1 <= y0) return 0;
      let a = (x1 - x0) * (y1 - y0);
      if (dockFixed && !this.elDock.contains(el)) {
        const ox = Math.min(x1, d.right) - Math.max(x0, d.left);
        const oy = Math.min(y1, d.bottom) - Math.max(y0, d.top);
        if (ox > 0 && oy > 0) a -= ox * oy;
      }
      return Math.round(Math.max(0, Math.min(1, a / area)) * 1000) / 1000;
    };
    const full = vis(this.timeline.el);
    const mini = vis(this.mini.el);
    return { screen: vis(this.screenCanvas), backstage: vis(this.bsCanvas), timeline: Math.max(full, mini), timelineFull: full, timelineMini: mini, mode: this.mode };
  }

  /** 좁은 화면에서 행동 바가 열려도 무대 뒤가 보이도록 스크롤 */
  private ensureBackstageVisible(): void {
    if (this.mode !== 'narrow') return; // 넓은 화면·휴대폰 가로: 도크가 도면을 가리지 않는다
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const r = this.elBsPanel.getBoundingClientRect();
        const dockTop = this.visibleBottomFor(r);
        if (r.bottom > dockTop - 4) {
          const dy = Math.min(r.bottom - dockTop + 6, Math.max(0, r.top - 4));
          if (dy > 0) window.scrollBy({ top: dy, behavior: this.reduceMotion ? 'auto' : 'smooth' });
        } else if (r.top < 0) {
          window.scrollBy({ top: r.top - 6, behavior: this.reduceMotion ? 'auto' : 'smooth' });
        }
      }),
    );
  }

  dispose(): void {
    this.disposed = true;
    this.cancelDiagFill();
    // Worker 는 다음 무대가 같이 쓴다(끄지 않음) — 이 무대로 오던 응답만 끊는다
    this.cancelPrefetch();
    diagWorker.detach(this.diagHandler);
    prefetchWorker.detach(this.diagHandler);
    this.diagSent.clear();
    this.pause();
    this.ro?.disconnect();
    this.fitRo?.disconnect();
    this.mini.dispose();
    if (this.fitRaf) cancelAnimationFrame(this.fitRaf);
    document.documentElement.classList.remove('land-phone');
    for (const u of this.unsub) u();
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.host.store.flush();
    this.root.remove();
  }

  // ───────────────────────────── 상태 도우미 ─────────────────────────────

  private persist(): void {
    this.host.store.saveSlot(this.level.id, this.session.plan, this.session.cursor);
  }

  invalidate(dom: boolean): void {
    if (dom) this.dirtyDom = true;
    if (this.rafId || this.disposed) return;
    this.rafId = requestAnimationFrame(() => {
      this.rafId = 0;
      this.renderNow();
    });
  }

  /**
   * 계획 조작 가능 여부(null = 가능). 모든 편집 경로(행동 바 예약·삭제·바꾸기, 무대 뒤 탭·끌어 놓기·작업대, 화살표·Enter, 교대 바로 가기)가
   * 이것을 본다. RV2(독립 검수 D5): 지금 커서가 잠겼으면(마지막 퇴장 뒤) 계획 박이 지난 박이어도 막는다 — 지난 박은 읽기 전용(planEditBlock).
   * 불러오는 중에는 커서 상태를 계산하지 않는다(loading 을 먼저 봄).
   */
  private planningBlocked(): string | null {
    const s = this.session;
    const st = this.loading ? null : s.state;
    return planEditBlock({
      loading: this.loading,
      playing: this.playing,
      cursorLocked: !!st?.locked,
      lastExitBeat: st?.lastExitBeat ?? null,
      planBeatLocked: () => s.lockedAt(s.planBeat),
    });
  }

  /** RV2: 지금 커서가 잠겼나(마지막 퇴장 뒤 — 지난 박을 열어 봐도 읽기 전용). 불러오는 중이면 false */
  private cursorLocked(): boolean {
    return !this.loading && this.session.state.locked;
  }

  private legalNow(): Action[] {
    if (!this.selectedActor || this.planningBlocked()) return [];
    return this.session.legal(this.selectedActor);
  }

  private visibleNow(legal = this.legalNow()): Action[] {
    if (!this.selectedActor) return [];
    return visibleCandidates(this.level, legal, this.pick);
  }

  /** 화면에 그릴 상태(무대 뒤) */
  private viewState(): { state: SimState; banner: string | null } {
    const s = this.session;
    if (this.anim) return { state: s.stateAt(this.anim.beat - 1), banner: `▶ ${this.anim.beat}박 진행 ${this.anim.q + 1}/4` };
    if (this.inspect) return { state: s.stateAt(this.inspect.beat - 1), banner: `🔍 ${this.inspect.beat}박 세부 ${this.inspect.q + 1}/4` };
    if (!this.playing && s.planBeat - 1 > s.cursor && this.selectedActor) {
      return { state: s.predState(s.planBeat - 1), banner: `▷ ${s.planBeat}박 시작 예측` };
    }
    return { state: s.state, banner: null };
  }

  private frameKind(): FrameKind {
    const L = this.level;
    const shown = this.anim ? this.anim.beat : this.session.cursor;
    if (L.busBeat !== null && shown >= L.busBeat) return 'bus';
    const st = this.anim ? this.session.stateAt(this.anim.beat - 1) : this.session.state;
    if (st.locked && L.busBeat !== null) return 'platform';
    return 'stage';
  }

  // ───────────────────────────── 렌더 ─────────────────────────────

  private renderNow(): void {
    if (this.disposed) return;
    if (this.dirtyDom) {
      this.dirtyDom = false;
      const keep = this.captureFocus();
      this.renderTop();
      this.renderPortraits();
      this.renderAction();
      this.renderControls();
      this.renderJudgeLine();
      const ts = {
        selectedActor: this.selectedActor,
        planBeat: this.session.planBeat,
        cursor: this.session.cursor,
        failBeat: this.failPanelBeat,
        inspectBeat: this.inspect?.beat ?? null,
        locked: this.session.state.locked,
      };
      this.timeline.update(this.session, ts);
      if (this.mode !== 'wide') this.mini.update(this.session, ts);
      this.restoreFocus(keep);
      this.jumpFocusFallback();
    }
    this.renderScreen();
    this.renderBackstage();
  }

  // ───────────────────────────── 키보드 초점 ─────────────────────────────

  /** 키보드(Enter/Space)로 누른 클릭인가: detail 0 이고 그 버튼이 키보드 초점(:focus-visible) */
  private kbdClick(ev: MouseEvent): boolean {
    const t = (ev.target as HTMLElement | null)?.closest('button');
    return ev.detail === 0 && !!t && keyboardFocused(t);
  }

  /**
   * 다시 그리기 전 키보드 초점 기억: testid 와 칸(행동 바·초상·세부 자세 막대·진행 조작 줄·그 밖).
   * 재재검수 O-115: 잠금 칩(btn-lock-restore)은 마우스·터치로 받은 초점도 기억한다(a11y.ts keepFocusOnRedraw — 다시 그린 행동 바의 같은 버튼으로)
   */
  private captureFocus(): { el: HTMLElement; testid: string | null; zone: HTMLElement | null; kind: FocusZone } | null {
    const ae = document.activeElement as HTMLElement | null;
    if (!ae || ae === document.body || !this.root.contains(ae) || this.elOverlay.contains(ae)) return null;
    if (!keepFocusOnRedraw({ keyboard: keyboardFocused(ae), intent: !!this.focusIntent, testid: ae.getAttribute('data-testid') })) return null;
    const zones: Array<[HTMLElement, FocusZone]> = [
      [this.elAction, 'action'],
      [this.elPortraits, 'portraits'],
      [this.elInspect, 'inspect'],
      [this.elControls, 'controls'],
    ];
    const z = zones.find(([el]) => el.contains(ae));
    return { el: ae, testid: ae.getAttribute('data-testid'), zone: z?.[0] ?? null, kind: z?.[1] ?? 'other' };
  }

  /**
   * (12단계 — 11단계 관찰 K3) 브라우저가 키보드로 갈 수 있게 한 스크롤 칸(Chrome 'keyboard-focusable scrollers' — tabindex 없는 넘치는 칸, 예: 행동 바
   * action-panel)에 둔 초점: 버튼 목록(FOCUSABLE)에는 없지만 사용자가 Tab·Shift+Tab 으로 간 자리다. 그대로 연결·표시돼 있으면 다시 그린 뒤에도 옮기지 않는다
   * (전에는 박 애니메이션 끝 그리기에서 초상으로 옮겨졌다 — 실패 패널 껍데기에서 Shift+Tab 한 초점이 약 0.4초 뒤 바뀜).
   */
  private focusedScroller(el: HTMLElement): boolean {
    return el.isConnected && !el.matches(FOCUSABLE) && el.getClientRects().length > 0 && !el.closest('[inert],[hidden]') && el.scrollHeight > el.clientHeight;
  }

  /** 지금 Tab 으로 갈 수 있는가(연결됨·비활성 아님·숨김 아님·크기 있음) */
  private focusUsable(el: HTMLElement | null): el is HTMLElement {
    return !!el && el.isConnected && focusables(el.parentElement ?? this.root).includes(el);
  }

  /**
   * 다시 그린 뒤: 다음 단계 의도가 있으면 그 버튼. 아니면 초점을 가졌던 요소가 아직 쓸 수 있으면 그대로 두고,
   * 쓸 수 없게 됐으면(비활성·숨김·사라짐) 칸별 순서(rescueOrder)로 옮긴다 — 같은 testid → 같은 칸 → 조작 버튼/초상.
   * 초점을 가진 버튼이 이번에 disabled·hidden 이 되면 브라우저는 다음 그리기 때 초점을 body 로 떨어뜨리므로(B1~B3),
   * '아직 activeElement 인가'만 보지 않고 쓸 수 있는지까지 본다.
   */
  private restoreFocus(keep: ReturnType<PlayScreen['captureFocus']>): void {
    // 낡은 실패 패널을 닫았고 초점이 패널 안이었음(G8-3): 진행 조작 버튼('▶ 한 박' 먼저)으로
    if (this.focusControlNext) {
      this.focusControlNext = false;
      const b = this.elOverlay.firstChild ? null : this.controlButton();
      if (b) {
        this.focusIntent = null;
        this.focusCat = null;
        this.focusStepNext = false;
        b.focus({ preventScroll: true });
        return;
      }
    }
    // 안내가 '박 진행' 단계로 넘어감(키보드 사용자): 분류 버튼 대신 '▶ 한 박'으로 — Space 가 분류 버튼을 누르는 함정(O-13) 방지
    if (this.focusStepNext) {
      this.focusStepNext = false;
      if (this.focusUsable(this.btnStep) && !this.elOverlay.firstChild) {
        this.focusIntent = null;
        this.focusCat = null;
        this.btnStep.focus({ preventScroll: true });
        return;
      }
    }
    const intent = this.focusIntent;
    this.focusIntent = null;
    if (intent && this.applyIntent(intent)) return;
    const fc = this.focusCat;
    this.focusCat = null;
    if (fc) {
      const cb = this.elAction.querySelector<HTMLElement>(`[data-testid="cat-${fc}"]`);
      if (this.focusUsable(cb)) {
        cb.focus({ preventScroll: true });
        return;
      }
      if (this.applyIntent('cats')) return;
    }
    const pid = this.focusPortrait;
    this.focusPortrait = null;
    const pb = pid ? this.elPortraits.querySelector<HTMLElement>(`[data-actor="${pid}"]`) : null;
    if (pb) {
      pb.focus({ preventScroll: true });
      return;
    }
    if (this.parkedStep) {
      if (document.activeElement !== this.btnPlay) this.parkedStep = false;
      else if (this.focusUsable(this.btnStep)) {
        this.parkedStep = false;
        this.btnStep.focus({ preventScroll: true });
        return;
      }
    }
    if (!keep) return;
    if (document.activeElement === keep.el && (this.focusUsable(keep.el) || this.focusedScroller(keep.el))) return;
    let t: HTMLElement | null = null;
    for (const step of rescueOrder(keep.kind)) {
      if (step === 'same') {
        const byId = keep.testid ? this.root.querySelector<HTMLElement>(`[data-testid="${keep.testid}"]`) : null;
        if (this.focusUsable(byId)) t = byId;
      } else if (step === 'zone') {
        t = keep.zone ? (focusables(keep.zone)[0] ?? null) : null;
      } else if (step === 'group') {
        const g = keep.el.closest<HTMLElement>('[role="group"]');
        t = g && this.elControls.contains(g) ? (focusables(g)[0] ?? null) : null;
      } else if (step === 'controls') t = this.controlButton();
      else t = this.portraitButton();
      if (t) break;
    }
    if (!t) return;
    t.focus({ preventScroll: true });
    if (keep.el === this.btnStep && t === this.btnPlay) this.parkedStep = true;
  }

  /**
   * 재재검수 O-115: 잠긴 커서의 'N박 보기'(jumpTo) 뒤 첫 그리기에서 초점이 BODY(또는 플레이 화면 밖)로 떨어졌으면 진행 조작 줄 버튼으로 —
   * 잠금 칩으로 옮기지 못한 경우(배우 없는 줄·칩 없음). 겹침 창이 떠 있으면 그 창이 초점을 다룬다
   */
  private jumpFocusFallback(): void {
    if (!this.jumpFocusGuard) return;
    this.jumpFocusGuard = false;
    const ae = document.activeElement;
    if (this.elOverlay.firstChild || (ae && ae !== document.body && this.root.contains(ae))) return;
    this.controlButton()?.focus({ preventScroll: true });
  }

  /** 진행 조작 줄에서 지금 쓸 수 있는 첫 버튼(한 박 → 재생/정지 → 되감기 → 메뉴) */
  private controlButton(): HTMLElement | null {
    const s = this.session;
    const id = controlFallback(controlDisabled({ cursor: s.cursor, total: s.total, playing: this.playing, loading: !!this.loading }));
    const map: Record<ControlId, HTMLButtonElement> = { 'btn-step': this.btnStep, 'btn-play': this.btnPlay, 'btn-rewind': this.btnRewind, 'btn-menu': this.btnMenu };
    const b = map[id];
    if (this.focusUsable(b)) return b;
    return [this.btnStep, this.btnPlay, this.btnRewind, this.btnMenu].find((x) => this.focusUsable(x)) ?? null;
  }

  private applyIntent(intent: FocusIntent): boolean {
    const sels = intentSelectors(intent, !!this.pick.sub, this.pick.category);
    for (const sel of sels) {
      const el = focusables(this.elAction).find((x) => x.matches(sel));
      if (el) {
        el.focus({ preventScroll: true });
        return true;
      }
    }
    return false;
  }

  private portraitButton(): HTMLElement | null {
    return (
      this.elPortraits.querySelector<HTMLElement>(`[data-actor="${this.selectedActor ?? ''}"]`) ?? this.elPortraits.querySelector<HTMLElement>('button')
    );
  }

  /** '행동 바로 건너뛰기': 고른 배우가 있으면 분류 버튼(켜진 것), 없으면 배우 초상 */
  focusActionBar(): void {
    if (this.selectedActor) {
      if (this.applyIntent('cats')) return;
      const f = focusables(this.elAction)[0];
      if (f) {
        f.focus({ preventScroll: true });
        return;
      }
    }
    this.portraitButton()?.focus({ preventScroll: true });
  }

  private renderTop(): void {
    const s = this.session;
    const L = this.level;
    const shownBeat = this.anim ? this.anim.beat : s.cursor;
    this.elClockTime.textContent = clockLabel(L, shownBeat);
    this.elClockBeat.textContent = `${shownBeat}/${L.totalBeats}박`;
    let next = '';
    if (L.busBeat !== null && shownBeat < L.busBeat) next = `막차 ${clockLabel(L, L.busBeat)}까지 ${L.busBeat - shownBeat}박`;
    else if (shownBeat < L.totalBeats) next = `공연 끝 ${clockLabel(L, L.totalBeats)}까지 ${L.totalBeats - shownBeat}박`;
    else next = '공연 끝';
    this.elClockNext.textContent = next;
    const sus = s.state.suspicion;
    const lim = L.suspicionLimit;
    const ratio = Math.min(1, sus / Math.max(1, lim));
    this.elGaugeFill.style.width = `${ratio * 100}%`;
    const level = ratio >= 1 ? 'over' : ratio >= 0.7 ? 'danger' : ratio >= 0.4 ? 'warn' : 'ok';
    this.elGauge.className = `gauge ${level}`;
    const sym = level === 'over' ? '✕' : level === 'danger' ? '▲' : level === 'warn' ? '△' : '○';
    this.elGaugeLabel.textContent = `${sym} 의심 ${sus}/${lim}`;
    this.elGauge.setAttribute('aria-valuenow', String(sus));
    this.elGauge.setAttribute('aria-label', `의심 ${sus}, 한도 ${lim}${level === 'over' ? ' 실패' : ''}`);
    this.elGauge.style.setProperty('--ticks', String(Math.max(1, Math.round(lim / 10))));
  }

  private renderPortraits(): void {
    const L = this.level;
    const s = this.session;
    const st = this.anim ? s.stateAt(this.anim.beat - 1) : s.state;
    const cur = this.anim ? this.anim.beat - 1 : s.cursor;
    replaceChildren(
      this.elPortraits,
      h('h2', { class: 'sr-only' }, '배우'),
      L.actors.map((a, idx) => {
        const ast = st.actors[a.id];
        const status = actorStatus(L, st, a.id);
        const initialRole = roleName(L, a.roleId);
        let deadline = '퇴장 의무 없음';
        let remain = '';
        if (a.deadlineBeat !== null) {
          deadline = `마감 ${clockLabel(L, a.deadlineBeat)}`;
          if (ast && ast.exitedAtBeat !== null) remain = `${ast.exitedAtBeat}박 ${clockLabel(L, ast.exitedAtBeat)} 퇴장`;
          else {
            const left = a.deadlineBeat - cur;
            remain = left >= 0 ? `남은 ${left}박` : `${-left}박 늦음`;
          }
        } else if (ast && ast.exitedAtBeat !== null) remain = `${ast.exitedAtBeat}박 퇴장`;
        const sel = this.selectedActor === a.id;
        const shape = actorShape(L, a.id);
        return h(
          'button',
          {
            class: `portrait st-${status.key}${sel ? ' sel' : ''}`,
            type: 'button',
            'data-actor': a.id,
            'data-testid': `portrait-${a.id}`,
            'aria-pressed': sel ? 'true' : 'false',
            'aria-label': `${idx + 1}번 배우 ${a.name}${initialRole ? ', ' + initialRole + ' 역' : ''}, ${deadline}, ${remain}, 상태 ${status.text}${
              a.afterExit ? `, 출구 뒤 ${a.afterExit.label} ${a.afterExit.seconds}초` : ''
            }`,
            title: a.afterExit ? `출구 뒤: ${a.afterExit.label} (${a.afterExit.seconds}초)` : undefined,
          },
          h(
            'span',
            { class: 'p-body' },
            h(
              'span',
              { class: 'p-name' },
              h('span', { class: `glyph shape-${shape}`, style: { background: a.color } }, a.glyph),
              h('span', { class: 'p-nm' }, a.name, initialRole ? h('small', null, ` · ${initialRole}`) : null),
              h('kbd', { class: 'p-key' }, String(idx + 1)),
            ),
            a.deadlineBeat !== null
              ? h(
                  'span',
                  { class: 'p-dl' },
                  '마감 ',
                  // 휴대폰 가로는 시(20:)를 접어 이름 칸을 넓힌다(마감 55:30)
                  h('span', { class: 'dl-h' }, clockLabel(L, a.deadlineBeat).slice(0, 3)),
                  clockLabel(L, a.deadlineBeat).slice(3),
                )
              : h('span', { class: 'p-dl' }, deadline),
            h(
              'span',
              { class: 'p-row' },
              h('span', { class: `badge b-${status.key}` }, `${status.symbol} ${status.short}`),
              remain ? h('span', { class: 'p-remain' }, remain) : null,
            ),
          ),
        );
      }),
    );
  }

  private renderControls(): void {
    const s = this.session;
    const dis = controlDisabled({ cursor: s.cursor, total: s.total, playing: this.playing, loading: !!this.loading });
    this.btnRewind.disabled = dis.rewind;
    this.btnStep.disabled = dis.step;
    this.btnPlay.disabled = dis.play;
    // 안내 보류(E3-8): 버튼은 보이고 눌리되(누르면 이유 안내) aria-disabled·title 로 이유를 알린다
    const held = !!this.tutorialHold();
    for (const b of [this.btnStep, this.btnPlay]) {
      b.classList.toggle('held', held && !(b === this.btnPlay && this.playing));
      if (held && !(b === this.btnPlay && this.playing)) {
        b.setAttribute('aria-disabled', 'true');
        b.title = HOLD_BUTTON_TITLE;
      } else {
        b.removeAttribute('aria-disabled');
        b.removeAttribute('title');
      }
    }
    this.btnPlay.classList.toggle('on', this.playing);
    this.btnPlay.setAttribute('aria-pressed', this.playing ? 'true' : 'false');
    this.syncResultReopen();
    replaceChildren(
      this.btnPlay,
      h('span', { class: 'ico' }, this.playing ? '⏸' : '⏵⏵'),
      h('span', null, this.playing ? '정지' : '재생'),
    );
    this.speedBtns.forEach((b, i) => {
      const sp = [1, 2, 4][i];
      b.classList.toggle('on', sp === this.speed);
      b.setAttribute('aria-pressed', sp === this.speed ? 'true' : 'false');
    });
    this.btnGuides.classList.toggle('on', this.guides);
    this.btnGuides.setAttribute('aria-pressed', this.guides ? 'true' : 'false');
    this.btnGuides.textContent = this.guides ? '◉ 목표 윤곽 켬' : '◌ 목표 윤곽';
  }

  /** 지금 관객 스크린에 보일 장면 */
  private currentScene(): { scene: Scene; beat: number; q: Subpose | null } {
    const s = this.session;
    const L = this.level;
    const sub = this.anim ?? this.inspect;
    if (sub) {
      const prev = s.stateAt(sub.beat - 1);
      return { scene: sceneAt(L, prev, actionsForBeat(s.plan, sub.beat), sub.beat, sub.q), beat: sub.beat, q: sub.q };
    }
    return { scene: sceneOfState(L, s.state), beat: s.cursor, q: null };
  }

  private ghost(): { scene: Scene; label: string; bad: boolean; info: string; warn: string } | null {
    if (this.anim || this.inspect || this.playing || this.loading) return null;
    const s = this.session;
    const actor = this.drag?.action?.actorId ?? this.selectedActor;
    const action = this.drag?.action?.action ?? this.pending;
    const beat = s.planBeat;
    if (this.planningBlocked()) return null;
    if (beat <= s.cursor) return null; // 지난 박은 지금 장면과 비교할 수 없다
    let pv = null as ReturnType<Session['preview']>;
    let shownBeat = beat;
    if (actor && action) pv = s.preview(actor, action, beat);
    else {
      // 계획 박까지(지금 박 이후) 가장 늦게 예약된 박의 끝을 보여 준다 — 예약 뒤 다음 박으로 넘어가도 효과가 보이게
      let b = beat;
      while (b > s.cursor && !Object.values(actionsForBeat(s.plan, b)).some(Boolean)) b--;
      if (b <= s.cursor) return null;
      shownBeat = b;
      pv = s.preview(this.level.actors[0].id, null, b);
    }
    if (!pv) return null;
    let gi = this.ghostInfo.get(pv);
    if (!gi) {
      try {
        // 엔진이 그 박을 진행할 때와 같은 판정(네 서브포즈): 노출 최대·윤곽 최소·부위 큐
        // 경고(◉ 노출·△ 오차)를 문장 맨 앞에 — 휴대폰 판정 줄이 넘쳐도 보이는 칸 안에 남는다(O-8)
        const parts = previewParts(this.level, pv.report);
        gi = { info: previewInfo(this.level, pv.report), warn: parts.warn };
      } catch {
        gi = { info: '', warn: '' };
      }
      this.ghostInfo.set(pv, gi);
    }
    return {
      scene: pv.scene,
      label: `미리보기 ${shownBeat}박 끝`,
      bad: !pv.accepted,
      info: pv.accepted ? gi.info : `거부: ${pv.message ?? ''}`,
      warn: pv.accepted ? gi.warn : '',
    };
  }

  private screenFrame(kind: FrameKind): ScreenFrame {
    const L = this.level;
    const s = this.session;
    const shown = this.anim ? this.anim.beat : s.cursor;
    const tick = this.anim ? this.anim.beat * 4 + this.anim.q : shown * 4 + 3;
    const st = s.state;
    const riders = L.actors
      .filter((a) => st.actors[a.id]?.boarded === true)
      .map((a) => ({ glyph: a.glyph, color: a.color, shape: actorShape(L, a.id), label: a.name }));
    if (kind === 'bus') {
      const missed = L.actors.filter((a) => st.actors[a.id]?.boarded === false || (a.deadlineBeat !== null && st.actors[a.id]?.cell));
      const bow = L.bow;
      const inBow = !!bow && shown >= bow.windowStart && shown <= bow.windowEnd;
      const bowing = inBow && bow ? this.headBowing(shown) : false;
      const who = riders.length ? `${riders.map((r) => r.label).join('·')} 탑승` : '탑승한 배우 없음';
      return {
        kind,
        tick,
        riders,
        caption: inBow
          ? `🚌 ${bowing ? '🙇 용이 인사합니다' : '커튼콜 — 용의 인사를 지켜보세요'} (${bow!.windowStart}~${bow!.windowEnd}박)`
          : `🚌 차창 — ${who}${missed.length ? ` · 놓침: ${missed.map((a) => a.name).join('·')}` : ''} · ${clockLabel(L, L.totalBeats)}까지 장치가 공연`,
      };
    }
    if (kind === 'platform') {
      return { kind, tick, riders, caption: `승강장 · 막차 ${L.busBeat !== null ? clockLabel(L, L.busBeat) : ''} 대기${L.busBeat !== null ? ` (${Math.max(0, L.busBeat - shown)}박 뒤)` : ''}` };
    }
    return { kind, tick };
  }

  /** 그 박에 머리가 숙인 자세(B)로 판정된 서브포즈가 있는지(인사 장면 안내용) */
  private headBowing(beat: number): boolean {
    const r = this.session.report(beat);
    if (!r) return false;
    const q = this.anim?.beat === beat ? this.anim.q : null;
    if (q !== null) return r.subposes[q]?.bowClass === 'B';
    return r.subposes.some((sp) => sp.bowClass === 'B');
  }

  private renderScreen(): void {
    const c = this.screenCanvas;
    const { w, h: hh } = fitCanvas(c);
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const { scene } = this.currentScene();
    let masks: SceneMasks | null = null;
    if (this.guides) {
      try {
        masks = judgeScene(this.level, scene).masks;
      } catch {
        masks = null;
      }
    }
    const ghost = this.ghost();
    const kind = this.frameKind();
    drawScreen(ctx, w, hh, this.level, {
      scene,
      ghost: ghost?.scene ?? null,
      ghostLabel: ghost?.label,
      ghostBad: ghost?.bad,
      guides: this.guides,
      masks,
      frame: this.screenFrame(kind),
      reduceMotion: this.reduceMotion,
      failed: this.failPanelBeat !== null && (this.inspect?.beat === this.failPanelBeat || this.session.cursor === this.failPanelBeat),
    });
    this.elFrameLabel.textContent = kind === 'bus' ? '· 차창' : kind === 'platform' ? '· 승강장' : '';
    if (this.panels.screen.dataset.frame !== kind) this.panels.screen.dataset.frame = kind;
    // 미리보기 꼬리표가 왼쪽 위에 그려지는 동안은 겹침 이름표('관객 스크린')를 숨긴다(O-7)
    const ghosting = ghost ? '1' : '0';
    if (this.panels.screen.dataset.ghost !== ghosting) this.panels.screen.dataset.ghost = ghosting;
    const desc = `관객 스크린 ${this.anim ? this.anim.beat + '박 진행 중' : this.session.cursor + '박 끝'}. 그림자 ${scene.casters.length}개.${ghost ? ' ' + ghost.label + ' ' + ghost.info : ''}`;
    c.setAttribute('aria-label', desc);
  }

  /** 애니메이션 중 배우 위치(무대 뒤 캔버스 좌표): 칸 중심 → 칸/출구를 같은 간격 매개변수로 보간(R-5.3 과 같은 f) */
  private actorPositions(beat: number, q: Subpose, L: BackstageLayout): Record<ActorId, Pt | null> {
    const Lv = this.level;
    const prev = this.session.stateAt(beat - 1);
    const rep = this.session.report(beat);
    const out: Record<ActorId, Pt | null> = {};
    for (const a of Lv.actors) {
      const st = prev.actors[a.id];
      if (!st || !st.cell) {
        out[a.id] = null;
        continue;
      }
      const res = rep?.actions.find((x) => x.actorId === a.id);
      const act = res?.ok ? res.action : null;
      const start = L.actorAt(st.cell);
      if (!act || act.type !== 'move') {
        out[a.id] = start;
        continue;
      }
      const pts: Array<Pt | null> = [start];
      for (const p of act.path) pts.push(isExitRef(p) ? L.exit(p.exit) : L.actorAt(p));
      const last = act.path[act.path.length - 1];
      if (q === 3 && last && isExitRef(last)) {
        out[a.id] = null;
        continue;
      }
      const k = act.path.length;
      const t = ((q + 1) / 4) * k;
      const seg = Math.min(k - 1, Math.floor(t));
      const f = t - seg;
      const A = pts[seg];
      const B = pts[seg + 1] ?? A;
      if (!A || !B) out[a.id] = A ?? B;
      else out[a.id] = { x: A.x + (B.x - A.x) * f, y: A.y + (B.y - A.y) * f };
    }
    return out;
  }

  private actorNotes(): Record<ActorId, string> {
    const notes: Record<ActorId, string> = {};
    const beat = this.anim?.beat ?? this.inspect?.beat ?? null;
    if (beat === null) return notes;
    const rep = this.session.report(beat);
    if (!rep) return notes;
    for (const r of rep.actions) {
      if (!r.ok) continue;
      const st = this.session.stateAt(beat - 1).actors[r.actorId];
      const role = roleName(this.level, st?.boundRole ?? null);
      switch (r.action.type) {
        case 'perform':
        case 'wait':
          if (r.auto || r.action.type === 'perform') notes[r.actorId] = `${role} 연기 중`;
          break;
        case 'handover':
          notes[r.actorId] = `${role} 교대 중`;
          break;
        case 'move':
          notes[r.actorId] = r.action.gait === 'run' ? '달리는 중' : '걷는 중';
          break;
        case 'install':
        case 'attach':
          notes[r.actorId] = '설치 중';
          break;
        default:
          notes[r.actorId] = '조정 중';
      }
    }
    return notes;
  }

  private getLayout(w: number, hh: number): BackstageLayout {
    if (!this.layout || this.layout.w !== w || this.layout.h !== hh) this.layout = new BackstageLayout(this.level, w, hh);
    return this.layout;
  }

  private renderBackstage(): void {
    const c = this.bsCanvas;
    const { w, h: hh } = fitCanvas(c);
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const L = this.getLayout(w, hh);
    const { state, banner } = this.viewState();
    const legal = this.legalNow();
    const visible = this.visibleNow(legal);
    const cands = this.selectedActor && !this.anim ? canvasTargets(this.level, legal, this.pick, visible) : [];
    const pendingT = this.pending ? actionTargets(this.pending)[0] ?? null : null;
    const sub = this.anim ?? this.inspect;
    const related: Target[] = [];
    if (this.pick.sub?.startsWith('act:')) related.push({ kind: 'actuator', toolId: this.pick.sub.slice(4) });
    if (this.pick.sub?.startsWith('src:')) related.push({ kind: 'source', id: this.pick.sub.slice(4) });
    const d = this.drag?.active ? this.drag : null;
    let callout: { target: Target; text: string; bad?: boolean } | null = null;
    if (d && d.over) {
      callout = d.action
        ? { target: d.over, text: `놓기: ${this.shortAction(d.action.action)}` }
        : { target: d.over, text: `✕ ${this.clip(d.reason || '여기에는 놓을 수 없음', 26)}`, bad: true };
    } else if (this.pending && pendingT && !this.anim) {
      callout = { target: pendingT, text: this.shortAction(this.pending) };
    }
    const info = drawBackstage(ctx, L, {
      state,
      actorPos: sub ? this.actorPositions(sub.beat, sub.q, L) : undefined,
      selectedActor: this.selectedActor,
      candidates: cands,
      pending: pendingT,
      focus: this.canvasFocus >= 0 && cands[this.canvasFocus] ? cands[this.canvasFocus] : null,
      dragOver: d ? d.over : null,
      dragOverOk: !!d?.action,
      related,
      callout,
      actorNotes: this.actorNotes(),
      banner: this.loading ?? banner,
      locked: !this.anim && !this.inspect && this.session.state.locked,
      showReach: !!this.selectedActor && !this.anim,
      exitLock: this.exitLockText(state),
    });
    const hint = this.selectedActor ? (cands.length ? `파란 ＋ ${cands.length}곳 — 탭·끌어 놓기` : '') : '배우·장치를 탭하세요';
    // 상세 줄: 드래그 > 미리 고른 후보 > 마지막 탭한 칸 > 생략된 라벨 안내
    let detail = '';
    if (d && d.over) {
      const where = d.over.kind === 'cell' ? describeCell(this.level, state, d.over.cell) : d.over.kind === 'exit' ? '출구' : '';
      detail = d.action ? `놓으면 ${describeAction(this.level, d.action.action)} · ${where}` : `놓을 수 없음: ${d.reason ?? ''} · ${where}`;
    } else if (this.pending) {
      detail = `${describeAction(this.level, this.pending)}${pendingT?.kind === 'cell' ? ' · ' + describeCell(this.level, state, pendingT.cell) : ''}`;
    } else if (this.detailCell) {
      detail = describeCell(this.level, state, this.detailCell);
    } else if (info.hidden > 0) {
      detail = `겹치지 않게 이름표 ${info.hidden}개를 줄였습니다 — 칸을 탭하면 그 칸 내용이 여기에 나옵니다`;
    } else detail = '칸을 탭하면 그 칸의 배우·장치·바퀴가 여기에 나옵니다';
    if (this.elBsDetail.textContent !== detail) this.elBsDetail.textContent = detail;
    // 사용자가 고른 것(끌어 놓을 칸·미리 고른 후보·탭한 칸)이 바뀌었을 때만 알린다 — 박이 진행돼 같은 칸의 내용만 바뀐 것·
    // 이름표 줄임 안내 같은 일반 문구는 읽지 않는다(박 진행 알림과 겹치지 않게, O-18)
    const userKey = d?.over || this.pending || this.detailCell ? JSON.stringify([d?.over ?? null, this.pending ?? null, this.detailCell ?? null]) : '';
    if (userKey !== this.detailKey) {
      this.detailKey = userKey;
      if (userKey && !this.playing && !this.anim) announce(detail);
    }
    // 좁은 화면은 상세 줄을 접고 제목 줄 오른쪽에 (고른 칸·끌기·예약 설명 > 안내) 한 줄로 보인다
    const compactHint = this.mode !== 'wide' && (d?.over || this.pending || this.detailCell) ? detail : hint;
    const shownHint = this.mode === 'wide' ? hint : compactHint;
    if (this.elBsHint.textContent !== shownHint) this.elBsHint.textContent = shownHint;
  }

  /** R-5.10: 출구 옆 '교대 전 잠김' — 고른 배우(없으면 마감이 있는 무대 위 배우 누구든)가 역할 소품을 쥐고 있을 때 */
  private exitLockText(state: SimState): string | null {
    if (!this.level.exits.length || state.locked) return null;
    const bound = (id: ActorId) => {
      const a = state.actors[id];
      return !!a && a.cell !== null && a.boundRole !== null;
    };
    if (this.selectedActor) return bound(this.selectedActor) ? '교대 전 잠김' : null;
    return this.level.actors.some((a) => a.deadlineBeat !== null && bound(a.id)) ? '교대 전 잠김' : null;
  }

  private shortAction(a: Action): string {
    return this.clip(candidateLabel(this.level, a), 28);
  }

  private clip(s: string, n: number): string {
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  }

  private renderJudgeLine(): void {
    const s = this.session;
    const L = this.level;
    const beat = this.inspect?.beat ?? s.cursor;
    const rep = beat > 0 ? s.report(beat) : undefined;
    clear(this.elJudge);
    if (this.inspect) {
      const bar = this.elInspect;
      bar.hidden = false;
      replaceChildren(
        bar,
        h('span', null, `🔍 ${this.inspect.beat}박 세부 자세`),
        ([0, 1, 2, 3] as Subpose[]).map((q) => {
          const b = h(
            'button',
            {
              class: `btn seg-btn${this.inspect?.q === q ? ' on' : ''}`,
              type: 'button',
              'aria-pressed': this.inspect?.q === q ? 'true' : 'false',
              'data-testid': `inspect-q-${q}`,
              'aria-label': `세부 자세 ${q + 1}/4`,
            },
            `${q + 1}/4`,
          );
          b.addEventListener('click', () => {
            if (this.inspect) this.inspect = { beat: this.inspect.beat, q };
            this.invalidate(true);
          });
          return b;
        }),
        this.lastFailBeat !== null && this.session.report(this.lastFailBeat)
          ? (() => {
              const fb = this.lastFailBeat;
              const b = h(
                'button',
                { class: 'btn small danger', type: 'button', 'data-testid': 'btn-fail-reopen', 'aria-label': `${fb}박 실패 원인 다시 보기` },
                '✕ ',
                h('span', { class: 'ib-more' }, `${fb}박 실패 `),
                '원인',
              );
              // 클릭 시각을 넘겨 계측(diagStats.shellMs·fillMs)이 '클릭 →'으로 재게(10단계 J7)
              b.addEventListener('click', () => this.showFailure(fb, performance.now()));
              return b;
            })()
          : null,
        (() => {
          const b = h('button', { class: 'btn ghost small', type: 'button', 'data-testid': 'btn-inspect-close' }, '닫기');
          b.addEventListener('click', () => {
            this.inspect = null;
            this.invalidate(true);
          });
          return b;
        })(),
      );
    } else this.elInspect.hidden = true;

    if (this.loading) {
      this.elJudge.textContent = this.loading;
      return;
    }
    if (!rep) {
      const pending = this.ghost();
      this.elJudge.appendChild(
        h('span', { class: 'j-item' }, beat === 0 ? `0박 초기 자세 · ${clockLabel(L, 0)}` : `${beat}박`),
      );
      // 미리보기 항목(경고가 문장 맨 앞): 휴대폰(세로·가로)에서는 CSS order 로 박 이름보다 앞에 둬 가로 스크롤 없이 보이게(O-8·L-11)
      if (pending)
        this.elJudge.appendChild(
          h(
            'span',
            { class: `j-item j-preview ${pending.bad ? 'bad' : 'info'}`, 'data-testid': 'judge-preview' },
            `${pending.label}: `,
            // 경고는 굵은 빨강으로(글은 그대로: '◉ +10 노출 예상(막내) · 윤곽 …')
            pending.warn ? h('b', { class: 'j-warn' }, pending.warn) : null,
            pending.warn ? pending.info.slice(pending.warn.length) : pending.info,
          ),
        );
      return;
    }
    const items: HTMLElement[] = [];
    items.push(h('span', { class: 'j-item' }, `${beat}박 끝 ${clockLabel(L, beat)}`));
    const iouOk = !rep.errorAdded;
    items.push(h('span', { class: `j-item ${rep.minIoU >= 0.9 ? 'ok' : 'bad'}` }, `${rep.minIoU >= 0.9 ? '✓' : '△'} 윤곽 IoU 최소 ${fix2(rep.minIoU)}`));
    items.push(
      h(
        'span',
        { class: `j-item ${rep.exposureAdded ? 'bad' : 'ok'}` },
        `${rep.exposureAdded ? '◉' : '✓'} 노출 최대 ${pct(rep.maxExposure)}${rep.exposedActors.length ? ' (' + rep.exposedActors.map((id) => L.actors.find((a) => a.id === id)?.name ?? id).join('·') + ')' : ''}`,
      ),
    );
    // 필수 박 부위 큐(R-7.4): 지정 서브포즈별 값. 걸쇠 유지 검사(R-7.4b, kind 'hold'): 실패는 하나씩 최저값, 통과는 한 줄로 묶음
    const holdOk: string[] = [];
    for (const cc of rep.cueChecks) {
      if (cc.kind === 'hold') {
        if (cc.ok) holdOk.push(roleName(L, cc.roleId));
        // 잠금 전(+4 만)·잠금 뒤(POST_EXIT_CUE) 공통 — 무엇이 틀렸는지 한 줄로.
        // moved=false(잠금 뒤에만): 움직이지 않았는데 틀린 자세로 멈춰 있음(정지·재가동으로 필수 박 동작이 빠짐, O-12)
        else
          items.push(
            h(
              'span',
              {
                class: 'j-item bad',
                'data-cue': 'hold',
                'data-moved': cc.moved === false ? '0' : '1',
                title: `${roleName(L, cc.roleId)} 빈 박: 제자리 IoU ${cc.ious.map(fix2).join('/')} (1~4/4 자세, 0.80 이상이어야 함) — ${holdWhy(cc)}`,
              },
              cc.moved === false
                ? `✕ ${cueLabel(L, cc)} ${fix2(Math.min(...cc.ious))} — ${holdWhy(cc)}(필수 박 동작이 빠짐)`
                : `✕ ${cueLabel(L, cc)} ${fix2(Math.min(...cc.ious))} — 빈 박(○)엔 멈춰 있어야 함`,
            ),
          );
        continue;
      }
      items.push(h('span', { class: `j-item ${cc.ok ? 'ok' : 'bad'}`, 'data-cue': 'required' }, `${cc.ok ? '✓' : '✕'} ${cueLabel(L, cc)} ${cc.ious.map(fix2).join('/')}`));
    }
    if (holdOk.length) items.push(h('span', { class: 'j-item ok', 'data-cue': 'hold' }, `✓ 제자리 ${holdOk.join('·')}`));
    for (const ho of rep.handovers) {
      const an = L.actors.find((a) => a.id === ho.actorId)?.name ?? ho.actorId;
      items.push(
        h(
          'span',
          { class: `j-item ${ho.ok ? 'ok' : 'bad'}` },
          `${ho.ok ? '✓ 교대 성공' : '✕ 교대 실패'}: ${an} (장치 ${ho.deviceIoU.map(fix2).join('/')} · 역할 ${ho.roleIoU.map(fix2).join('/')})${ho.reason ? ' — ' + ho.reason : ''}`,
        ),
      );
    }
    const add = rep.errorAdded + rep.exposureAdded;
    items.push(h('span', { class: `j-item ${add ? 'bad' : ''}` }, `의심 ${add ? '+' + add : '+0'} → ${rep.suspicionAfter}`));
    for (const f of rep.failures) items.push(h('span', { class: 'j-item bad strong' }, `✕ ${failLabel(L, f.reason)}: ${f.message}`));
    void iouOk;
    // 좁은 화면에서는 판정 막대가 가로로 넘친다 — 실패·감점 항목을 박 이름 바로 뒤로 당겨 먼저 보이게(순서만 바꿈)
    const rank = (el: HTMLElement) => (el.classList.contains('strong') ? 0 : el.classList.contains('bad') ? 1 : 2);
    const [headItem, ...rest] = items;
    const ordered = [headItem!, ...rest.map((el, i) => ({ el, i })).sort((a, b) => rank(a.el) - rank(b.el) || a.i - b.i).map((x) => x.el)];
    for (const it of ordered) this.elJudge.appendChild(it);
    const ev = rep.events.slice(0, 4);
    if (ev.length) this.elJudge.appendChild(h('span', { class: 'j-events' }, ev.join(' · ')));
  }

  // ───────────────────────────── 행동 바 ─────────────────────────────

  private renderAction(): void {
    const el = this.elAction;
    const s = this.session;
    const L = this.level;
    clear(el);
    const actorId = this.selectedActor;
    el.appendChild(h('h2', { class: 'sr-only' }, actorId ? `행동 — ${L.actors.find((a) => a.id === actorId)?.name ?? ''} ${s.planBeat}박` : '행동'));
    el.classList.toggle('open', !!actorId);
    if (!actorId) {
      if (s.state.locked) {
        el.appendChild(h('div', { class: 'ap-hint lock' }, h('strong', null, '🔒 무대 입력 잠김 — 장치가 공연을 이어갑니다 (관람 속도만 바꿀 수 있음)')));
        return;
      }
      if (!this.isWide()) {
        // 안내 말풍선이 떠 있는 동안은 도크 높이를 아끼려고 할 일 줄을 숨긴다
        if (!this.tutorial) el.appendChild(this.goalsRow());
        return;
      }
      el.appendChild(
        h(
          'div',
          { class: 'ap-hint idle' },
          h('span', null, '배우를 고르세요 — 초상이나 무대 뒤 배우·장치를 탭, 또는 키 ', h('kbd', null, '1'), h('kbd', null, '2'), h('kbd', null, '3')),
        ),
      );
      el.appendChild(this.goalsList());
      return;
    }
    const spec = L.actors.find((a) => a.id === actorId);
    if (!spec) return;
    const beat = s.planBeat;
    const start = s.planStartState();
    const ast = start.actors[actorId];
    const status = actorStatus(L, start, actorId);

    // 머리줄: 배우 · 계획 박
    const prevB = h('button', { class: 'btn icon small', type: 'button', 'aria-label': '이전 박 계획', 'data-testid': 'btn-planbeat-prev' }, '◀');
    const nextB = h('button', { class: 'btn icon small', type: 'button', 'aria-label': '다음 박 계획', 'data-testid': 'btn-planbeat-next' }, '▶');
    prevB.disabled = beat <= 1;
    nextB.disabled = beat >= s.total;
    prevB.addEventListener('click', () => this.setPlanBeat(beat - 1));
    nextB.addEventListener('click', () => this.setPlanBeat(beat + 1));
    const close = h('button', { class: 'btn icon small', type: 'button', 'aria-label': '선택 취소 (Esc)', 'data-testid': 'btn-ap-close' }, '✕');
    close.addEventListener('click', () => this.selectActor(null));
    const req = s.requiredConflict(actorId, beat);
    const blocked = this.planningBlocked();
    const gone = !ast || ast.cell === null;
    // RV2: 잠긴 커서에서 연 박(지난 박 포함)은 읽기 전용 — 예약은 보여 주되 삭제·바꾸기 조작은 없다
    const readOnly = this.cursorLocked();

    // 현재 예약(머리줄 둘째 줄에 한 줄로)
    const entry = blocked || gone ? undefined : getAction(s.plan, beat, actorId);
    const roEntry = readOnly ? getAction(s.plan, beat, actorId) : undefined;
    const issues = blocked || gone ? [] : s.issuesAt(beat, actorId);
    const sr = s.structReport(beat)?.actions.find((r) => r.actorId === actorId);
    let entryText = '';
    let entryCls = 'muted';
    if (this.flash && this.flash.until > performance.now()) {
      entryText = this.flash.text;
      entryCls = this.flash.kind === 'ok' ? 'flash' : 'flash info';
    } else if (entry) {
      entryText = `${issues.length ? '⚠ 거부될 예약: ' : '✓ 예약: '}${describeAction(L, entry)}`;
      entryCls = issues.length ? 'warn' : 'ok';
    } else if (roEntry) {
      entryText = `🔒 예약(읽기 전용): ${describeAction(L, roEntry)}`;
    } else if (readOnly && !gone) {
      entryText = '🔒 예약 없음(읽기 전용)';
    } else if (!blocked && !gone) {
      entryText = sr?.auto ? `예약 없음 → 자리에서 ${roleName(L, ast?.boundRole ?? null)} 자동 연기` : '예약 없음 → 대기(걸쇠가 직전 자세 유지)';
    }
    const del = entry
      ? h('button', { class: 'btn icon small danger', type: 'button', 'data-testid': 'btn-delete-entry', 'aria-label': `${beat}박 예약 삭제`, title: '이 박 예약 삭제' }, '🗑')
      : null;
    del?.addEventListener('click', () => this.schedule(actorId, null));
    el.appendChild(
      h(
        'div',
        { class: 'ap-head' },
        h('span', { class: `glyph shape-${actorShape(L, actorId)}`, style: { background: spec.color } }, spec.glyph),
        h(
          'span',
          { class: 'ap-who' },
          h('span', { class: 'ap-who-top' }, h('strong', null, spec.name), h('span', { class: `badge b-${status.key}` }, `${status.symbol} ${status.short}`)),
          entryText ? h('span', { class: `ap-entry-line ${entryCls}`, 'data-testid': 'entry-line', title: entryText }, entryText) : null,
        ),
        prevB,
        h(
          'span',
          { class: `ap-beat${req ? ' req' : ''}`, 'data-testid': 'plan-beat' },
          h('b', null, `${beat}박`),
          h('small', null, req ? '● 필수' : '○ 빈 박', h('span', { class: 'apb-clock' }, ` · ${clockLabel(L, beat).slice(3)}`)),
        ),
        nextB,
        del,
        close,
      ),
    );

    if (blocked) {
      const why = h('div', { class: 'ap-reason lock', 'data-testid': readOnly ? 'lock-reason' : null }, blocked.startsWith('무대') ? '🔒 ' + blocked : blocked);
      const lastExit = readOnly ? s.state.lastExitBeat : null;
      if (lastExit !== null) {
        // 잠기기 전 박으로 돌아가는 명시적 길(리허설 복원 창 — 기본값 = 마지막 퇴장 직전 박).
        // 재재검수 O-112: 같은 커서에서 실패 패널·결과 창의 'N박 보기'로 왔으면 그 패널 복원 기본 박 D(꼬리 '(기본 D박)'과 같은 식 — lockRestoreTarget).
        // O-115: 이름은 보이는 글 '{D}박으로 복원…'으로 시작하고, 복원 창을 연다는 것·복원하면 보던 박·배우를 고칠 수 있다는 것을 담는다
        const t = lockRestoreTarget(this.lockFail, s.cursor, lastExit);
        const rs = h(
          'button',
          {
            class: 'chip go',
            type: 'button',
            'data-testid': 'btn-lock-restore',
            'aria-label': lockRestoreLabel({ restoreBeat: t.beat, planBeat: beat, actorName: spec.name, lockAt: lastExit, gone }),
          },
          lockRestoreText(t.beat),
        );
        // 누를 때 다시 본다(그린 뒤 맥락이 지워졌으면 L−1 — 그때는 다시 그려 글도 L−1)
        rs.addEventListener('click', () => this.openRestore(lockRestoreTarget(this.lockFail, this.session.cursor, this.session.state.lastExitBeat ?? lastExit).from, 'lock'));
        why.appendChild(rs);
      }
      el.appendChild(why);
      return;
    }
    if (gone) {
      el.appendChild(h('div', { class: 'ap-reason' }, `${spec.name}은(는) 이미 퇴장했습니다.`));
      return;
    }
    for (const i of issues) {
      if (i.reason === 'STILL_BOUND') {
        // R-5.10: 역할 소품을 쥔 채로는 못 나감 — 다음(이 박 전 마지막) 필수 박의 교대를 제안
        const sb = stillBoundText(L, ast?.boundRole ?? null, beat, s.cursor + 1);
        const row = h('div', { class: 'ap-reason bound', 'data-testid': 'still-bound' }, h('span', null, `🔒 ${sb.text}`));
        if (sb.beat !== null && sb.beat !== beat) {
          const nb = sb.beat;
          const go = h('button', { class: 'chip go', type: 'button', 'data-testid': `still-bound-go-${nb}` }, `${nb}박 교대로`);
          go.addEventListener('click', () => this.goHandover(actorId, nb));
          row.appendChild(go);
        }
        el.appendChild(row);
      } else el.appendChild(h('div', { class: 'ap-reason' }, `⚠ ${i.message}`));
    }

    // 분류 탭
    const legal = s.legal(actorId, beat);
    const cats = byCategory(legal);
    const reqMsg = req ? `${beat}박은 ${roleName(L, req.roleId)} 필수 박 — 작업과 연기를 동시에 예약할 수 없음` : null;
    // 분류 버튼 묶음(O-18): 화살표 이동이 없는 tablist 대신 버튼 묶음 + aria-pressed(고른 분류)
    const tabs = h('div', { class: 'ap-cats', role: 'group', 'aria-label': '행동 분류' });
    for (const cat of CATEGORY_ORDER) {
      const n = cat === 'wait' ? 1 : cats[cat].length;
      const conflict = req && (cat === 'move' || cat === 'install' || cat === 'adjust');
      const disabled = n === 0 || !!conflict;
      const why = conflict ? reqMsg : n === 0 ? this.emptyReason(cat, start, actorId, beat) : '';
      const on = this.pick.category === cat || (this.pick.category === null && cat === 'move' && n > 0 && !conflict);
      const b = h(
        'button',
        {
          class: `btn cat${on ? ' on' : ''}${disabled ? ' off' : ''}`,
          type: 'button',
          'aria-pressed': on ? 'true' : 'false',
          'aria-disabled': disabled ? 'true' : 'false',
          'data-testid': `cat-${cat}`,
          title: why || undefined,
          'aria-label': `${CATEGORY_LABEL[cat]}${disabled ? ' — 불가: ' + why : ` 후보 ${n}개`}`,
        },
        h('span', { class: 'ico' }, disabled && conflict ? '⛔' : CATEGORY_ICON[cat]),
        h('span', null, CATEGORY_LABEL[cat]),
        cat !== 'wait' ? h('small', null, disabled ? '불가' : String(n)) : null,
      );
      b.addEventListener('click', (ev) => {
        if (disabled) {
          toast(why || '할 수 있는 행동이 없음');
          return;
        }
        const kb = this.kbdClick(ev);
        this.setCategory(cat);
        if (kb) this.focusIntent = 'afterCat';
      });
      tabs.appendChild(b);
    }
    el.appendChild(tabs);
    if (reqMsg) el.appendChild(h('div', { class: 'ap-reason req', 'data-testid': 'req-conflict' }, `⛔ ${reqMsg}`));

    // 작업대(드래그 원천)
    const benchTools = start.workbench[actorId] ?? [];
    // '설치'를 고를 때만 작업대를 펼친다 — 도크·행동 칸 높이를 줄여 걸음·후보 줄이 화면 안에 남게
    const showBench = this.pick.category === 'install';
    if (benchTools.length && showBench) {
      const bench = h('div', { class: 'ap-bench', 'data-focus': 'workbench' }, h('span', { class: 'ap-label' }, '작업대'));
      for (const sub of installSubs(L, start, actorId, legal)) {
        const toolId = sub.key.slice(5);
        const disabled = sub.count === 0 || !!req;
        const on = this.pick.category === 'install' && this.pick.sub === sub.key;
        const chip = h(
          'button',
          {
            class: `chip tool${on ? ' on' : ''}${disabled ? ' off' : ''}`,
            type: 'button',
            'data-tool': toolId,
            'data-testid': `tool-${toolId}`,
            'aria-pressed': on ? 'true' : 'false',
            'aria-label': `${sub.label} (${toolTypeLabel(L, toolId)})${disabled ? ' — 지금은 놓을 곳 없음' : ' — 탭 후 칸 선택, 또는 칸으로 끌기'}`,
            title: disabled ? (req ? reqMsg ?? '' : '손 닿는 곳에 놓을 자리가 없음') : '탭한 뒤 칸을 고르거나, 무대 뒤로 끌어다 놓기',
          },
          h('span', { class: 'ico' }, sub.icon),
          h('span', null, sub.label),
          h('small', null, toolTypeLabel(L, toolId)),
        );
        chip.addEventListener('click', (ev) => {
          if (this.drag?.active) return;
          if (disabled) {
            toast(req ? reqMsg ?? '' : `${sub.label}: 손 닿는 곳에 놓을 자리가 없음`);
            return;
          }
          this.pick = { ...emptyPick(), category: 'install', sub: sub.key };
          this.pending = null;
          this.canvasFocus = -1;
          if (this.kbdClick(ev)) this.focusIntent = 'afterSub';
          this.invalidate(true);
        });
        chip.addEventListener('pointerdown', (ev) => {
          if (disabled) return;
          this.beginDrag(ev, 'tool', toolId, actorId, false);
        });
        bench.appendChild(chip);
      }
      el.appendChild(bench);
    }

    // 하위 선택(걸음·바퀴·작동기)
    const cat = this.pick.category ?? (cats.move.length && !req ? 'move' : null);
    if (cat === 'move' && !req) {
      const g = h('div', { class: 'ap-sub' }, h('span', { class: 'ap-label' }, '걸음'));
      for (const gait of ['walk', 'run'] as const) {
        const n = cats.move.filter((m) => m.type === 'move' && m.gait === gait).length;
        const b = h(
          'button',
          { class: `chip${this.pick.gait === gait ? ' on' : ''}${n ? '' : ' off'}`, type: 'button', 'aria-pressed': this.pick.gait === gait ? 'true' : 'false', 'data-testid': `gait-${gait}` },
          gait === 'walk'
            ? this.isWide()
              ? '🚶 걷기 1칸(수그림)'
              : '🚶 걷기 1칸'
            : this.isWide()
              ? '🏃 달리기 1~2칸(곧게 섬)'
              : '🏃 달리기 2칸',
        );
        b.title = gait === 'walk' ? '허리를 굽혀 한 칸 걷기(몸이 낮음)' : '곧게 서서 1~2칸 달리기(머리가 드러나기 쉬움)';
        b.addEventListener('click', (ev) => {
          if (!n) return toast('그 걸음으로 갈 수 있는 칸이 없음');
          this.pick = { ...this.pick, category: 'move', gait };
          this.pending = null;
          if (this.kbdClick(ev)) this.focusIntent = 'afterSub';
          this.invalidate(true);
        });
        g.appendChild(b);
      }
      el.appendChild(g);
    }
    if (cat === 'adjust') {
      const subs = adjustSubs(L, legal);
      const g = h('div', { class: 'ap-sub' }, h('span', { class: 'ap-label' }, '대상'));
      for (const sub of subs) {
        const on = this.pick.sub === sub.key;
        const b = h(
          'button',
          { class: `chip${on ? ' on' : ''}`, type: 'button', 'aria-pressed': on ? 'true' : 'false', 'data-testid': `sub-${sub.key.replace(':', '-')}` },
          h('span', { class: 'ico' }, sub.icon),
          sub.label,
        );
        b.addEventListener('click', (ev) => {
          this.pick = { ...this.pick, category: 'adjust', sub: sub.key };
          this.pending = null;
          if (this.kbdClick(ev)) this.focusIntent = 'afterSub';
          this.invalidate(true);
        });
        g.appendChild(b);
      }
      el.appendChild(g);
    }

    // 후보 목록 (좁은 화면에서 무대 뒤 대상이 있으면 접어 두고 '목록' 버튼으로 연다)
    const visible = this.visibleNow(legal);
    const boardTargets = canvasTargets(L, legal, this.pick, visible).length;
    // 무대 뒤 탭만으로 하나를 고를 수 있을 때만 목록을 접는다(같은 대상을 공유하는 후보가 있으면 펼침)
    const keys = visible.map((a) => {
      const t = actionTargets(a)[0];
      return t ? targetKey(t) : null;
    });
    const uniqueOnBoard = keys.every((k) => k !== null) && new Set(keys).size === keys.length;
    const collapsible = !this.isWide() && boardTargets > 0 && visible.length > 0 && uniqueOnBoard && !this.pick.narrow;
    if (collapsible && !this.listOpen) {
      const tg = h(
        'button',
        { class: 'chip list-toggle', type: 'button', 'aria-expanded': 'false', 'data-testid': 'btn-list' },
        `☰ 목록 ${visible.length}`,
      );
      tg.addEventListener('click', (ev) => {
        this.listOpen = true;
        if (this.kbdClick(ev)) this.focusIntent = 'afterSub';
        this.invalidate(true);
      });
      // 같은 줄(걸음·대상·작업대)에 붙여 도크 높이를 아낀다
      const rowsHere = el.querySelectorAll('.ap-sub, .ap-bench');
      const lastRow = rowsHere[rowsHere.length - 1] as HTMLElement | undefined;
      if (lastRow) lastRow.appendChild(tg);
      else el.appendChild(h('div', { class: 'ap-sub' }, h('span', { class: 'ap-tip inline' }, '무대 뒤 파란 ＋ 를 탭'), tg));
    } else if (visible.length) {
      const list = h('div', { class: 'ap-cands', role: 'listbox', 'aria-label': '후보 행동' });
      visible.forEach((a, i) => {
        const isEntry = entry && JSON.stringify(entry) === JSON.stringify(a);
        const label = a.type === 'tune' ? `주기 ${a.period} · 위상 ${a.phase}` : candidateLabel(L, a);
        const b = h(
          'button',
          {
            class: `cand${isEntry ? ' on' : ''}${this.pending && JSON.stringify(this.pending) === JSON.stringify(a) ? ' pend' : ''}`,
            type: 'button',
            role: 'option',
            'aria-selected': isEntry ? 'true' : 'false',
            'data-testid': `cand-${i}`,
            title: describeAction(L, a),
          },
          label,
        );
        b.addEventListener('click', (ev) => {
          const kb = this.kbdClick(ev);
          const cat = this.pick.category;
          this.schedule(actorId, a, beat, true);
          // 키보드로 예약해 계획 박이 다음 박으로 넘어갔으면 그 박의 분류 버튼으로(같은 박이면 같은 후보 testid 로 되살림)
          if (kb && this.session.planBeat !== beat) this.focusIntent = 'afterCand';
          // 안내가 틀린 칸이라 거부해 고르던 분류가 풀렸으면(R-12.12) 같은 후보 번호는 이제 다른 행동이다 — 방금 쓴 분류 버튼으로
          else if (kb && cat && !this.pick.category) this.focusCat = cat;
        });
        b.addEventListener('focus', () => this.setPending(a));
        b.addEventListener('pointerenter', (ev) => {
          if ((ev as PointerEvent).pointerType === 'mouse') this.setPending(a);
        });
        b.addEventListener('pointerleave', (ev) => {
          if ((ev as PointerEvent).pointerType === 'mouse' && this.pending === a) this.setPending(null);
        });
        list.appendChild(b);
      });
      el.appendChild(list);
    } else if (cat === 'install' && !this.pick.sub) {
      el.appendChild(h('div', { class: 'ap-tip' }, '작업대 도구를 탭하거나 무대 뒤 칸으로 끌어다 놓으세요.'));
    } else if (cat === 'adjust' && !this.pick.sub) {
      el.appendChild(h('div', { class: 'ap-tip' }, '무대 뒤에서 강조된 바퀴·작동기를 탭하거나 위 대상을 고르세요.'));
    }

    // 미리보기 문구
    const g = this.ghost();
    if (g) el.appendChild(h('div', { class: `ap-preview${g.bad ? ' bad' : ''}`, 'data-testid': 'preview-line' }, `👁 ${g.label}: ${g.info}`));
  }

  /** STILL_BOUND 안내의 'N박 교대로': 그 배우·그 박의 '수동 연기' 분류를 열어 교대를 고르게 한다 */
  private goHandover(actorId: ActorId, beat: number): void {
    if (this.planningBlocked()) return;
    this.selectedActor = actorId;
    this.session.setPlanBeat(beat);
    this.pick = { ...emptyPick(), category: 'act' };
    this.pending = null;
    this.canvasFocus = -1;
    this.listOpen = true;
    this.showFlash(`${beat}박(● 필수 박): ‘교대’를 고르면 손을 떼고 그 뒤에 나갈 수 있어요`, 4500, 'info');
    this.invalidate(true);
  }

  /** 거부 사유 문구(STILL_BOUND 는 교대할 박을 함께 제안) */
  private rejectText(actorId: ActorId, r: { ok: boolean; reason?: RejectReason; message?: string }, beat: number): string {
    if (r.ok) return '';
    if (r.reason === 'STILL_BOUND') {
      const st = this.session.planStartState().actors[actorId];
      return '🔒 ' + stillBoundText(this.level, st?.boundRole ?? null, beat, this.session.cursor + 1).text;
    }
    return r.message ?? (r.reason ? rejectMessage(r.reason) : '할 수 없음');
  }

  private goals(): GoalItem[] {
    const key = this.session.version;
    if (this.goalsMemo && this.goalsMemo.v === key) return this.goalsMemo.items;
    let items: GoalItem[] = [];
    try {
      items = planGoals(this.level, this.session.struct);
    } catch {
      items = [];
    }
    this.goalsMemo = { v: key, items };
    return items;
  }

  /** 좁은 화면 도크: 남은 할 일 한 줄(탭하면 목표 카드) */
  private goalsRow(): HTMLElement {
    const items = this.goals();
    const done = items.filter((g) => g.done).length;
    const next = items.find((g) => g.bad) ?? items.find((g) => !g.done) ?? null;
    const b = h(
      'button',
      { class: `goals-row${next?.bad ? ' bad' : ''}`, type: 'button', 'data-testid': 'goals-row', 'aria-label': `할 일 ${done}/${items.length}. ${next ? next.text : '모두 계획됨'} — 눌러서 목표 보기` },
      h('span', { class: 'goals-count' }, `할 일 ${done}/${items.length}`),
      h('span', { class: 'goals-next' }, next ? `${next.bad ? '⚠ ' : '▸ '}${next.text}` : '✓ 모두 계획됨 — ‘재생’으로 확인하세요'),
      h('span', { class: 'goals-more', 'aria-hidden': 'true' }, '📋'),
    );
    b.addEventListener('click', () => this.openBriefing(false));
    return b;
  }

  private goalsList(): HTMLElement {
    const items = this.goals();
    return h(
      'ul',
      { class: 'goals-list', 'aria-label': '할 일', 'data-testid': 'goals-list' },
      items.map((g) =>
        h(
          'li',
          { class: g.done ? 'done' : g.bad ? 'bad' : 'todo' },
          h('span', { class: 'gmark', 'aria-hidden': 'true' }, g.done ? '✓' : g.bad ? '⚠' : '○'),
          h('span', null, g.text),
        ),
      ),
    );
  }

  private emptyReason(cat: ActionCategory, st: SimState, actorId: ActorId, beat: number): string {
    const a = st.actors[actorId];
    switch (cat) {
      case 'move':
        return '갈 수 있는 이웃 칸이 없음';
      case 'install':
        return (st.workbench[actorId] ?? []).length ? '손 닿는 곳에 놓을 자리가 없음' : '작업대가 비어 있음';
      case 'adjust':
        return '손 닿는 바퀴·작동기가 없음';
      case 'act': {
        if (!a?.boundRole) return rejectMessage('NOT_BOUND');
        const req = this.session.requiredConflict(actorId, beat);
        if (!req) return `${beat}박은 ${roleName(this.level, a.boundRole)} 필수 박이 아님`;
        return rejectMessage('NOT_AT_POST');
      }
      default:
        return '';
    }
  }

  private subFor(a: Action): string | null {
    switch (a.type) {
      case 'install':
      case 'attach':
        return `tool:${a.tool}`;
      case 'tune':
      case 'start':
      case 'stop':
        return `src:${a.wheel}`;
      case 'shift':
        return `act:${a.actuator}`;
      default:
        return null;
    }
  }

  // ───────────────────────────── 조작 ─────────────────────────────

  selectActor(id: string | null, toggle = false): void {
    if (id && !this.level.actors.some((a) => a.id === id)) return;
    if (toggle && id === this.selectedActor) id = null;
    this.selectedActor = id;
    this.pick = emptyPick();
    this.pending = null;
    this.canvasFocus = -1;
    this.listOpen = false;
    if (id && this.session.planBeat <= this.session.cursor) this.session.setPlanBeat(this.session.cursor + 1);
    this.invalidate(true);
    if (id && !this.drag?.active) this.ensureBackstageVisible();
  }

  setCategory(cat: ActionCategory): void {
    const legal = this.legalNow();
    let sub: string | null = null;
    if (cat === 'install' && this.selectedActor) {
      const subs = installSubs(this.level, this.session.planStartState(), this.selectedActor, legal).filter((s) => s.count > 0);
      if (subs.length === 1) sub = subs[0].key;
    }
    if (cat === 'adjust') {
      const subs = adjustSubs(this.level, legal);
      if (subs.length === 1) sub = subs[0].key;
    }
    this.pick = { ...emptyPick(), category: cat, sub, gait: this.pick.gait };
    this.pending = null;
    this.canvasFocus = -1;
    this.listOpen = false;
    this.invalidate(true);
  }

  setPlanBeat(n: number): void {
    this.session.setPlanBeat(n);
    this.pick = { ...emptyPick(), gait: this.pick.gait };
    this.pending = null;
    this.canvasFocus = -1;
    this.invalidate(true);
  }

  setPending(a: Action | null): void {
    this.pending = a;
    this.invalidate(false);
    // 미리보기 문구 갱신(가벼움)
    const line = this.elAction.querySelector('[data-testid="preview-line"]');
    const g = this.ghost();
    if (g) {
      if (line) {
        line.textContent = `👁 ${g.label}: ${g.info}`;
        line.classList.toggle('bad', g.bad);
      } else this.elAction.appendChild(h('div', { class: `ap-preview${g.bad ? ' bad' : ''}`, 'data-testid': 'preview-line' }, `👁 ${g.label}: ${g.info}`));
    }
  }

  /**
   * 계획 박에 배우 행동 예약 (null = 삭제).
   * advance: 사용자가 탭·끌기·목록·Enter 로 예약했으면 문제없을 때 계획 박을 다음 박으로 넘긴다
   * (같은 박에 두 번째 행동을 예약해 앞 행동을 덮어쓰는 실수를 막고, 1박→2박→3박 순서로 이어 계획하게).
   */
  schedule(actorId: ActorId, action: Action | null, beat = this.session.planBeat, advance = false): void {
    if (this.planningBlocked()) {
      toast(this.planningBlocked() ?? '');
      return;
    }
    const s = this.session;
    if (this.anim) {
      this.playToken++;
      this.anim = null;
    }
    const wasCursor = s.cursor;
    s.schedule(beat, actorId, action);
    const rewound = s.cursor < wasCursor;
    s.setPlanBeat(beat);
    this.pending = null;
    this.canvasFocus = -1;
    this.listOpen = false;
    if (action) {
      const issues = s.issuesAt(beat, actorId);
      const name = this.level.actors.find((a) => a.id === actorId)?.name ?? '';
      const desc = `${beat}박 ${name}: ${describeAction(this.level, action)}`;
      if (issues.length) toast(`⚠ ${issues[0].message}`);
      else if (advance && beat < s.total && !s.lockedAt(beat + 1)) {
        s.setPlanBeat(beat + 1);
        this.pick = { ...emptyPick(), gait: this.pick.gait };
        this.showFlash(`✓ ${desc} → 이제 ${beat + 1}박`);
        if (rewound) toast(`${beat}박을 고쳐 ${s.cursor}박으로 되감았습니다`);
        this.ensureBackstageVisible();
      } else {
        this.showFlash(`✓ ${desc}`);
        if (rewound) toast(`${beat}박을 고쳐 ${s.cursor}박으로 되감았습니다`);
        this.pick = { ...this.pick, narrow: null };
      }
      if (this.tutorial && !this.tutorial.onPlanned(action)) {
        // 안내가 정한 칸이 아님(R-12.12): 같은 박을 다시 고치도록 계획 박을 되돌리고 안내 말풍선의 ✕ 문구를 보게 한다
        s.setPlanBeat(beat);
        this.pick = { ...emptyPick(), gait: this.pick.gait };
        this.showFlash(`✕ ${beat}박 ${name}: 안내한 칸이 아니에요 — 같은 박을 다시 예약하세요`, 4500, 'info');
      }
    } else toast(`${beat}박 예약 삭제${rewound ? ` — ${s.cursor}박으로 되감았습니다` : ''}`);
    this.invalidate(true);
  }

  private showFlash(text: string, ms = 3200, kind: 'ok' | 'info' = 'ok', lockJump = false): void {
    this.flash = { text, until: performance.now() + ms, kind, lockJump };
    hideToast();
    announce(text);
    window.clearTimeout(this.flashTimer);
    this.flashTimer = window.setTimeout(() => {
      this.flash = null;
      this.invalidate(true);
    }, ms);
  }

  setGuides(on: boolean): void {
    this.guides = on;
    this.host.store.setSettings({ showGuides: on });
    this.invalidate(true);
  }

  setSpeed(sp: number): void {
    this.speed = sp;
    this.host.store.setSettings({ speed: sp });
    this.invalidate(true);
  }

  private delay(ms: number, token: number): Promise<boolean> {
    return new Promise((res) => window.setTimeout(() => res(token === this.playToken && !this.disposed), ms));
  }

  /** 좁은 화면: 박을 진행·재생할 때 관객 스크린이 위로 밀려나 있으면 보이게 스크롤(무대 뒤를 보려고 내렸던 경우) */
  private ensureScreenVisible(): void {
    if (this.mode !== 'narrow') return;
    const r = this.screenCanvas.getBoundingClientRect();
    if (r.top < 0) window.scrollBy({ top: r.top - 8, behavior: this.reduceMotion ? 'auto' : 'smooth' });
  }

  /**
   * 안내 보류(7단계 E3-8): 안내가 켜져 있고 지금 단계가 '다음'(tap)·직접 예약(planned)이면 그 단계.
   * 사용자의 박 진행(‘▶ 한 박’·N·Space·‘재생’·P)만 막는다 — 검수 훅(__game.step·play)은 step()/play() 를 바로 불러 막히지 않는다.
   */
  private tutorialHold(): TutorialRunner['step'] {
    const t = this.tutorial;
    return t && tutorialHoldsBeat(t.active, t.step) ? t.step : null;
  }

  /** 보류 중이면 안내 힌트에 이유를 띄우고 true */
  private holdNotice(): boolean {
    const st = this.tutorialHold();
    const t = this.tutorial;
    if (!st || !t) return false;
    const cell = st.until.kind === 'planned' && st.until.cell ? cellLabel(this.level, st.until.cell) : undefined;
    t.hold(tutorialHoldText(st, { tapLabel: t.tapLabel(), cellName: cell }));
    return true;
  }

  /** 사용자의 '한 박'(버튼·N·Space): 안내 보류 중이면 진행하지 않고 이유를 알린다 */
  userStep(): void {
    if (this.holdNotice()) return;
    this.step();
  }

  /** 사용자의 '재생'(버튼·P·‘계속 보기’): 안내 보류 중이면 재생하지 않고 이유를 알린다. 재생 중에도 박마다 보류를 본다(G8-1) */
  userPlay(): void {
    if (this.holdNotice()) return;
    this.play(true);
  }

  /** 한 박 진행(같은 stepBeat 캐시). 애니메이션은 표시만 */
  step(): BeatReport | null {
    if (this.loading) return null;
    if (this.playing) return null;
    // 클릭(박 진행 시작) 시각 — 실패 패널 계측(diagStats.shellMs·fillMs)의 기준. 표시·검수용으로만 잼(진단 입력 아님)
    const t0 = performance.now();
    this.inspect = null;
    this.ensureScreenVisible();
    const rep = this.session.step();
    if (!rep) return null;
    this.afterBeat(rep, false, t0);
    if (!this.reduceMotion) void this.animateBeat(this.session.cursor, ++this.playToken, 70);
    return rep;
  }

  private async animateBeat(beat: number, token: number, ms: number): Promise<boolean> {
    for (const q of [0, 1, 2, 3] as Subpose[]) {
      if (token !== this.playToken) return false;
      this.anim = { beat, q };
      this.invalidate(q === 0);
      if (!(await this.delay(ms, token))) {
        if (token === this.playToken) this.anim = null;
        return false;
      }
    }
    if (token === this.playToken) {
      this.anim = null;
      this.invalidate(true);
    }
    return true;
  }

  rewind(): void {
    if (this.loading) return;
    this.pause();
    this.anim = null;
    this.inspect = null;
    // 실패 원인 패널은 여기서 닫지 않는다 — 되감아 커서가 실패 박 아래로 가면 세션 알림(checkStalePanel)이 닫고 알린다(G8-3)
    if (!this.openFailShown()) this.closeOverlay();
    this.session.rewind();
    this.resultShown = false;
    this.failPanelBeat = null;
    this.invalidate(true);
  }

  /** 연속 재생. user = 사용자가 시작함(userPlay) — 박마다 안내 보류를 보고 멈춘다(G8-1). 검수 훅(__game.play)은 user=false */
  play(user = false): void {
    if (this.playing || this.loading) return;
    if (this.session.cursor >= this.session.total) return;
    this.userRun = user;
    this.playing = true;
    this.inspect = null;
    this.closeOverlay();
    this.pending = null;
    this.ensureScreenVisible();
    const token = ++this.playToken;
    this.invalidate(true);
    void this.playLoop(token);
  }

  pause(): void {
    if (!this.playing && !this.anim) return;
    const wasPlaying = this.playing;
    this.playing = false;
    this.playToken++;
    this.anim = null;
    // 재생을 멈추면 지금 박을 한 번 알린다(재생 중에는 사건 박만 알렸으므로)
    const rep = wasPlaying && this.session.cursor > 0 ? this.session.report(this.session.cursor) : undefined;
    if (rep && this.spokenBeat !== rep.beat) {
      this.spokenBeat = rep.beat;
      announce(`멈춤 · ${beatAnnouncement(this.level, rep, (f) => failLabel(this.level, f.reason))}`);
    }
    this.invalidate(true);
  }

  private async playLoop(token: number): Promise<void> {
    const s = this.session;
    while (token === this.playToken && this.playing && s.cursor < s.total) {
      const n = s.cursor + 1;
      s.ensure(n);
      const sub = this.reduceMotion ? 0 : SUB_MS / this.speed;
      if (sub > 0) {
        const ok = await this.animateBeat(n, token, sub);
        if (!ok) return;
      } else if (!(await this.delay((SUB_MS * 4) / this.speed, token))) return;
      if (token !== this.playToken) return;
      const t0 = performance.now();
      const rep = s.step();
      if (!rep) break;
      if (this.afterBeat(rep, true, t0)) return;
      // 박 진행 단계(3/7·6/7)에서 시작한 재생이 다음 '다음'·직접 예약 단계로 넘어갔으면 멈추고 보류 힌트(G8-1)
      if (token === this.playToken && holdStopsPlay(this.userRun, !!this.tutorial?.active, this.tutorial?.step)) {
        this.pause();
        this.holdNotice();
        return;
      }
    }
    if (token === this.playToken) {
      this.playing = false;
      this.anim = null;
      this.invalidate(true);
    }
  }

  /**
   * 박 진행 알림(O-18): 화면의 하나뿐인 polite 영역(#sr-live)으로 '3박 20:53:30 — ✓ 문제 없음 · 의심 0/100'.
   * 연속 재생 중에는 오차·노출·실패가 난 박만 알린다(박마다 읽으면 겹쳐 쌓임). 멈추면 pause 가 지금 박을 한 번 알린다.
   */
  private announceBeat(rep: BeatReport, playing: boolean): void {
    if (playing && !rep.failures.length && !rep.errorAdded && !rep.exposureAdded) return;
    if (this.spokenBeat === rep.beat && !playing) return;
    this.spokenBeat = rep.beat;
    announce(beatAnnouncement(this.level, rep, (f) => failLabel(this.level, f.reason)));
  }

  /** 박 끝 처리: 실패면 멈춤·원인 패널, 끝이면 결과. 멈췄으면 true. t0 = 그 박 진행을 시작한 시각(실패 패널 계측) */
  private afterBeat(rep: BeatReport, playing: boolean, t0?: number): boolean {
    if (this.host.store.extras.sound) click(rep.failures.length ? 'fail' : rep.errorAdded || rep.exposureAdded ? 'accent' : 'beat');
    this.announceBeat(rep, playing);
    this.tutorial?.onBeat(this.session.cursor);
    const fresh = rep.failures.filter((f) => !this.failAck.has(failAckKey(f)));
    if (fresh.length) {
      if (playing) {
        this.playing = false;
        this.playToken++;
        this.anim = null;
      }
      this.showFailure(rep.beat, t0);
      return true;
    }
    if (resultDue(this.session.cursor, this.session.total, this.resultShown)) {
      if (playing) {
        this.playing = false;
        this.playToken++;
        this.anim = null;
      }
      this.showResult();
      return true;
    }
    this.invalidate(true);
    return false;
  }

  // ───────────────────────────── 무대 뒤 입력 ─────────────────────────────

  private canvasXY(ev: { clientX: number; clientY: number }): { x: number; y: number; inside: boolean } {
    const r = this.bsCanvas.getBoundingClientRect();
    const x = ev.clientX - r.left;
    const y = ev.clientY - r.top;
    return { x, y, inside: x >= 0 && y >= 0 && x <= r.width && y <= r.height };
  }

  private bindCanvas(): void {
    const c = this.bsCanvas;
    c.addEventListener('pointerdown', (ev) => {
      if (this.loading) return;
      const { x, y } = this.canvasXY(ev);
      const L = this.layout;
      if (!L) return;
      const st = this.viewState().state;
      const hits = hitTest(L, st, x, y);
      const first = hits[0];
      if (!this.planningBlocked() && first && (first.kind === 'actor' || first.kind === 'actuator')) {
        const id = first.kind === 'actor' ? first.actorId : first.toolId;
        this.beginDrag(ev, first.kind, id, first.kind === 'actor' ? first.actorId : null, true);
      } else {
        // 끌 수 없는 곳: 탭으로만 처리
        this.beginDrag(ev, 'none', '', null, true);
      }
    });
    c.addEventListener('keydown', (ev) => this.onCanvasKey(ev));
    c.addEventListener('blur', () => {
      if (this.canvasFocus >= 0) {
        this.canvasFocus = -1;
        this.invalidate(false);
      }
    });
  }

  private beginDrag(ev: PointerEvent, kind: DragState['kind'], id: string, owner: ActorId | null, fromCanvas: boolean): void {
    this.drag = { kind, id, owner, x0: ev.clientX, y0: ev.clientY, active: false, pointerId: ev.pointerId, ghost: null, over: null, action: null, reason: null, fromCanvas };
    const move = (e: PointerEvent) => this.onDragMove(e);
    const up = (e: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      this.onDragEnd(e, false);
    };
    const cancel = (e: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      this.onDragEnd(e, true);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    if (!fromCanvas) ev.preventDefault();
  }

  private onDragMove(ev: PointerEvent): void {
    const d = this.drag;
    if (!d || ev.pointerId !== d.pointerId) return;
    if (!d.active) {
      if (d.kind === 'none') return;
      if (Math.hypot(ev.clientX - d.x0, ev.clientY - d.y0) < 9) return;
      d.active = true;
      const label =
        d.kind === 'tool'
          ? `${toolIcon(this.level, d.id)} ${this.level.tools.find((t) => t.id === d.id)?.name ?? d.id}`
          : d.kind === 'actor'
            ? `${this.level.actors.find((a) => a.id === d.id)?.glyph ?? ''} 이동`
            : `${this.level.tools.find((t) => t.id === d.id)?.name ?? d.id} 옮기기`;
      d.ghost = h('div', { class: 'drag-ghost', 'aria-hidden': 'true' }, label);
      document.body.appendChild(d.ghost);
      if (d.kind === 'actor' && d.id !== this.selectedActor) this.selectActor(d.id);
      this.dragValid = this.dragTargets(d);
    }
    if (d.ghost) {
      d.ghost.style.left = `${ev.clientX}px`;
      d.ghost.style.top = `${ev.clientY}px`;
    }
    const { x, y, inside } = this.canvasXY(ev);
    const L = this.layout;
    let over: Target | null = null;
    if (inside && L) {
      const st = this.viewState().state;
      // 놓을 수 있는 대상 중 가까운 곳으로 스냅(칸이 작은 휴대폰에서 손가락이 조금 빗나가도 된다).
      // 단 손가락이 분명히 가리킨 다른 대상(출구·배우·장치 아이콘, 후보 아닌 칸 안쪽)은 스냅하지 않고 그 대상으로 둔다(F4)
      const res = resolvePointer(L, st, x, y, this.dragValid, Math.max(24, L.cellSize * 0.7));
      if (res && !res.ok && res.target.kind === 'actor') {
        // 끄는 배우 자신 위 = 제자리(놓으면 취소), 다른 배우 위 = 그 배우의 칸(겹침 사유)
        const t = res.target;
        const c = t.actorId === d.id ? null : st.actors[t.actorId]?.cell ?? null;
        over = c ? { kind: 'cell', cell: c } : null;
      } else if (res && !res.ok && d.kind === 'actuator' && res.target.kind === 'actuator' && res.target.toolId === d.id) {
        over = null; // 끄는 장치 자신 위 = 제자리(놓으면 취소)
      } else if (res && !res.ok && d.kind === 'actor' && res.target.kind === 'cell' && sameTarget(res.target, { kind: 'cell', cell: st.actors[d.id]?.cell ?? { r: -1, c: -1 } })) {
        over = null; // 끄는 배우가 서 있는 칸 = 제자리
      } else if (res) over = res.target;
      else if (d.kind === 'tool' && this.toolType(d.id) !== 'actuator') {
        over = hitTest(L, st, x, y).find((t) => t.kind === 'actuator' || t.kind === 'source') ?? null;
      } else over = dropTarget(L, x, y);
    }
    if (!sameTarget(over, d.over)) {
      d.over = over;
      const res = over ? this.dropAction(d, over) : null;
      d.action = res && 'action' in res ? res : null;
      d.reason = res && 'reason' in res ? res.reason : null;
      if (d.ghost) d.ghost.classList.toggle('bad', !!over && !d.action);
      this.invalidate(false);
    }
  }

  private onDragEnd(ev: PointerEvent, cancelled: boolean): void {
    const d = this.drag;
    this.drag = null;
    d?.ghost?.remove();
    if (!d) return;
    if (!d.active) {
      // 탭
      if (!cancelled && d.fromCanvas) this.onCanvasTap(ev);
      this.invalidate(false);
      return;
    }
    if (cancelled) {
      this.invalidate(true);
      return;
    }
    if (d.action) {
      const { actorId, action } = d.action;
      const beat = this.session.planBeat;
      // RV4(독립 검수 D6): 끌어 놓아 예약해도 탭 경로(장치 탭 → 손 닿는 배우 선택 → 칸 탭)처럼 그 행동을 맡은 배우를 고른 채로 둔다 —
      // 다음 안내('막내를 고른 채 ‘설치’…')가 가리키는 행동 바 조작이 화면에 남게. 배우를 끌면 이미 그 배우(onDragMove), 작업대 도구는 고른 배우의 것
      if (this.selectedActor !== actorId && !this.planningBlocked()) this.selectActor(actorId);
      this.schedule(actorId, action, beat, true);
    } else if (d.over) toast(`놓을 수 없음: ${d.reason ?? '할 수 없는 행동'}`, d.reason?.startsWith('🔒') ? 4200 : undefined);
    this.invalidate(true);
  }

  /** 드래그로 놓을 수 있는 대상(지금 계획 박 기준) */
  private dragTargets(d: DragState): Target[] {
    const s = this.session;
    const beat = s.planBeat;
    if (this.planningBlocked()) return [];
    const out: Target[] = [];
    const push = (t: Target | undefined) => {
      if (t && !hasTarget(out, t)) out.push(t);
    };
    if (d.kind === 'actor') {
      for (const a of s.legal(d.id, beat)) if (a.type === 'move') push(actionTargets(a)[0]);
    } else if (d.kind === 'tool') {
      const owner = d.owner ?? this.selectedActor;
      if (owner)
        for (const a of s.legal(owner, beat))
          if ((a.type === 'install' || a.type === 'attach') && a.tool === d.id) for (const t of actionTargets(a)) push(t);
    } else if (d.kind === 'actuator') {
      for (const actor of this.level.actors)
        for (const a of s.legal(actor.id, beat)) if (a.type === 'shift' && a.actuator === d.id) push({ kind: 'cell', cell: a.cell });
    }
    return out;
  }

  private toolType(toolId: ToolId): string | null {
    return this.level.tools.find((t) => t.id === toolId)?.type ?? null;
  }

  /** 드래그 결과 행동(또는 거부 사유) */
  private dropAction(d: DragState, over: Target): { actorId: ActorId; action: Action } | { reason: string } {
    const s = this.session;
    const L = this.level;
    const beat = s.planBeat;
    const start = s.planStartState();
    const why = (actorId: ActorId, a: Action): string => {
      try {
        const r = validateAction(L, start, actorId, a, beat);
        return r.ok ? '다른 배우와 겹침' : this.rejectText(actorId, r, beat);
      } catch {
        return '할 수 없음';
      }
    };
    if (d.kind === 'none') return { reason: '' };
    if (d.kind === 'actor') {
      const legal = s.legal(d.id, beat);
      const moves = legal.filter((a) => a.type === 'move' && actionTargets(a).some((t) => sameTarget(t, over)));
      const walk = moves.find((m) => m.type === 'move' && m.gait === (this.pick.gait ?? 'walk')) ?? moves[0];
      if (walk) return { actorId: d.id, action: walk };
      const probe: Action =
        over.kind === 'exit' ? { type: 'move', path: [{ exit: over.exitId }], gait: 'walk' } : over.kind === 'cell' ? { type: 'move', path: [over.cell], gait: 'walk' } : { type: 'wait' };
      return { reason: why(d.id, probe) };
    }
    if (d.kind === 'tool') {
      const owner = d.owner ?? this.selectedActor;
      if (!owner) return { reason: '배우를 먼저 고르세요' };
      const legal = s.legal(owner, beat);
      const m = legal.filter((a) => (a.type === 'install' || a.type === 'attach') && a.tool === d.id && actionTargets(a).some((t) => sameTarget(t, over)));
      if (m.length === 1) return { actorId: owner, action: m[0] };
      if (m.length > 1) return { actorId: owner, action: m[0] };
      if (over.kind === 'cell') return { reason: why(owner, { type: 'install', tool: d.id, cell: over.cell }) };
      return { reason: this.session.requiredConflict(owner, beat) ? rejectMessage('REQUIRED_BEAT_CONFLICT') : '여기에는 연결할 수 없음' };
    }
    // 작동기 옮기기: 선택한 배우 → 다른 배우 순
    const order = [this.selectedActor, ...L.actors.map((a) => a.id)].filter((x, i, arr): x is string => !!x && arr.indexOf(x) === i);
    if (over.kind !== 'cell') return { reason: '작동기는 칸으로만 옮길 수 있음' };
    for (const actorId of order) {
      const legal = s.legal(actorId, beat);
      const m = legal.find((a) => a.type === 'shift' && a.actuator === d.id && sameTarget({ kind: 'cell', cell: a.cell }, over));
      if (m) return { actorId, action: m };
    }
    return { reason: this.selectedActor ? why(this.selectedActor, { type: 'shift', actuator: d.id, cell: over.cell }) : '손 닿는 배우가 없음' };
  }

  private onCanvasTap(ev: { clientX: number; clientY: number }): void {
    const L = this.layout;
    if (!L || this.loading) return;
    const { x, y } = this.canvasXY(ev);
    const st = this.viewState().state;
    const hits = hitTest(L, st, x, y);
    const cellUnder = L.cellAtPoint(x, y, 4);
    if (cellUnder) this.detailCell = cellUnder;
    const icon = hits.find((t) => t.kind !== 'cell') ?? null;
    const blocked = this.planningBlocked();
    /** 손가락이 분명히 가리킨, 후보가 아닌 대상(출구·칸 안쪽) — 스냅하지 않고 그 대상의 불가 사유를 알린다(F4) */
    let refused: Target | null = null;
    if (!blocked && this.selectedActor) {
      const legal = this.legalNow();
      const visible = this.visibleNow(legal);
      const cands = canvasTargets(this.level, legal, this.pick, visible);
      // 1) 아이콘(장치·바퀴·출구)을 직접 탭: 후보면 그 후보, 아니면 그 장치를 조정 대상으로
      if (icon && icon.kind !== 'actor') {
        if (hasTarget(cands, icon) && this.chooseTarget(icon, visible, legal)) return;
        if ((icon.kind === 'source' || icon.kind === 'actuator') && this.pickAdjustTarget(icon)) return;
      }
      // 2) 다른 배우를 탭 → 그 배우 선택(자기 자신이면 선택 해제)
      if (icon && icon.kind === 'actor') {
        const onCand = cellUnder && hasTarget(cands, { kind: 'cell', cell: cellUnder });
        if (!onCand) {
          this.selectActor(icon.actorId, true);
          return;
        }
      }
      // 3) 가장 가까운 후보로 스냅(칸이 작아 빗나가도). 단 손가락 아래 출구·칸이 후보가 아니면 엉뚱한 후보로 바꾸지 않는다
      const snap = resolvePointer(L, st, x, y, cands);
      if (snap && !snap.ok) {
        if (snap.target.kind === 'actor') {
          this.selectActor(snap.target.actorId, true);
          return;
        }
        if ((snap.target.kind === 'source' || snap.target.kind === 'actuator') && this.pickAdjustTarget(snap.target)) return;
        refused = snap.target;
      } else if (snap) {
        if (snap.ambiguous.length && snap.d > 0) {
          this.listOpen = true;
          toast('가까운 후보가 여럿 — 조금 더 정확히 탭하거나 아래 목록에서 고르세요');
          this.invalidate(true);
          return;
        }
        if (this.chooseTarget(snap.target, visible, legal)) return;
      }
    } else if (!blocked && icon && (icon.kind === 'source' || icon.kind === 'actuator')) {
      // 배우를 고르지 않고 장치·바퀴를 탭 → 손이 닿는 배우를 골라 그 장치를 조정
      if (this.pickAdjustTarget(icon)) return;
    }
    // 배우 선택
    const actorHit = refused ? undefined : hits.find((t) => t.kind === 'actor');
    if (actorHit && actorHit.kind === 'actor') {
      this.selectActor(actorHit.actorId, true);
      return;
    }
    if (!this.selectedActor && cellUnder) {
      // 배우 칸의 빈 곳을 탭해도 그 배우를 고른다
      const who = this.level.actors.find((a) => {
        const c = st.actors[a.id]?.cell;
        return c && c.r === cellUnder.r && c.c === cellUnder.c;
      });
      if (who && !blocked) {
        this.selectActor(who.id);
        return;
      }
    }
    if (blocked) {
      toast(blocked);
      this.invalidate(false);
      return;
    }
    if (!hits.length && !cellUnder) {
      if (this.selectedActor) this.selectActor(null);
      return;
    }
    // 불가 사유 설명
    if (this.selectedActor) {
      const cellHit = refused && (refused.kind === 'cell' || refused.kind === 'exit') ? refused : hits.find((t) => t.kind === 'cell' || t.kind === 'exit');
      const start = this.session.planStartState();
      const probe = (a: Action, prefix: string) => {
        try {
          const r = validateAction(this.level, start, this.selectedActor!, a, this.session.planBeat);
          if (!r.ok) toast(`${prefix}: ${this.rejectText(this.selectedActor!, r, this.session.planBeat)}`, r.reason === 'STILL_BOUND' ? 4200 : undefined);
          else if (refused) toast(`${prefix}: 지금 고른 행동 종류·걸음의 후보가 아님 — 아래 목록에서 고르세요`);
        } catch {
          /* 무시 */
        }
      };
      if (cellHit && cellHit.kind === 'exit' && this.pick.category !== null && this.pick.category !== 'move') {
        const ex = this.level.exits.find((e) => e.id === cellHit.exitId);
        toast(`${ex?.name ?? '출구'}: 배우가 걸어 나갈 때만 쓰는 곳 — 행동 종류를 ‘이동’으로 바꾸세요`);
      } else if (cellHit && (this.pick.category === null || this.pick.category === 'move')) {
        probe(
          cellHit.kind === 'exit' ? { type: 'move', path: [{ exit: cellHit.exitId }], gait: 'walk' } : { type: 'move', path: [(cellHit as { cell: CellRef }).cell], gait: 'walk' },
          '갈 수 없음',
        );
      } else if (cellHit && cellHit.kind === 'cell' && this.pick.category === 'install' && this.pick.sub) {
        probe({ type: 'install', tool: this.pick.sub.slice(5), cell: cellHit.cell }, '놓을 수 없음');
      } else if (cellHit && cellHit.kind === 'cell' && this.pick.sub?.startsWith('act:')) {
        probe({ type: 'shift', actuator: this.pick.sub.slice(4), cell: cellHit.cell }, '옮길 수 없음');
      }
    }
    this.invalidate(false);
  }

  /** 후보 대상 하나를 고름: 후보가 하나면 예약, 여럿이면 목록을 좁혀 연다 */
  private chooseTarget(t: Target, visible: Action[], legal: Action[]): boolean {
    if (!this.selectedActor) return false;
    const m = matchTarget(visible, t);
    if (m.length === 1 || (m.length > 1 && m.every((a) => JSON.stringify(a) === JSON.stringify(m[0])))) {
      this.schedule(this.selectedActor, m[0], this.session.planBeat, true);
      return true;
    }
    if (m.length > 1) {
      this.pick = { ...this.pick, narrow: t };
      this.pending = null;
      this.listOpen = true;
      if (this.pick.category !== 'adjust') toast('후보가 여러 개 — 아래 목록에서 고르세요');
      this.invalidate(true);
      return true;
    }
    if ((t.kind === 'source' || t.kind === 'actuator') && adjustSubs(this.level, legal).length) return this.pickAdjustTarget(t);
    return false;
  }

  /**
   * 장치·바퀴를 조정 대상으로 고른다(옮기기·주기·위상·가동). 고른 배우의 손이 안 닿으면
   * 이번 계획 박에 손이 닿는 다른 배우를 대신 고른다. 성공하면 true.
   */
  private pickAdjustTarget(t: Target): boolean {
    if (t.kind !== 'source' && t.kind !== 'actuator') return false;
    const key = t.kind === 'source' ? `src:${t.id}` : `act:${t.toolId}`;
    const beat = this.session.planBeat;
    const order = [this.selectedActor, ...this.level.actors.map((a) => a.id)].filter(
      (x, i, arr): x is string => !!x && arr.indexOf(x) === i,
    );
    const name =
      t.kind === 'source'
        ? this.level.wheels.find((w) => w.id === t.id)?.name ?? this.level.cues.find((c) => c.id === t.id)?.name ?? t.id
        : this.level.tools.find((x) => x.id === t.toolId)?.name ?? t.toolId;
    for (const actorId of order) {
      const legal = this.session.legal(actorId, beat);
      const sub = adjustSubs(this.level, legal).find((x) => x.key === key);
      if (!sub) continue;
      if (actorId !== this.selectedActor) {
        this.selectActor(actorId);
      }
      this.pick = { ...emptyPick(), category: 'adjust', sub: key, gait: this.pick.gait };
      this.pending = null;
      this.canvasFocus = -1;
      this.listOpen = t.kind === 'source';
      this.showFlash(
        t.kind === 'actuator' ? `${name} 옮기기 — 파란 ＋ 칸을 탭하거나 끌어 놓기` : `${name} — 아래 목록에서 주기·위상 또는 가동`,
        4000,
        'info',
      );
      this.invalidate(true);
      return true;
    }
    if (t.kind === 'source' && this.level.cues.some((c) => c.id === t.id)) {
      toast(`${name}: 래치를 작업대에서 골라 연결합니다(설치 → 인사 래치)`);
      return true;
    }
    const sel = this.selectedActor ? this.level.actors.find((a) => a.id === this.selectedActor)?.name : null;
    toast(`${name}: ${beat}박에 ${sel ? sel + '의' : '배우'} 손이 닿지 않거나(1칸 안) 지금 바꿀 수 없음`);
    return true;
  }

  private onCanvasKey(ev: KeyboardEvent): void {
    const legal = this.legalNow();
    const visible = this.visibleNow(legal);
    const cands = this.selectedActor ? canvasTargets(this.level, legal, this.pick, visible) : [];
    const k = ev.key;
    // 후보 이동은 화살표만 — Tab 은 다음 영역으로 넘어간다(5단계: 후보 수만큼 Tab 이 갇혀 행동 바까지 멀었음)
    if ((k === 'ArrowRight' || k === 'ArrowDown') && cands.length) {
      ev.preventDefault();
      ev.stopPropagation();
      this.canvasFocus = (this.canvasFocus + 1) % cands.length;
      this.focusPendingFromCanvas(cands, visible);
    } else if ((k === 'ArrowLeft' || k === 'ArrowUp') && cands.length) {
      ev.preventDefault();
      ev.stopPropagation();
      this.canvasFocus = (this.canvasFocus - 1 + cands.length) % cands.length;
      this.focusPendingFromCanvas(cands, visible);
    } else if (k === 'Enter' && this.canvasFocus >= 0 && cands[this.canvasFocus]) {
      ev.preventDefault();
      ev.stopPropagation();
      const t = cands[this.canvasFocus];
      const m = matchTarget(visible, t);
      if (m.length && this.selectedActor) this.schedule(this.selectedActor, m[0], this.session.planBeat, true);
      else if (t.kind === 'source' || t.kind === 'actuator') {
        this.pick = { ...emptyPick(), category: 'adjust', sub: t.kind === 'source' ? `src:${t.id}` : `act:${t.toolId}` };
        this.canvasFocus = -1;
        this.invalidate(true);
      }
    }
  }

  private focusPendingFromCanvas(cands: Target[], visible: Action[]): void {
    const t = cands[this.canvasFocus];
    const m = t ? matchTarget(visible, t) : [];
    this.setPending(m[0] ?? null);
    this.invalidate(false);
  }

  private onKey(e: KeyboardEvent): void {
    if (this.disposed) return;
    // 모달 겹침 창(aria-modal=true — 소개·메뉴·결과·복원·내보내기): Tab 은 창 안에서만 돈다(글 입력 칸 포함).
    // 비모달 실패 원인 패널은 가두지 않는다 — Tab 이 패널 밖(뒤 화면)으로 나갈 수 있음(7단계 E3-2)
    if (e.key === 'Tab' && this.modalOpen() && !e.ctrlKey && !e.metaKey && !e.altKey) {
      this.trapTab(e);
      return;
    }
    if (isTextInput(document.activeElement) && !(e.key === 'Escape' && this.elOverlay.firstChild)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key;
    // 진행 버튼(한 박·재생·되감기) 위 Enter 자동 반복도 한 번만(E3-1) — 표준 버튼은 Enter 를 누르고 있으면 click 이 되풀이된다
    if (k === 'Enter' && e.repeat) {
      const ae = document.activeElement;
      if (ae === this.btnStep || ae === this.btnPlay || ae === this.btnRewind) {
        e.preventDefault();
        return;
      }
    }
    // 줄을 채우는 동안 초점이 실패 패널 자체(alertdialog — 조작 요소 아님)면 Space 는 아무것도 하지 않는다(10단계 J7):
    // 패널 안 스크롤(첫 고칠 것이 스크롤 밖으로 밀림)도 한 박도 아님. 채우면 초점이 첫 버튼으로 가 Space = 그 버튼(9단계와 같음)
    if ((k === ' ' || k === 'Spacebar') && this.diagFill && document.activeElement === this.diagFill.card) {
      e.preventDefault();
      return;
    }
    // 겹침 창이 떠 있으면 단축키를 막는다(Esc = 닫기만). 비모달 실패 원인 패널이면 Backspace(되감기)도 받는다 —
    // 되감아 커서가 실패 박 아래로 가면 낡은 패널이 닫힌다(G8-3, a11y.ts overlayKeyAllowed)
    if (this.elOverlay.firstChild && !overlayKeyAllowed(k, this.modalOpen() || !this.openFailShown())) return;
    if (document.activeElement === this.bsCanvas && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', 'Tab'].includes(k)) return;
    // 자동 반복(e.repeat)은 기본 동작만 막고 무시한다 — 키를 누르고 있어도 박이 연달아 넘어가거나 배우 선택이 깜빡이지 않게(E3-1)
    const rep = repeatBlocked(k, e.code, e.repeat);
    if (/^[1-9]$/.test(k)) {
      const a = this.level.actors[Number(k) - 1];
      if (a) {
        e.preventDefault();
        if (rep) return;
        this.selectActor(a.id, true);
        // 숫자 키 선택·해제는 초점이 움직이지 않으므로 알림으로 알린다(E3-4): '막내 선택 — 3박' / '배우 선택 해제'
        announce(actorSelectText(this.selectedActor ? a.name : null, this.session.planBeat));
      }
      return;
    }
    const sc = shortcutOf(k, e.code);
    // N(ㅜ) = 한 박: 초점 위치와 무관하게 늘(창이 없고 글 입력 칸이 아닐 때 — 위에서 걸렀음)
    if (sc === 'step') {
      e.preventDefault();
      if (!rep) this.userStep();
      return;
    }
    // Space: 초점이 조작 요소(버튼·링크·후보·타임라인 칸 …)면 그 요소를 누르는 표준 동작, 조작 요소 밖(본문·캔버스·'한 박')일 때만 한 박(O-13)
    if (k === ' ' || k === 'Spacebar') {
      const ae = document.activeElement as HTMLElement | null;
      if (!spaceSteps(ae === document.body || ae === document.documentElement ? null : ae, this.btnStep)) return;
      e.preventDefault();
      if (!rep) this.userStep();
      return;
    }
    if (sc === 'play') {
      e.preventDefault();
      if (rep) return;
      if (this.playing) this.pause();
      else this.userPlay();
      return;
    }
    if (k === 'Backspace') {
      e.preventDefault();
      if (!rep) this.rewind();
      return;
    }
    if (k === 'Escape') {
      if (this.elOverlay.firstChild) {
        e.preventDefault();
        this.dismissOverlay();
        return;
      }
      if (this.inspect) {
        this.inspect = null;
      } else if (this.pending || this.pick.sub || this.pick.category) {
        this.pick = { ...emptyPick(), gait: this.pick.gait };
        this.pending = null;
        // 행동 바 안에서 Esc(고르던 것 취소): 초점은 분류 버튼으로 — 후보 버튼에 남아 미리보기가 다시 켜지지 않게
        if (this.elAction.contains(document.activeElement)) this.focusIntent = 'cats';
      } else {
        // 배우 선택 해제: 행동 바 안에 초점이 있었으면 방금 놓은 배우의 초상으로
        if (this.elAction.contains(document.activeElement)) this.focusPortrait = this.selectedActor;
        this.selectActor(null);
      }
      this.invalidate(true);
      return;
    }
    if ((k === 'ArrowRight' || k === 'ArrowLeft' || k === 'ArrowUp' || k === 'ArrowDown') && this.selectedActor) {
      const ae = document.activeElement as HTMLElement | null;
      // 후보 목록 안에서는 화살표로 이웃 후보로 이동
      if (ae && ae.classList.contains('cand')) {
        const list = [...this.elAction.querySelectorAll<HTMLButtonElement>('.cand')];
        const i = list.indexOf(ae as HTMLButtonElement);
        const j = k === 'ArrowRight' || k === 'ArrowDown' ? i + 1 : i - 1;
        if (list[j]) {
          e.preventDefault();
          list[j].focus();
        }
        return;
      }
      if (ae && (ae.tagName === 'BUTTON' || ae.closest('.tl-scroll'))) return;
      e.preventDefault();
      this.bsCanvas.focus();
      this.onCanvasKey(new KeyboardEvent('keydown', { key: k }));
      return;
    }
    if (k === 'Enter' && this.pending && this.selectedActor && document.activeElement === document.body) {
      e.preventDefault();
      this.schedule(this.selectedActor, this.pending, this.session.planBeat, true);
    }
  }

  // ───────────────────────────── 타임라인 ─────────────────────────────

  private onTimelineCell(beat: number, actorId: ActorId | null): void {
    if (this.playing) this.pause();
    this.inspect = null;
    if (actorId) {
      if (this.selectedActor !== actorId) {
        this.selectedActor = actorId;
      }
      this.session.setPlanBeat(beat);
      const entry = getAction(this.session.plan, beat, actorId);
      this.pick = entry ? { ...emptyPick(), category: categoryOf(entry), sub: this.subFor(entry) } : emptyPick();
      this.pending = null;
      this.canvasFocus = -1;
    } else this.session.setPlanBeat(beat);
    this.invalidate(true);
  }

  private onHeadCell(beat: number): void {
    if (this.playing) this.pause();
    this.session.setPlanBeat(beat);
    this.pick = { ...emptyPick(), gait: this.pick.gait };
    this.pending = null;
    this.canvasFocus = -1;
    const rep = this.session.report(beat);
    if (rep && beat <= this.session.cursor) {
      this.inspect = { beat, q: this.worstQ(rep) };
      if (rep.errorAdded || rep.exposureAdded || rep.failures.length) this.guides = true;
      if (!this.isWide()) {
        const r = this.panels.screen.getBoundingClientRect();
        if (r.top < 0) window.scrollBy({ top: r.top - 6, behavior: this.reduceMotion ? 'auto' : 'smooth' });
      }
    } else this.inspect = null;
    this.invalidate(true);
  }

  private worstQ(rep: BeatReport): Subpose {
    // 실패한 교대·부위 큐가 있으면 그 지정 서브포즈 중 가장 나쁜 자세를 먼저 보여 준다
    for (const ho of rep.handovers) {
      if (ho.ok) continue;
      const role = this.level.roles.find((r) => r.id === ho.roleId);
      if (!role || !role.designatedSubposes.length) continue;
      let k = 0;
      ho.deviceIoU.forEach((v, i) => {
        if (v < (ho.deviceIoU[k] ?? Infinity)) k = i;
      });
      const q = role.designatedSubposes[k];
      if (q !== undefined) return q;
    }
    for (const cc of rep.cueChecks) {
      if (cc.ok) continue;
      // 'hold' 는 ious 가 q0~q3 그대로, 'required' 는 지정 서브포즈 순(worstCueSubpose 가 구분)
      const w = worstCueSubpose(this.level, cc);
      if (w) return w.q as Subpose;
    }
    let best: Subpose = 3;
    let score = Infinity;
    for (const sj of rep.subposes) {
      const exp = Math.max(0, ...Object.values(sj.exposure));
      const sc = sj.iou - exp * 2;
      if (sc < score) {
        score = sc;
        best = sj.q;
      }
    }
    return best;
  }

  // ───────────────────────────── 겹침 창 ─────────────────────────────

  /** 겹침 창 닫기. restore=true 면 창을 연 요소(없으면 대신할 곳)로 초점을 되돌린다 */
  private closeOverlay(restore = true): void {
    const had = !!this.elOverlay.firstChild;
    // 비모달 실패 원인 패널을 연 채 Tab 으로 뒤 화면에 나가 있었으면(E3-2) 닫아도 초점을 그 자리에 둔다
    const ae = document.activeElement as HTMLElement | null;
    const outside = !!ae && ae !== document.body && this.root.contains(ae) && !this.elOverlay.contains(ae) ? ae : null;
    // 실패 패널의 남은 줄 채우기 취소(10단계 J7) — 닫힌 패널의 결과를 계산하지도, 다른 패널에 넣지도 않는다
    this.cancelDiagFill();
    clear(this.elOverlay);
    this.overlayDismiss = null;
    // inert 는 반드시 먼저 푼다 — 남으면 뒤 화면 전체가 막히고, 초점을 되돌릴 버튼도 inert 라 초점이 BODY 로 떨어진다
    this.setBackgroundInert(false);
    this.failPanelBeat = null;
    this.openFail = null;
    // RV6 보강: 결과 창을 닫았으면 '🏁 결과'를 초점 되돌리기 전에 보이게(결과 창을 그 버튼으로 열었으면 초점이 그 버튼으로 돌아감)
    this.syncResultReopen();
    // 12단계 L7 (a): 패널이 떠 있는 동안 미룬 미리 진단('계속 보기'로 받아들인 실패·지난 예측)을 다시 본다
    if (had) this.prefetchCheck();
    const ret = this.overlayReturn;
    this.overlayReturn = null;
    if (!had || !restore || !ret || this.disposed) return;
    if (outside && this.focusUsable(outside)) return;
    let t: HTMLElement | null = this.focusUsable(ret.el) ? ret.el : null;
    if (!t && ret.testid) {
      const byId = this.root.querySelector<HTMLElement>(`[data-testid="${ret.testid}"]`);
      if (this.focusUsable(byId)) t = byId;
    }
    if (!t && ret.fallback === 'step') t = this.controlButton();
    (t ?? this.skipLink).focus({ preventScroll: true });
  }

  /** Esc·모달 바깥 탭: 창이 정한 닫기 길(RV6 — 리허설 복원 창은 '취소'와 같음)이 있으면 그것, 없으면 closeOverlay */
  private dismissOverlay(): void {
    const f = this.overlayDismiss;
    if (f) f();
    else this.closeOverlay();
  }

  /** 결과 창이 지금 떠 있나 */
  private resultOpen(): boolean {
    return !!this.elOverlay.querySelector('[data-testid="result"]');
  }

  /**
   * 재검수 RV6 보강: 진행 조작 줄 '🏁 결과'(btn-result-reopen)를 보일지 맞춘다(a11y.ts resultReopenVisible) — 커서가 마지막 박이고 결과 창·다른 모달이 없을 때만.
   * 다시 그리기(renderControls)·겹침 창 열기/닫기(overlay·closeOverlay — 다시 그리기를 기다리지 않고 바로)에서 부른다.
   * 결과 창을 본 뒤면 이름은 '결과 다시 보기', 아직 못 봤으면(마지막 박 새 실패로 실패 패널이 먼저 뜬 경우) '결과 보기'.
   * 보이는 동안은 '재생'(마지막 박에서는 늘 비활성)을 숨기고 그 자리에 둔다 — 진행 조작 줄 대상 수가 그대로라 좁은 폭(360px: 44px 대상 8개가
   * 한 줄에 안 들어가 '메뉴'가 화면 밖으로 밀림)에서도 버튼 폭·줄 높이·도크 높이가 바뀌지 않는다. 되감아 마지막 박을 떠나면 '재생'이 돌아온다.
   */
  private syncResultReopen(): void {
    const b = this.btnResultReopen;
    if (!b) return;
    const s = this.session;
    const show = resultReopenVisible(s.cursor, s.total, this.resultOpen(), this.modalOpen());
    if (b.hidden === show) b.hidden = !show;
    if (this.btnPlay.hidden !== show) this.btnPlay.hidden = show;
    const name = this.resultShown ? '결과 다시 보기' : '결과 보기';
    if (b.getAttribute('aria-label') !== name) b.setAttribute('aria-label', name);
  }

  /** '🏁 결과': 한 박·재생으로 마지막 박에 닿은 것과 같은 결과 창(showResult — 초점은 그 창의 첫 버튼, 닫으면 이 버튼으로) */
  private reopenResult(): void {
    const s = this.session;
    if (!resultReopenVisible(s.cursor, s.total, this.resultOpen(), this.modalOpen())) return;
    this.showResult();
  }

  /**
   * 겹침 창 열기. 모달(소개·메뉴·결과·복원·내보내기 — role=dialog, aria-modal=true): 뒤 화면 inert, Tab 은 창 안에서만(trapTab).
   * 비모달(실패 원인 패널 — role=alertdialog, aria-modal 없음, 7단계 E3-2): 뒤 화면을 그대로 두고 Tab 도 가두지 않는다.
   * 둘 다 여는 순간 초점은 창 안 첫 버튼, Esc 로 닫으며, 닫으면 연 요소로 초점을 되돌린다(뒤 화면에 나가 있었으면 그 자리).
   * fallback: 연 요소가 없을 때(자동으로 뜬 창) 초점을 돌려줄 곳 — 'skip'(맨 앞 건너뛰기) / 'step'(한 박·재생·되감기)
   * focusEl: 여는 순간 초점을 둘 곳(10단계 J7 — 줄을 채우기 전 실패 패널은 첫 버튼을 아직 몰라 패널 자체). 없으면 창 안 첫 버튼
   * dismiss: Esc·모달 바깥 탭으로 닫을 때 부를 것(RV6 — 리허설 복원 창의 '취소'). 없으면 closeOverlay
   * 재검수 RV7: 연속 재생 중에 모달 창을 열면 재생을 멈춘다(a11y.ts overlayPauses) — 고르는 동안 박이 넘어가 결과 창이 덮지 않게. 닫아도 다시 재생하지 않음
   */
  private overlay(card: HTMLElement, modal = true, fallback: 'skip' | 'step' = 'skip', focusEl?: HTMLElement, dismiss?: () => void): void {
    if (overlayPauses(modal, this.playing)) this.pause();
    const ae = document.activeElement as HTMLElement | null;
    const opener = ae && ae !== document.body && this.root.contains(ae) && !this.elOverlay.contains(ae) ? ae : null;
    // 창이 없을 때, 또는 비모달 실패 패널이 떠 있는 동안 뒤 화면의 버튼(예: 메뉴)으로 새 창을 열면 그 버튼이 '연 요소'.
    // 창 안에서 다른 창을 열면(실패 패널 → 복원) 처음 연 요소를 유지한다
    if (!this.elOverlay.firstChild || !this.overlayReturn || opener) {
      this.overlayReturn = { el: opener, testid: opener?.getAttribute('data-testid') ?? null, fallback };
    }
    // 떠 있던 실패 패널의 남은 줄 채우기 취소(10단계 J7 — 복원 창·새 실패 패널로 바뀜)
    this.cancelDiagFill();
    clear(this.elOverlay);
    this.openFail = null;
    this.overlayDismiss = dismiss ?? null;
    this.placeOverlayHost(modal);
    // 모달(배경이 어두워지는 창)이면 뒤 화면을 inert 로(스크린리더 가상 커서·클릭·Tab 모두 막힘), 닫으면 해제(O-18).
    // 실패 패널(modal=false)은 뒤 화면을 그대로 둔다 — 터치로 뒤 화면을 보고 만질 수 있게. 그래서 aria-modal 도 붙이지 않는다(E3-2)
    this.setBackgroundInert(modal);
    if (modal) card.setAttribute('aria-modal', 'true');
    else card.removeAttribute('aria-modal');
    if (!card.hasAttribute('tabindex')) card.setAttribute('tabindex', '-1');
    const wrap = h('div', { class: `overlay${modal ? ' modal' : ''}` }, card);
    if (modal) {
      wrap.addEventListener('click', (e) => {
        if (e.target === wrap) this.dismissOverlay();
      });
    }
    this.elOverlay.appendChild(wrap);
    this.syncResultReopen();
    const f = focusEl ?? card.querySelector<HTMLElement>('button, textarea, input');
    (f ?? card).focus({ preventScroll: true });
  }

  /**
   * 겹침 창 호스트의 DOM 자리(G8-5, O-22). 보이는 자리는 position:fixed 그대로라 바뀌지 않는다.
   * - 비모달(실패 원인 패널): 진행 조작 줄(되감기·한 박·재생) 바로 앞 — 패널 마지막 버튼에서 Tab 이 문서 밖(BODY)으로 나가지 않고
   *   '되감기'로 이어지며, 거기서 Shift+Tab 으로 패널에 돌아온다. 도크 안에서는 display:contents(도크 높이·틈 불변).
   * - 모달: 플레이 화면 맨 끝(뒤 화면 inert 대상에서 빠지는 맨 바깥 자식).
   */
  private placeOverlayHost(modal: boolean): void {
    if (modal) {
      if (this.elOverlay.parentElement !== this.root || this.root.lastElementChild !== this.elOverlay) this.root.appendChild(this.elOverlay);
    } else if (this.elControls.parentElement && this.elOverlay.nextElementSibling !== this.elControls) {
      this.elControls.parentElement.insertBefore(this.elOverlay, this.elControls);
    }
  }

  /** 실패 원인 패널이 지금 떠 있나 */
  private openFailShown(): boolean {
    return !!this.openFail && this.elOverlay.contains(this.openFail.card);
  }

  /**
   * 낡은 실패 패널 닫기(G8-3): 세션 알림(계획 바뀜·커서 이동)마다 본다. 계획이 바뀌었거나 커서가 실패 박 아래로 갔으면
   * 같은 조작의 다른 알림(예약 확인 등) 뒤에 닫고 알리도록 마이크로태스크로 미룬다. 초점이 패널 안이었는지는 지금 기억한다.
   * 닫는 까닭(9단계 H7)도 기억한다: 계획이 바뀜('plan') / 계획은 그대로 커서만 실패 박 아래로 되감음('rewind') — 알림 문구가 다르다.
   * 패널을 연 채 뒤 화면 '재생'·N 으로 진행하면 커서가 실패 박 이상이라 닫지 않고, 다음 실패에서 새 패널이 뜬다(의도 — 그대로).
   */
  private checkStalePanel(planChanged: boolean): void {
    if (!this.openFailShown()) return;
    const reason = failPanelStaleReason(this.openFail!.beat, planChanged, this.session.cursor);
    if (!reason) return;
    // 이미 닫기가 예약돼 있으면(같은 조작의 다음 알림) 까닭만 합친다 — 계획이 한 번이라도 바뀌었으면 '계획이 바뀌어 …'
    if (this.staleClose) {
      this.staleClose.reason = mergeStaleReason(this.staleClose.reason, reason) ?? reason;
      return;
    }
    const ae = document.activeElement;
    this.staleClose = { inPanel: !!ae && ae !== document.body && this.elOverlay.contains(ae), reason };
    queueMicrotask(() => this.closeStalePanel());
  }

  private closeStalePanel(): void {
    const q = this.staleClose;
    this.staleClose = null;
    if (!q || this.disposed || !this.openFailShown()) return;
    const ae = document.activeElement;
    const inPanel = q.inPanel || (!!ae && ae !== document.body && this.elOverlay.contains(ae));
    this.closeOverlay(false);
    // 같은 조작의 예약 확인 뒤에 잇고, 곧이어 초점이 옮겨 간 후보의 상세 줄 알림에도 1.2초 동안 붙여 덮어쓰이지 않게.
    // 문구는 까닭에 따라(9단계 H7): 계획이 바뀌었으면 '계획이 바뀌어 …', 커서만 되감았으면 '되감아 …'
    announce(stalePanelText(q.reason), { append: true, hold: 1200 });
    // 초점이 패널 안이었으면 '▶ 한 박'(쓸 수 없으면 대체 순서)으로 — 다음 그리기(조작 버튼 상태를 맞춘 뒤)에서. 뒤 화면이었으면 그 자리
    const s = this.session;
    if (stalePanelFocus(inPanel, controlDisabled({ cursor: s.cursor, total: s.total, playing: this.playing, loading: !!this.loading }))) {
      this.focusControlNext = true;
    }
    this.invalidate(true);
  }

  /** 모달 뒤 화면(겹침 창 호스트를 뺀 플레이 화면의 자식들)의 inert 켜기/끄기 */
  private setBackgroundInert(on: boolean): void {
    for (const el of Array.from(this.root.children) as HTMLElement[]) {
      if (el === this.elOverlay) continue;
      if (on) el.setAttribute('inert', '');
      else el.removeAttribute('inert');
    }
  }

  /** 지금 inert 인 배경 요소 수(검수 훅 — 창이 닫히면 0 이어야 함) */
  inertCount(): number {
    return this.root.querySelectorAll('[inert]').length;
  }

  /** 모달 겹침 창(aria-modal=true)이 떠 있는가 — 비모달 실패 원인 패널은 아님 */
  private modalOpen(): boolean {
    return !!this.elOverlay.querySelector('[aria-modal="true"]');
  }

  /** 겹침 창 Tab 가두기(모달만): 창 밖에 초점이 있거나 끝에서 넘어가면 창 안 처음/끝으로 */
  private trapTab(e: KeyboardEvent): void {
    const card = this.elOverlay.querySelector<HTMLElement>('[aria-modal="true"]');
    if (!card) return;
    const list = focusables(card);
    const i = list.indexOf(document.activeElement as HTMLElement);
    const to = trapTarget(list.length, i, e.shiftKey);
    if (to === null) return;
    e.preventDefault();
    (to < 0 ? card : list[to]!).focus({ preventScroll: true });
  }

  /**
   * 실패 원인 패널(10단계 J7, O-39·O-44 — 패널 먼저, 원인·고칠 것 줄은 다음 작업에서).
   * 머리·실패 사실(✕ 사유·배우·부위·박·메시지)·버튼 줄을 바로 그린다. 진단 캐시에 있는 항목은 그 자리에서 줄을 채우고(다시 열기·결과 창 뒤),
   * 없는 항목의 줄 자리에는 '원인 계산 중…'(목록 aria-busy="true")을 둔 뒤 화면이 한 번 그려지면(rAF → 다음 작업) 앞 항목부터 채운다(fillDiag).
   * 채운 뒤 DOM 은 9단계와 같다(문구·순서·버튼·data-testid·lead 클래스 — 다른 것은 채운 목록의 aria-busy="false" 뿐).
   * 초점: 첫 버튼(지금 규칙)이 정해져 있으면 그 버튼, 아직 대기 항목 뒤라 모르면 패널 자체(alertdialog — Enter·Space 가 아무것도 누르지 않음)에
   * 두고, 채워져 첫 버튼이 정해질 때 초점이 그대로 패널 자체면 그 버튼으로(a11y.ts diagSettled·fillFocusMove).
   * tClick = 클릭(박 진행 시작) 시각 — 계측(diagStats.shellMs·fillMs)만.
   */
  showFailure(beat: number, tClick?: number): void {
    const s = this.session;
    const L = this.level;
    const rep = s.report(beat);
    if (!rep) return;
    const t0 = performance.now();
    const tc = tClick !== undefined && tClick <= t0 ? tClick : t0;
    this.failPanelBeat = beat;
    this.lastFailBeat = beat;
    this.guides = true;
    this.inspect = { beat, q: this.worstQ(rep) };
    // 캐시 적중이면 바로 채우고(9단계와 같은 DOM), 아니면 '원인 계산 중…' 자리
    const slots: DiagSlot[] = rep.failures.map((f) => ({ f, lines: this.diagCached(f) ? this.diag(f) : null, list: null }));
    // 11단계 K1: 대기 항목은 껍데기를 그리기 전에 진단 Worker 로 보낸다(껍데기를 만들고 그리는 동안에도 계산). 보낼 수 없으면 null — 동기 경로(10단계 J7)
    // 12단계 L7 (a): 먼저 미리 진단을 본다 — 같은 키 결과가 있으면 그 줄로 바로 채우고(hit), 같은 키를 계산 중이면 새 요청 없이 그 응답을 기다리며(wait),
    // 아니면 지금 경로(miss — 패널 Worker 요청). 대기 항목 목록은 미리 진단과 같은 함수(a11y.ts panelPending)
    const pend = panelPending(slots, (x) => !!x.lines);
    const pf = pend.length ? this.prefetchLookup(beat, pend.map((x) => x.f)) : null;
    let reqId: number | null = null;
    let src: 'panel' | 'prefetch' = 'panel';
    let ready: DiagLine[][] | null = null;
    // 13단계 M3: 기다리는 미리 진단을 보낸 시각(경합 기한 기준). 14단계 N3: miss 패널의 패널 Worker 요청을 보낸 시각(대칭 경합 기한 기준)
    let pfSentAt: number | null = null;
    let sentAt: number | null = null;
    const atOpen = slots.map((x) => this.slotLike(x));
    if (pf?.use === 'hit') {
      if (diagHoldMs > 0) ready = pf.entry!.lines;
      else {
        const share = pf.entry!.ms / Math.max(1, pend.length);
        pend.forEach((x, k) => {
          x.lines = this.takeDiag(x.f, pf.entry!.lines[k] ?? [], share);
          x.pre = true;
        });
      }
    } else if (pf?.use === 'wait') {
      reqId = pf.id ?? null;
      src = 'prefetch';
      pfSentAt = pf.sentAt ?? null;
    } else if (pend.length) {
      reqId = this.postDiag(pend.map((x) => x.f));
      if (reqId !== null) sentAt = performance.now();
    }
    const items = rep.failures.map((f, i) => {
      const an = f.actorId ? L.actors.find((a) => a.id === f.actorId) : null;
      const slot = slots[i]!;
      if (!slot.lines) slot.list = this.diagPendingList();
      // 미리 진단으로 연 순간 채운 목록은 줄 채우기를 거친 목록과 같은 DOM(aria-busy="false" — 11단계 K1 채운 뒤와 같음)
      else if (slot.pre) {
        slot.list = this.diagListOf(slot.lines, beat);
        slot.list?.setAttribute('aria-busy', 'false');
      }
      return h(
        'li',
        null,
        h(
          'div',
          { class: 'fail-head' },
          an ? h('span', { class: `glyph shape-${actorShape(L, an.id)}`, style: { background: an.color } }, an.glyph) : null,
          h('strong', null, `✕ ${failLabel(L, f.reason)}`),
          h('span', null, ` · ${an ? an.name + ' · ' : ''}${f.roleId ? roleName(L, f.roleId) + ' · ' : ''}${f.beat}박 ${clockLabel(L, f.beat)}`),
        ),
        h('div', { class: 'msg' }, f.message),
        slot.lines && !slot.pre ? this.diagListOf(slot.lines, beat) : slot.list,
      );
    });
    const rw = h('button', { class: 'btn', type: 'button', 'data-testid': 'btn-fail-rewind' }, '⏮ 직전 박');
    rw.addEventListener('click', () => {
      this.closeOverlay();
      this.inspect = null;
      this.rewind();
    });
    const rs = h('button', { class: 'btn primary', type: 'button', 'data-testid': 'btn-fail-restore' }, '↺ 리허설 복원…');
    rs.addEventListener('click', () => this.openRestore(beat));
    const cont = h('button', { class: 'btn ghost', type: 'button', 'data-testid': 'btn-fail-continue' }, '계속 보기');
    cont.addEventListener('click', () => {
      for (const f of rep.failures) this.failAck.add(failAckKey(f));
      this.closeOverlay();
      this.inspect = null;
      this.invalidate(true);
      // 사용자 재생과 같은 길(안내 보류를 본다 — G8-1)
      if (s.cursor < s.total) this.userPlay();
      else this.showResult();
    });
    const card = h(
      'div',
      { class: 'card fail-card', role: 'alertdialog', 'aria-label': '실패 원인', 'data-testid': 'fail-panel' },
      h('h2', null, `${beat}박에서 멈춤 — 실패`),
      h('ul', { class: 'fail-list' }, items),
      // RV9: 잠긴 커서(마지막 퇴장 뒤)면 '원인 확인 → 복원 → 수정' 순서(그 패널 복원 창 기본 박) — 커서가 움직이면 syncFailTail 이 맞춘다
      h('p', { class: 'muted small', 'data-testid': 'fail-tail' }, this.failTail(beat)),
      h('div', { class: 'row' }, rw, rs, cont),
    );
    const settled = diagSettled(slots.map((x) => this.slotLike(x)));
    this.overlay(card, false, 'step', settled.button === null ? card : undefined);
    this.openFail = { card, beat };
    // 12단계 L7: 미리 진단으로 바로 채운 패널도 첫 줄(첫 고칠 것)이 캐시에 없던 항목이면 줄 채우기와 같게 한 번 알린다('박 알림 · 고칠 것: …' —
    // 같은 조작의 박 진행 알림이 아직 쓰이기 전이라 그 뒤에 잇는다, 11단계 K1 낭독과 같은 글)
    const preUsed = slots.some((x) => x.pre);
    if (preUsed && diagSettled(atOpen).line === null && typeof settled.line === 'number') {
      const text = diagReadyText(slots[settled.line]!.lines!);
      if (text) announce(text, { append: true });
    }
    const st = this.diagStats;
    const now = performance.now();
    st.openMs = now - t0;
    st.shellMs = now - tc;
    st.deferred = slots.filter((x) => !x.lines).length;
    st.fillMs = st.deferred ? null : st.shellMs;
    if (this.host.store.extras.sound) click('fail');
    this.invalidate(true);
    st.pf = pf ? pf.use : null;
    st.raceAt = null;
    st.raceWin = null;
    st.raceFrom = null;
    st.raceLimit = null;
    st.worker = st.deferred ? reqId !== null || ready !== null : preUsed ? true : null;
    st.workerMs = pf?.use === 'hit' ? pf.entry!.ms : null;
    st.workerStructMs = null;
    if (st.deferred) this.startDiagFill(card, slots, tc, settled.line === null, reqId, src, pf?.key ?? null, ready, pfSentAt, sentAt);
    else if (reqId !== null && src === 'panel') this.dropDiagRequest(reqId);
  }

  /**
   * (RV9) beat 박 실패 패널의 꼬리 문구 — 지금 커서가 잠겼으면 그 패널 '↺ 리허설 복원…'이 여는 창의 기본 박(openRestore(beat) 와 같은 식 —
   * a11y.ts restoreDefaultBeat)을 넣은 '원인 확인 → 복원 → 수정' 안내, 아니면 지금 문구 그대로
   */
  private failTail(beat: number): string {
    const s = this.session;
    const locked = this.cursorLocked();
    const lockAt = locked ? s.state.lastExitBeat : null;
    return failTailText({ locked, lastExitBeat: lockAt, restoreBeat: restoreDefaultBeat(beat, s.cursor, lockAt) });
  }

  /** (RV9) 떠 있는 실패 패널의 꼬리 문구를 지금 커서 잠김에 맞춘다(패널은 비모달 — 패널을 둔 채 한 박·되감기로 잠김이 바뀔 수 있음) */
  private syncFailTail(): void {
    if (!this.openFailShown() || this.staleClose) return;
    const p = this.openFail!.card.querySelector<HTMLElement>('[data-testid="fail-tail"]');
    if (!p) return;
    const t = this.failTail(this.openFail!.beat);
    if (p.textContent !== t) p.textContent = t;
  }

  /**
   * (RV10 c) 결과 창의 첫 실패 줄 아래 '✕ {b}박 실패 원인 보기' — 그 박 실패 원인 패널(showFailure)을 연다. 결과 창에는 이미 첫 실패의 원인·고칠 것 줄
   * ('N박 보기')이 있으므로 패널로 가는 버튼 한 줄만 더한다. 패널의 '계속 보기'는 마지막 박이면 결과 창으로 돌아온다.
   * 한 박·재생으로 닿은 결과 창과 '계속하기'로 다시 연 결과 창이 같은 showResult 를 쓰므로 둘 다 같다. 그 박 보고서에 실패가 없으면 없음
   */
  private failPanelOpener(beat: number): HTMLElement | null {
    if (!this.session.report(beat)?.failures.length) return null;
    const b = h(
      'button',
      { class: 'btn small danger', type: 'button', 'data-testid': 'btn-result-failpanel', 'aria-label': `${beat}박 실패 원인 보기` },
      `✕ ${beat}박 실패 원인 보기`,
    );
    b.addEventListener('click', () => this.showFailure(beat, performance.now()));
    return h('div', { class: 'row result-failpanel' }, b);
  }

  /** 줄 채우기 판단용 자리 모양(a11y.ts diagSettled) — 버튼 수는 diagListOf 가 [N박 보기]를 만드는 규칙과 같다 */
  private slotLike(x: DiagSlot): DiagSlotLike {
    if (!x.lines) return { pending: true, lines: 0, buttons: 0 };
    const T = this.level.totalBeats;
    return { pending: false, lines: x.lines.length, buttons: x.lines.filter((d) => d.beat !== null && d.beat >= 1 && d.beat <= T).length };
  }

  /** 줄 자리의 대기 목록: '원인 계산 중…' 한 줄, aria-busy="true" — 채우면 같은 목록이 원인·고칠 것 줄이 된다(줄이 없으면 빠짐) */
  private diagPendingList(): HTMLElement {
    return h(
      'ul',
      { class: 'diag-list', 'data-testid': 'diag-list', 'aria-busy': 'true' },
      h('li', { class: 'diag-wait', 'data-testid': 'diag-pending' }, DIAG_PENDING_TEXT),
    );
  }

  /**
   * 줄 채우기 시작. reqId(11단계 K1) = 진단 Worker 에 보낸 요청 — 응답이 오면(onDiagResponse) 이 패널에 채우고, 기한(DIAG_WORKER_TIMEOUT_MS) 안에 오지 않거나
   * Worker 가 오류·계산 실패면 동기 경로로 물러선다. reqId = null 이면 동기 경로(10단계 J7): 이번 그리기(껍데기가 보이는 프레임) 뒤 다음 작업에서 계산.
   */
  private startDiagFill(
    card: HTMLElement,
    slots: DiagSlot[],
    t0: number,
    announceFirst: boolean,
    reqId: number | null,
    src: 'panel' | 'prefetch' = 'panel',
    pfKey: string | null = null,
    ready: DiagLine[][] | null = null,
    pfSentAt: number | null = null,
    sentAt: number | null = null,
  ): void {
    this.cancelDiagFill();
    const fill: DiagFill = {
      card,
      slots,
      t0,
      planKey: JSON.stringify(this.session.plan.entries),
      announce: announceFirst,
      raf: 0,
      timer: 0,
      reqId,
      heldLive: false,
      src,
      pfKey,
      race: null,
      raceId: null,
      altId: null,
      raceTimer: 0,
      pfSentAt,
      sentAt,
      raceLimit: null,
      openAt: performance.now(),
      raced: false,
    };
    this.diagFill = fill;
    // 채운 뒤 첫 줄을 알릴 패널이면 같은 조작의 박 진행 알림(아직 쓰기 전)을 붙잡아 '박 알림 · 고칠 것: …'을 한 번에(10단계 J7 낭독 그대로 — 계산이 Worker 로 가
    // 주 스레드가 비면 박 알림이 먼저 쓰여 두 번에 나뉠 수 있어서)
    if (announceFirst) fill.heldLive = holdAnnounce(DIAG_ANNOUNCE_HOLD_MS);
    // 12단계 L7: 미리 진단 결과가 있지만 검수 훅 diagHold 로 넣기를 늦춘 패널 — 그만큼 뒤에 그 줄로(채우는 중 조작 점검이 미리 진단에서도 그대로)
    if (ready) {
      fill.timer = window.setTimeout(() => this.fillDiag(fill, ready), diagHoldMs);
      return;
    }
    if (reqId !== null) {
      fill.timer = window.setTimeout(() => this.diagWorkerTimeout(fill), DIAG_WORKER_TIMEOUT_MS);
      // 13단계 M3: 계산 중인 미리 진단을 기다리는 패널 — 그 미리 진단을 보낸 지 기한(PREFETCH_RACE_MS)이 지나도 답이 없으면 패널 Worker 에도 보내 먼저 온 결과를
      // 쓴다(이미 넘겼으면 바로). 정상 미리 진단은 기한 훨씬 전에 와서 경합 없이 채운다.
      // 14단계 N3 (a): 패널 Worker 에 보낸 miss 패널도 같다(거울) — 그 요청을 보낸 지 기한이 지나도 답이 없으면 미리 진단 Worker 에도 보낸다(미리 진단을 끈 페이지는 11단계 K1 그대로).
      // (b) 처음 기다리는 쪽 Worker 를 못 믿으면 기한 0 — 바로 경합: 멈춤 판정 뒤 아직 제때 답한 적 없음(distrusted) 또는 지금 기한을 넘긴 요청에 아직 아무 답도 없음(owing —
      // 앞 패널의 경합을 시작한 요청, 멈춤 판정 전)
      const first = src === 'prefetch' ? prefetchWorker : diagWorker;
      if (src === 'prefetch' || prefetchOn) {
        fill.race = raceStart(src);
        const limit = raceLimitMs(first.distrusted || first.owing, prefetchRaceMs);
        fill.raceLimit = limit;
        this.diagStats.raceFrom = src === 'prefetch' ? 'wait' : 'miss';
        this.diagStats.raceLimit = limit;
        const since = (src === 'prefetch' ? pfSentAt : sentAt) ?? performance.now();
        const delay = prefetchRaceDelay(performance.now() - since, limit);
        // 기한이 이미 지났으면(못 믿는 Worker — 기한 0, 또는 보낸 지 기한을 넘긴 미리 진단) 이 작업에서 바로 — 다음 작업까지 미루면 패널 그리기(수십 ms) 뒤로 밀린다
        if (delay <= 0) this.raceEvent(fill, 'due');
        else
          fill.raceTimer = window.setTimeout(() => {
            fill.raceTimer = 0;
            this.raceEvent(fill, 'due');
          }, delay);
      }
      return;
    }
    this.scheduleSyncFill(fill);
  }

  /** 동기 경로(10단계 J7 그대로): 이번 그리기 뒤 다음 작업에서 fillDiag. rAF 가 멈춘 탭이면 예비 타이머로 */
  private scheduleSyncFill(fill: DiagFill): void {
    fill.reqId = null;
    if (fill.raf) cancelAnimationFrame(fill.raf);
    window.clearTimeout(fill.timer);
    const afterFrame = () => {
      if (this.diagFill !== fill) return;
      if (fill.raf) cancelAnimationFrame(fill.raf);
      fill.raf = 0;
      window.clearTimeout(fill.timer);
      fill.timer = window.setTimeout(() => this.fillDiag(fill), diagHoldMs);
    };
    fill.raf = requestAnimationFrame(afterFrame);
    fill.timer = window.setTimeout(afterFrame, DIAG_FILL_FALLBACK_MS);
  }

  /** 남은 줄 채우기 취소(패널이 닫히거나 바뀜·화면 정리). Worker 요청은 아직 시작 전이면 계산하지 않게 알리고, 응답이 와도 id 로 버린다 */
  private cancelDiagFill(): void {
    const fill = this.diagFill;
    if (!fill) return;
    this.diagFill = null;
    if (fill.raf) cancelAnimationFrame(fill.raf);
    if (fill.timer) window.clearTimeout(fill.timer);
    if (fill.raceTimer) window.clearTimeout(fill.raceTimer);
    fill.raceTimer = 0;
    // 패널 요청은 버리고(11단계 K1), 기다리던 미리 진단은 그대로 둔다(그 계획의 결과로 미리 진단 캐시에 들어감 — 패널에는 넣지 않음)
    if (fill.reqId !== null && fill.src === 'panel') this.dropDiagRequest(fill.reqId);
    // 13단계 M3: 경합으로 보낸 패널 요청도 버림. 14단계 N3: 경합으로 미리 진단 Worker 에 보낸 진단 요청도
    if (fill.raceId !== null) this.dropDiagRequest(fill.raceId);
    fill.raceId = null;
    if (fill.altId !== null) this.dropDiagRequest(fill.altId, 'prefetch');
    fill.altId = null;
    if (fill.race !== null) fill.race = 'done';
    if (fill.heldLive) releaseAnnounce();
    this.diagStats.canceled++;
  }

  /**
   * 진단 Worker 에 이 패널 대기 항목을 보낸다(11단계 K1). 입력 = 레벨 id·계획·판정 보고서 1..실패 박(주 스레드 판정 캐시)·대기 항목 실패 기록(패널 순서)·
   * 구조 시뮬레이션·계획 점검(Session.struct·issues — Worker 가 다시 계산하는 것보다 보내는 편이 빠름, diagWorker.ts 머리 주석의 잰 값)·패널 예산 덮어쓰기(검수 훅).
   * Worker 를 쓸 수 없으면 null.
   */
  private postDiag(failures: FailRecord[], via: 'panel' | 'prefetch' = 'panel'): number | null {
    // 14단계 N3 (a): via 'prefetch' = miss 패널 경합 — 같은 요청을 미리 진단 Worker 에(같은 스크립트·같은 computeDiag — 같은 줄)
    const w = via === 'prefetch' ? prefetchWorker : diagWorker;
    if (w.route() !== 'worker' || !failures.length) return null;
    try {
      const { reports } = this.diagInput(failures[0]!);
      const s = this.session;
      const t0 = performance.now();
      const id = w.request({ levelId: this.level.id, plan: s.plan, reports, failures, struct: s.struct, issues: s.issues, budget: diagBudgetOverride });
      this.diagStats.postMs = performance.now() - t0;
      if (id !== null) this.diagSent.set(id, { failures, via });
      return id;
    } catch {
      return null;
    }
  }

  /** 보낸 요청을 버림(취소·쓰지 않음): 아직 시작 전이면 계산하지 않게, 응답이 와도 버려지게. 14단계 N3: via = 보낸 Worker(그쪽으로 취소를 보냄) */
  private dropDiagRequest(id: number, via: 'panel' | 'prefetch' = 'panel'): void {
    this.diagSent.delete(id);
    (via === 'prefetch' ? prefetchWorker : diagWorker).cancel(id);
  }

  /** (14단계 N3) 한 Worker 로 보낸 요청 기록을 지움(그 Worker 의 오류·멈춤 판정·기한 넘김 — 응답이 오지 않음). 다른 Worker 로 보낸 요청은 그대로 */
  private clearSent(via: 'panel' | 'prefetch'): void {
    for (const [id, x] of this.diagSent) if (x.via === via) this.diagSent.delete(id);
  }

  /**
   * 진단 Worker 응답(11단계 K1): 지금 패널이 기다리는 요청 id 면 채우고(apply), 계산 실패·모양이 다르면 동기 경로로(fallback), 아니면 버림(drop — 낡은 응답).
   * 14단계 N3: role = 답한 Worker — miss 패널 경합으로 미리 진단 Worker 에 보낸 진단 요청의 답도 여기로 온다(요청 id 는 두 Worker 가 같이 쓰는 증가 수라 겹치지 않음).
   */
  private onDiagResponse(r: DiagResponse, role: 'panel' | 'prefetch' = 'panel'): void {
    if (!r || typeof r !== 'object' || typeof r.id !== 'number') return;
    const sent = this.diagSent.get(r.id);
    this.diagSent.delete(r.id);
    const fill = this.disposed ? null : this.diagFill;
    // 보낸 Worker 가 아닌 쪽에서 온 같은 id 는 맞는 응답이 아님(있을 수 없지만 — 낡은 응답으로)
    const ok = !!sent && sent.via === role && r.ok && diagResponseValid(r.lines, sent.failures.length);
    const st = this.diagStats;
    // 13단계 M3·14단계 N3: 진 쪽 응답이 늦게 옴 — 패널에 넣지 않음(세기만). wait 경합이면 패널 Worker 응답, miss 경합이면 어느 쪽이든(처음 요청·경합 요청)
    const rl = this.raceLast;
    if (rl) {
      const late = (rl.panelId === r.id && rl.win !== 'panel') || (rl.prefetchId === r.id && rl.win !== 'prefetch');
      if (late) {
        if (rl.from === 'miss') st.prefetch.missLate++;
        else st.prefetch.raceLate++;
        if (rl.panelId === r.id) rl.panelId = null;
        else rl.prefetchId = null;
      }
    }
    // 13단계 M3·14단계 N3: 경합 상태를 둔 패널이 기다리는 요청의 응답 — 경합 상태 전이로(먼저 온 맞는 결과를 씀)
    if (fill && fill.race !== null) {
      // 어느 쪽 응답인가: 패널 Worker(wait 경합으로 보낸 요청·miss 패널의 처음 요청) / 미리 진단 Worker(miss 경합으로 보낸 진단 요청)
      const side = fill.raceId === r.id || (fill.src === 'panel' && fill.reqId === r.id) ? 'panel' : fill.altId === r.id ? 'prefetch' : null;
      if (side) {
        if (ok) {
          st.workerMs = typeof r.ms === 'number' ? r.ms : null;
          st.workerStructMs = typeof r.structMs === 'number' ? r.structMs : null;
        }
        const ev: WaitRaceEvent = side === 'panel' ? (ok ? 'panelOk' : 'panelBad') : ok ? 'prefetchOk' : 'prefetchBad';
        this.raceEvent(fill, ev, ok ? r.lines! : undefined);
        return;
      }
    }
    const act = diagResponseAction(fill && fill.src === 'panel' && fill.race === null ? fill.reqId : null, r.id, ok);
    if (act === 'drop' || !fill) {
      st.dropped++;
      return;
    }
    window.clearTimeout(fill.timer);
    fill.timer = 0;
    if (act === 'fallback') {
      st.fallbacks++;
      st.worker = false;
      this.scheduleSyncFill(fill);
      return;
    }
    st.workerMs = typeof r.ms === 'number' ? r.ms : null;
    st.workerStructMs = typeof r.structMs === 'number' ? r.structMs : null;
    const lines = r.lines!;
    if (diagHoldMs > 0) fill.timer = window.setTimeout(() => this.fillDiag(fill, lines), diagHoldMs);
    else this.fillDiag(fill, lines);
  }

  /** 진단 Worker 오류(스크립트 적재 실패 등 — 이 페이지에서는 다시 쓰지 않음): 그 Worker 를 기다리던 패널은 동기 경로로 */
  private onDiagWorkerBroken(role: 'panel' | 'prefetch'): void {
    // 14단계 N3: 그 Worker 로 보낸 요청만 잃음(미리 진단 Worker 에 보낸 경합 진단 요청 포함)
    this.clearSent(role);
    if (role === 'prefetch') this.pf.req = null;
    const fill = this.diagFill;
    if (!fill || this.disposed) return;
    // 13단계 M3·14단계 N3: 경합 상태를 둔 패널 — 그 쪽을 잃음(다른 쪽을 기다리거나 패널 경로·동기로 — 기다리지 않던 쪽이면 전이가 버림)
    if (fill.race !== null) {
      this.raceEvent(fill, role === 'prefetch' ? 'prefetchBad' : 'panelBad');
      return;
    }
    if (fill.reqId === null || fill.src !== role) return;
    this.diagStats.fallbacks++;
    this.diagStats.worker = false;
    this.scheduleSyncFill(fill);
  }

  /**
   * 응답 기한을 넘김: 그 Worker 는 버리고 새 Worker 에 ping, 짝 Worker 도 ping 으로 확인(12단계 L7 (b) — 답할 때까지 다음 패널부터 동기 경로를 바로 씀).
   * 이 패널은 동기 경로로.
   */
  private diagWorkerTimeout(fill: DiagFill): void {
    fill.timer = 0;
    if (this.diagFill !== fill) return;
    // 13단계 M3·14단계 N3: 경합 상태를 둔 패널은 경합 상태 전이로(기다리던 쪽 모두 기한 넘김 — 복구하고 동기 경로)
    if (fill.race !== null) {
      this.raceEvent(fill, 'deadline');
      return;
    }
    if (fill.reqId === null) return;
    this.clearSent('panel');
    diagWorker.timeout();
    this.diagStats.fallbacks++;
    this.diagStats.worker = false;
    this.scheduleSyncFill(fill);
  }

  /**
   * (13단계 M3 → 14단계 N3) 패널 줄 경합 — 사건을 a11y.ts waitRaceNext 로 옮기고 할 일을 한다. 같은 대기 항목·같은 계획·예산이라 어느 쪽 줄을 써도 같다.
   * wait 패널(src 'prefetch'): 미리 진단이 먼저 — 기한을 넘기면 패널 Worker 에도(send). miss 패널(src 'panel'): 패널 Worker 요청이 먼저 — 기한을 넘기면 미리 진단 Worker 에도
   * 진단 요청으로(sendAlt). 먼저 온 맞는 결과를 쓰고(진 쪽 진단 요청은 버림, 진 쪽 미리 진단은 끝나면 미리 진단 캐시에만), 기다리던 쪽 모두 기한(DIAG_WORKER_TIMEOUT_MS —
   * 패널을 연 때부터)을 넘기면 그 쪽들을 복구(12단계 L7 (b) — 새 Worker·ping)하고 동기 경로로 채운다.
   */
  private raceEvent(fill: DiagFill, ev: WaitRaceEvent, lines?: DiagLine[][], entry?: PrefetchEntry): void {
    if (this.diagFill !== fill || fill.race === null) return;
    const prev = fill.race;
    const fromWait = fill.src === 'prefetch';
    const can: RaceCanSend = {
      panel: !this.disposed && diagWorker.route() === 'worker',
      prefetch: !this.disposed && prefetchOn && prefetchWorker.route() === 'worker',
    };
    const { state, action } = waitRaceNext(prev, ev, can);
    fill.race = state;
    const st = this.diagStats;
    const pst = st.prefetch;
    if (ev === 'due' && (prev === 'wait' || prev === 'miss')) {
      // 기한을 넘긴 처음 쪽 — 경합 시작(다른 Worker 에도 보냄, 보낼 수 없으면 동기). 그 Worker 가 끝내 답하지 않으면 복구(보낸 때 + DIAG_WORKER_TIMEOUT_MS —
      // 기다리는 패널이 없어져도). 13단계 M3: wait → 미리 진단 Worker 를 지켜봄. 14단계 N3 (a): miss → 패널 Worker 를 지켜봄(같은 규칙)
      fill.raced = true;
      if (prev === 'wait') pst.races++;
      else pst.missRaces++;
      if (fill.raceLimit === 0) pst.fastRaces++;
      st.raceAt = performance.now() - fill.openAt;
      if (prev === 'wait' && fill.pfSentAt !== null) prefetchWorker.owe(fill.pfSentAt);
      if (prev === 'miss' && fill.sentAt !== null) diagWorker.owe(fill.sentAt);
    }
    const finish = (win: RaceLast['win']) => {
      if (fill.raceTimer) window.clearTimeout(fill.raceTimer);
      fill.raceTimer = 0;
      window.clearTimeout(fill.timer);
      fill.timer = 0;
      // 이 패널 경합의 두 쪽 요청 id(미리 진단 Worker 쪽·패널 Worker 쪽)
      const pfId = fromWait ? fill.reqId : fill.altId;
      const pnId = fromWait ? fill.raceId : fill.reqId;
      if (fill.raced) {
        st.raceWin = win;
        this.raceLast = { prefetchId: win === 'prefetch' ? null : pfId, panelId: win === 'panel' ? null : pnId, win, from: fromWait ? 'wait' : 'miss' };
        if (fromWait) {
          if (win === 'prefetch') pst.raceWinPrefetch++;
          else if (win === 'panel') pst.raceWinPanel++;
          else pst.raceSync++;
        } else if (win === 'prefetch') pst.missWinPrefetch++;
        else if (win === 'panel') pst.missWinPanel++;
        else pst.missSync++;
      }
      // 진 쪽 진단 요청은 버림(아직 시작 전이면 계산하지 않게 — 늦게 오면 id 로 버려짐). 진 쪽 미리 진단(wait 패널)은 그대로(끝나면 미리 진단 캐시에만)
      if (win !== 'panel') {
        if (fill.raceId !== null) this.dropDiagRequest(fill.raceId);
        // miss 패널의 처음 요청: 경합한 때만(경합 전이면 이미 답했거나 — 실패 — 기한 넘김으로 그 Worker 를 버림)
        if (!fromWait && fill.raced && fill.reqId !== null) this.dropDiagRequest(fill.reqId);
      }
      if (win !== 'prefetch' && fill.altId !== null) this.dropDiagRequest(fill.altId, 'prefetch');
    };
    const toSync = (win: RaceLast['win']) => {
      finish(win);
      st.fallbacks++;
      st.worker = false;
      this.scheduleSyncFill(fill);
    };
    const put = (ls: DiagLine[][]) => {
      if (diagHoldMs > 0) fill.timer = window.setTimeout(() => this.fillDiag(fill, ls), diagHoldMs);
      else this.fillDiag(fill, ls);
    };
    switch (action) {
      case 'send':
      case 'sendAlt': {
        // 계획이 바뀐 패널(곧 닫힘)은 취소(12단계 L7 rerouteFill 과 같음)
        if (this.disposed || JSON.stringify(this.session.plan.entries) !== fill.planKey) {
          this.cancelDiagFill();
          return;
        }
        // send = 패널 Worker 로(13단계 M3), sendAlt = 미리 진단 Worker 로(14단계 N3 — 같은 스크립트·같은 computeDiag·같은 입력이라 같은 줄)
        const via = action === 'send' ? 'panel' : 'prefetch';
        const id = this.postDiag(
          fill.slots.filter((x) => !x.lines).map((x) => x.f),
          via,
        );
        if (id === null) {
          fill.race = 'done';
          toSync('sync');
          return;
        }
        if (via === 'panel') fill.raceId = id;
        else fill.altId = id;
        if (ev !== 'due') {
          // 처음 쪽을 잃어 다른 Worker 로 옮김(12단계 L7 rerouteFill — 14단계 N3 거울 포함) — 옮긴 요청에 새 기한
          window.clearTimeout(fill.timer);
          fill.timer = window.setTimeout(() => this.diagWorkerTimeout(fill), DIAG_WORKER_TIMEOUT_MS);
        }
        return;
      }
      case 'applyPrefetch': {
        finish('prefetch');
        if (fromWait) {
          pst.waitHits++;
          st.workerMs = entry ? entry.ms : st.workerMs;
        }
        st.worker = true;
        put(lines ?? entry!.lines);
        return;
      }
      case 'applyPanel': {
        finish('panel');
        st.worker = true;
        put(lines!);
        return;
      }
      case 'sync':
        toSync('sync');
        return;
      case 'timeout': {
        const owed = waitRaceOwed(prev);
        if (owed.prefetch) {
          this.pf.req = null;
          this.clearSent('prefetch');
          prefetchWorker.timeout();
        }
        if (owed.panel) {
          this.clearSent('panel');
          diagWorker.timeout();
        }
        toSync('sync');
        return;
      }
      default:
        return;
    }
  }

  /**
   * 대기 항목 채우기(한 작업에서 앞 항목부터 차례로). 결과는 9단계와 같다: diagnoseFailure 는 그 박의 앞선 실패를 먼저 진단해 패널 공유 예산을
   * 같은 순서로 쓰고(diagnose.ts), 진단 입력은 실패 박까지의 판정(diagInput)이라 언제 채워도 같다.
   * computed(11단계 K1) = Worker 가 계산한 대기 항목 줄(패널 순서) — 있으면 그 줄을 캐시에 넣고 쓰며, 없으면 여기서 계산한다(동기 경로).
   * 항목마다 작업을 나누지 않는다 — 나누면 그 사이에 박 진행 애니메이션의 그리기(30~40ms)가 끼어 마지막 줄이 늦어진다(10단계 실측: 실패 2개 패널 +20~40ms).
   * 패널이 닫혔거나 바뀌었거나 계획이 바뀌었으면 아무것도 하지 않는다(취소).
   */
  private fillDiag(fill: DiagFill, computed?: DiagLine[][]): void {
    fill.timer = 0;
    if (this.diagFill !== fill) return;
    if (this.disposed || this.openFail?.card !== fill.card || !fill.card.isConnected || JSON.stringify(this.session.plan.entries) !== fill.planKey) {
      this.cancelDiagFill();
      return;
    }
    const ta = performance.now();
    let k = 0;
    for (const slot of fill.slots) {
      if (slot.lines) continue;
      const lines = computed ? this.takeDiag(slot.f, computed[k++] ?? []) : this.diag(slot.f);
      slot.lines = lines;
      const list = slot.list!;
      if (lines.length) {
        replaceChildren(list, this.diagItems(lines, this.openFail!.beat));
        list.setAttribute('aria-busy', 'false');
      } else list.remove();
    }
    this.diagFill = null;
    const now = performance.now();
    this.diagStats.fillMs = now - fill.t0;
    this.diagStats.applyMs = now - ta;
    const settled = diagSettled(fill.slots.map((x) => this.slotLike(x)));
    // 첫 버튼이 정해졌고 초점이 그대로 패널 자체면 그 버튼으로(지금 초점 규칙 — 패널 첫 버튼).
    // 그 사이 사용자가 패널 안 버튼으로 옮겨 두었으면 초점은 그대로 두고, 끼어든 줄에 밀려 가려지지 않게 그 버튼만 보이게
    const ae = document.activeElement as HTMLElement | null;
    if (fillFocusMove(ae === fill.card, settled.button)) {
      fill.card.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    } else if (fillKeepFocusVisible(ae === fill.card, !!ae && fill.card.contains(ae))) {
      ae!.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    // 패널을 열 때 첫 줄이 대기였으면 그 줄(첫 고칠 것)을 한 번 알림 — 같은 조작의 박 진행 알림이 아직 쓰이기 전이면 그 뒤에 잇는다
    let said = false;
    if (fill.announce && settled.line !== null) {
      fill.announce = false;
      const text = typeof settled.line === 'number' ? diagReadyText(fill.slots[settled.line]!.lines!) : '';
      if (text) {
        announce(text, { append: true });
        said = true;
      }
    }
    if (fill.heldLive && !said) releaseAnnounce();
  }

  /**
   * 원인·고칠 것 줄. 같은 계획·같은 실패는 캐시한다(7단계: 반사실 지목 계산이 들어가 실패 패널을 다시 열 때 지연이 생기지 않게).
   * 계획이 바뀌면(키 = 계획 JSON) 다시 계산한다.
   */
  private diagCache = new Map<string, DiagLine[]>();
  private diagPlanKey = '';
  /**
   * 진단 계측(검수 훅 __game.diagStats — 9단계 H2 지연 측정 보조, 10단계 J7 패널 먼저 표시, 11단계 K1 Worker). calls = 진단 결과를 받아 쓴 수
   * (주 스레드에서 diagnoseFailure 를 부름 + Worker 응답을 패널에 채움 — 취소·낡은 패널의 버린 응답은 세지 않음), hits = 캐시 적중 수,
   * ms·lastMs = 그 계산에 걸린 시간(합·마지막 — Worker 면 Worker 안 시간).
   * openMs = 마지막 실패 패널을 showFailure 안에서 만드는 데 걸린 시간(호환 유지 — 10단계부터는 껍데기만: 캐시 적중 항목의 줄은 포함, 미룬 진단은 제외,
   *   박 진행·그리기 제외. 9단계까지는 진단 포함이었다).
   * shellMs = 클릭(박 진행 시작, 판정 막대 '실패 원인'이면 그 클릭) → 패널 DOM(껍데기)이 들어간 때. fillMs = 클릭 → 줄 채움 끝(마지막 항목의 DOM 갱신,
   *   대기 중이면 null, 미룬 항목이 없으면 shellMs 와 같음). deferred = 마지막 패널에서 미룬 항목 수, canceled = 채우기 전에 취소된 수(누적).
   * (11단계 K1) worker = 마지막 패널의 줄을 Worker 로 채웠나(true)·동기 경로였나(false — Worker 없음·오류·기한 넘김 폴백 포함)·미룬 항목이 없었나(null),
   *   workerMs = 그 응답의 Worker 안 계산 시간(workerStructMs = 그중 구조 시뮬레이션·계획 점검), postMs = 요청을 보내는(구조화 복제) 주 스레드 시간, applyMs = 받은 줄을 패널에 넣은(주 스레드) 시간, syncCalls = 주 스레드에서 diagnoseFailure 를 부른 수(누적 —
   *   Worker 경로에서는 늘지 않음: 클릭부터 줄 채움까지 주 스레드에 진단 계산이 없다는 근거), workerCalls = Worker 가 계산해 채운 항목 수(누적),
   *   fallbacks = Worker 에서 동기 경로로 물러선 수(오류·계산 실패·기한 넘김), dropped = 버린 낡은 응답 수(누적).
   * 시간은 표시·검수용으로만 재며 진단 입력·결과에는 쓰지 않는다(결정성 그대로).
   */
  readonly diagStats: {
    calls: number;
    hits: number;
    ms: number;
    lastMs: number;
    openMs: number;
    shellMs: number;
    fillMs: number | null;
    deferred: number;
    canceled: number;
    lastKey: string;
    worker: boolean | null;
    workerMs: number | null;
    workerStructMs: number | null;
    postMs: number | null;
    applyMs: number | null;
    syncCalls: number;
    workerCalls: number;
    fallbacks: number;
    dropped: number;
    /** (12단계 L7) 마지막 패널에서 미리 진단을 어떻게 썼나: hit(바로 채움)·wait(계산 중인 같은 키를 기다림)·miss(지금 경로)·off(꺼짐·Worker 못 씀)·null(대기 항목 없음) */
    pf: 'hit' | 'wait' | 'miss' | 'off' | null;
    /** (13단계 M3) 마지막 패널(wait)에서 기다리던 미리 진단이 기한을 넘겨 패널 경로에도 보낸 때(패널을 연 뒤 ms) — 경합 없음 null */
    raceAt: number | null;
    /** (13단계 M3) 마지막 패널 경합에서 쓴 쪽: prefetch·panel(먼저 온 응답)·sync(동기 경로로 물러섬) — 경합 없음 null */
    raceWin: 'prefetch' | 'panel' | 'sync' | null;
    /** (14단계 N3) 마지막 패널이 경합 상태를 둔 쪽: wait(미리 진단이 먼저 — 13단계 M3)·miss(패널 Worker 가 먼저 — 대칭 경합)·null(경합 상태 없음 — hit·동기·미리 진단 끔) */
    raceFrom: 'wait' | 'miss' | null;
    /** (14단계 N3 (b)) 마지막 패널의 경합 기한(ms — 처음 기다린 쪽 Worker 를 못 믿으면 0, 아니면 PREFETCH_RACE_MS·검수 훅 값) — 경합 상태 없음 null */
    raceLimit: number | null;
    /** (12단계 L7) 미리 진단 계측(누적 — diagStats(true) 로 0) */
    prefetch: PrefetchStats;
  } = {
    calls: 0,
    hits: 0,
    ms: 0,
    lastMs: 0,
    openMs: 0,
    shellMs: 0,
    fillMs: null,
    deferred: 0,
    canceled: 0,
    lastKey: '',
    worker: null,
    workerMs: null,
    workerStructMs: null,
    postMs: null,
    applyMs: null,
    syncCalls: 0,
    workerCalls: 0,
    fallbacks: 0,
    dropped: 0,
    pf: null,
    raceAt: null,
    raceWin: null,
    raceFrom: null,
    raceLimit: null,
    prefetch: emptyPrefetchStats(),
  };
  /** (13단계 M3) 마지막으로 끝난 경합 — 진 쪽 응답이 늦게 오면 세기만(raceLate) */
  private raceLast: RaceLast | null = null;
  /** (11단계 K1) Worker 로 보내고 아직 응답을 받지 않은 요청(요청 id → 대기 항목). 취소하면 지운다 — 늦게 온 응답은 버려짐 */
  private diagSent = new Map<number, DiagSent>();
  /** (11단계 K1) 진단 Worker 응답·오류를 받는 처리기(무대가 바뀌면 손잡이가 새 무대의 것으로 바꿈) */
  private readonly diagHandler: DiagHandler = {
    onResponse: (r: DiagResponse, role) => this.onDiagResponse(r, role),
    onPrefetch: (r: DiagPrefetchResponse) => this.onPrefetch(r),
    onBroken: (role) => this.onDiagWorkerBroken(role),
    onStall: (role) => this.onDiagWorkerStall(role),
    onReady: (role) => {
      // 13단계 M3: 되살아난 미리 진단 Worker — 지금 계획으로 다시 미리 진단(낡았거나 없으면)
      if (role === 'prefetch' && !this.disposed) this.prefetchCheck();
    },
  };

  /**
   * (13단계 M3) 기한을 넘긴 미리 진단을 보낸 Worker 가 끝내 답하지 않음(보낸 지 DIAG_WORKER_TIMEOUT_MS — DiagWorkerClient.owe) — 곧 버리고 새 Worker·ping(12단계 L7 (b)).
   * 그 Worker 로 보낸 미리 진단은 잃음: 기다리는 패널이 있으면 미리 진단 쪽을 잃은 것으로(경합 중이면 패널 Worker 응답을, 아니면 패널 경로로).
   * (14단계 N3 (a)) 패널 Worker 도 같다 — miss 경합을 시작하면 그 요청을 보낸 때부터 지켜보고, 끝내 답하지 않으면 그 Worker 로 보낸 요청을 잃은 것으로(경합 중이면
   * 미리 진단 Worker 에 보낸 진단 요청을 기다림).
   */
  private onDiagWorkerStall(role: 'panel' | 'prefetch'): void {
    if (role === 'prefetch') {
      this.pf.req = null;
      this.diagStats.prefetch.stalls++;
    } else this.diagStats.prefetch.panelStalls++;
    this.clearSent(role);
    const fill = this.disposed ? null : this.diagFill;
    if (fill && fill.race !== null) this.raceEvent(fill, role === 'prefetch' ? 'prefetchBad' : 'panelBad');
  }

  // ───────────── 12단계 L7 (a) 미리 진단 ─────────────

  /**
   * 미리 진단 상태(무대마다). timer = 디바운스(계획이 바뀐 뒤 PREFETCH_DEBOUNCE_MS), req = 보내고 응답을 기다리는 미리 진단(보낼 때의 정규화 계획 키·
   * 시작 박 from = 커서 + 1·받아들인 실패 키·예산·보낸 시각), pred = 마지막 응답이 찾은 다음 패널 박(beat — null 이면 from 뒤 패널 없음).
   */
  private pf: {
    timer: number;
    req: { id: number; planKey: string; from: number; acked: string[]; ackKey: string; budget: number | undefined; sentAt: number } | null;
    pred: { planKey: string; from: number; ackKey: string; budget: number | undefined; beat: number | null } | null;
  } = { timer: 0, req: null, pred: null };
  /** 정규화 계획 키 메모(Session.version — 계획이 바뀔 때마다 늘어남) */
  private pfPlanMemo: { v: number; key: string | null } | null = null;

  private planKeyNow(): string | null {
    const v = this.session.version;
    if (!this.pfPlanMemo || this.pfPlanMemo.v !== v) this.pfPlanMemo = { v, key: prefetchPlanKey(this.session.plan) };
    return this.pfPlanMemo.key;
  }

  private ackKeyNow(): string[] {
    return [...this.failAck].sort();
  }

  /** 미리 진단을 쓰나: 검수 훅으로 끄지 않았고(diagPrefetch·diagWorker), 미리 진단 Worker 가 ready(L7 (b) — 확인 중·멈춤이면 보내지 않음) */
  private prefetchActive(): boolean {
    return prefetchOn && !this.disposed && !diagWorker.disabled && prefetchWorker.route() === 'worker';
  }

  /** 계획이 바뀜·예측이 낡음: 보낸 미리 진단을 취소하고 디바운스 뒤 다시 보낸다(편집 연타·끌기는 마지막 것만) */
  private schedulePrefetch(): void {
    this.cancelPrefetch();
    if (!this.prefetchActive()) return;
    this.pf.timer = window.setTimeout(() => {
      this.pf.timer = 0;
      this.sendPrefetch();
    }, PREFETCH_DEBOUNCE_MS);
  }

  /** 디바운스·보낸 미리 진단 취소(Worker 는 다음 단계에서 버림). 그 미리 진단을 기다리던 패널이 아직 같은 계획이면 지금 경로로 */
  private cancelPrefetch(): void {
    if (this.pf.timer) window.clearTimeout(this.pf.timer);
    this.pf.timer = 0;
    const req = this.pf.req;
    if (!req) return;
    this.pf.req = null;
    prefetchWorker.cancel(req.id);
    this.diagStats.prefetch.canceled++;
    // 그 미리 진단을 기다리던 패널: 미리 진단 쪽을 잃음 — 경합 중이면 패널 Worker 응답을 기다리고, 아니면 지금 경로로(패널 Worker, 보낼 수 없으면 동기.
    // 계획이 바뀐 패널(곧 닫힘)은 취소 — 13단계 M3 raceEvent 'send')
    const fill = this.diagFill;
    if (fill && fill.src === 'prefetch' && fill.reqId === req.id && fill.race !== null) this.raceEvent(fill, 'prefetchBad');
  }

  /** 미리 진단 보내기: 지금 계획·커서 다음 박부터·받아들인 실패·예산. 패널이 떠 있으면 미룬다(닫힐 때 prefetchCheck) */
  private sendPrefetch(): void {
    if (!this.prefetchActive() || this.openFail) return;
    const s = this.session;
    const planKey = this.planKeyNow();
    const st = this.diagStats.prefetch;
    if (planKey === null) {
      st.skipped++;
      return;
    }
    const acked = this.ackKeyNow();
    const from = s.cursor + 1;
    const budget = diagBudgetOverride;
    if (from > s.total) {
      this.pf.pred = { planKey, from, ackKey: acked.join(','), budget, beat: null };
      return;
    }
    const t0 = performance.now();
    // 판정 캐시에 이미 있는 앞부분(1..k박 보고서·k박 끝 상태)을 함께 보내 Worker 가 그 뒤부터만 판정(패널 요청이 보고서를 보내는 것과 같음 — 같은 값)
    const k = s.computedUntil;
    const base = k > 0 ? { reports: s.reports().slice(0, k) as BeatReport[], state: s.stateAt(k) } : undefined;
    const id = prefetchWorker.prefetch({ levelId: this.level.id, plan: s.plan, from, acked, budget, base });
    st.postMs = performance.now() - t0;
    if (id === null) return;
    this.pf.req = { id, planKey, from, acked, ackKey: acked.join(','), budget, sentAt: performance.now() };
    this.pf.pred = null;
    st.sent++;
  }

  /** 커서가 움직임·패널 닫힘·'계속 보기': 예측(보낸 미리 진단 또는 마지막 결과)이 낡았으면 다시(a11y.ts prefetchStale) */
  private prefetchCheck(): void {
    if (!this.prefetchActive() || this.openFail || this.pf.timer) return;
    const planKey = this.planKeyNow();
    const now = { cursor: this.session.cursor, ackKey: this.ackKeyNow().join(',') };
    const cur = this.pf.req ?? this.pf.pred;
    if (cur && cur.planKey === planKey && cur.budget === diagBudgetOverride && !prefetchStale(cur, now)) return;
    this.schedulePrefetch();
  }

  /** 미리 진단 응답: 보낸 것이면 키를 주 스레드에서 다시 만들어 맞춰 보고(어긋나면 쓰지 않음) 캐시에 넣는다. 그 미리 진단을 기다리던 패널이 있으면 채운다 */
  private onPrefetch(r: DiagPrefetchResponse): void {
    const st = this.diagStats.prefetch;
    const req = this.pf.req;
    if (!r || typeof r !== 'object' || !req || r.id !== req.id || this.disposed) {
      st.dropped++;
      return;
    }
    this.pf.req = null;
    st.lastMs = typeof r.ms === 'number' ? r.ms : null;
    st.lastSimMs = typeof r.simMs === 'number' ? r.simMs : null;
    st.lastStructMs = typeof r.structMs === 'number' ? r.structMs : null;
    st.lastDiagMs = typeof r.diagMs === 'number' ? r.diagMs : null;
    st.lastWallMs = performance.now() - req.sentAt;
    let key: string | null = null;
    let entry: PrefetchEntry | null = null;
    const base = { planKey: req.planKey, from: req.from, ackKey: req.ackKey, budget: req.budget };
    if (r.ok && r.beat === null) {
      st.done++;
      st.lastBeat = null;
      this.pf.pred = { ...base, beat: null };
    } else if (r.ok && typeof r.beat === 'number' && Array.isArray(r.failures) && r.failures.length > 0 && diagResponseValid(r.lines, r.failures.length)) {
      key = prefetchKey({ levelId: this.level.id, planKey: req.planKey, beat: r.beat, failures: r.failures, budget: req.budget });
      if (key === r.key) {
        entry = { lines: r.lines!, ms: typeof r.diagMs === 'number' ? r.diagMs : r.ms };
        lruPut(prefetchCache, key, entry, PREFETCH_CACHE_MAX);
        st.done++;
        st.lastBeat = r.beat;
        this.pf.pred = { ...base, beat: r.beat };
      } else {
        st.mismatches++;
        this.pf.pred = null;
      }
    } else {
      st.errors++;
      this.pf.pred = null;
    }
    // 13단계 M3: 진 쪽(패널 Worker 가 먼저 채운 경합)의 미리 진단이 늦게 옴 — 패널에 넣지 않음(미리 진단 캐시에는 위에서 넣음 — 같은 키·같은 줄)
    if (this.raceLast && this.raceLast.prefetchId === r.id && this.raceLast.win !== 'prefetch') {
      st.raceLate++;
      this.raceLast.prefetchId = null;
    }
    // 이 미리 진단을 기다리던 패널: 키가 같으면 그 줄로, 아니면(있을 수 없지만 — 판정·대기 항목이 어긋남) 지금 경로로(13단계 M3 경합 상태 전이 — 이미 패널 Worker 에도
    // 보냈으면 그 응답을 기다림)
    const fill = this.diagFill;
    if (!fill || fill.src !== 'prefetch' || fill.reqId !== r.id || fill.race === null) return;
    if (entry && key !== null && key === fill.pfKey) this.raceEvent(fill, 'prefetchOk', undefined, entry);
    else {
      st.mismatches++;
      this.raceEvent(fill, 'prefetchBad');
    }
  }

  /**
   * 패널이 열릴 때 미리 진단 보기(a11y.ts prefetchUse): 키 = 레벨 id·정규화 계획·실패 박·대기 항목·예산. 결과가 있으면 hit, 계산 중인 미리 진단이
   * 같은 키를 계산하는 중이면(그 미리 진단의 from·받아들인 실패로 지금 판정 보고서에서 다음 패널을 찾아 — a11y.ts nextPanel, Worker 와 같은 함수 — 같은 박·항목) wait,
   * 아니면 miss(계산 중인 다른 미리 진단·디바운스는 취소 — 패널 계산과 CPU 를 다투지 않게, 패널이 닫히면 다시 봄).
   */
  private prefetchLookup(
    beat: number,
    failures: FailRecord[],
  ): { use: 'hit' | 'wait' | 'miss' | 'off'; key: string | null; entry?: PrefetchEntry; id?: number; sentAt?: number } {
    const st = this.diagStats.prefetch;
    if (!this.prefetchActive()) return { use: 'off', key: null };
    if (this.pf.timer) {
      window.clearTimeout(this.pf.timer);
      this.pf.timer = 0;
    }
    const planKey = this.planKeyNow();
    const budget = diagBudgetOverride;
    const key = planKey === null ? null : prefetchKey({ levelId: this.level.id, planKey, beat, failures, budget });
    let inflight: string | null = null;
    const req = this.pf.req;
    if (key !== null && req && req.planKey === planKey && req.budget === budget) {
      // 응답 기한을 넘긴 미리 진단은 기다리지 않는다(멈춘 Worker — 12단계 L7 (b): 짝까지 확인하고 이 패널은 지금 경로)
      if (performance.now() - req.sentAt > DIAG_WORKER_TIMEOUT_MS) {
        this.pf.req = null;
        prefetchWorker.timeout();
      } else {
        const exp = nextPanel(this.session.reports().slice(0, beat), req.from, req.acked);
        if (exp && exp.beat === beat) inflight = prefetchKey({ levelId: this.level.id, planKey, beat, failures: exp.failures, budget: req.budget });
      }
    }
    const use = prefetchUse(key, (k) => prefetchCache.has(k), inflight);
    if (use === 'hit') {
      st.hits++;
      return { use, key, entry: lruGet(prefetchCache, key!)! };
    }
    if (use === 'wait') {
      st.waits++;
      return { use, key, id: req!.id, sentAt: req!.sentAt };
    }
    st.misses++;
    if (this.pf.pred && this.pf.pred.planKey === planKey && this.pf.pred.beat !== null) st.mismatches++;
    if (this.pf.req) this.cancelPrefetch();
    return { use, key };
  }

  /** (12단계 L7 검수 훅) 미리 진단 상태 */
  diagPrefetchInfo(): {
    on: boolean;
    active: boolean;
    state: 'off' | 'debounce' | 'pending' | 'ready' | 'idle';
    req: { id: number; from: number; acked: number; ageMs: number } | null;
    pred: { from: number; beat: number | null } | null;
    cache: number;
    worker: ReturnType<DiagWorkerClient['info']>;
    stats: PrefetchStats;
    race: {
      limitMs: number;
      fill: WaitRace | null;
      raced: boolean;
      raceId: number | null;
      waitMs: number | null;
      last: RaceLast | null;
      /** (14단계 N3) 지금 패널이 경합 상태를 둔 쪽(wait·miss)·경합으로 미리 진단 Worker 에 보낸 진단 요청 id·이 패널에 건 기한(ms) */
      from: 'wait' | 'miss' | null;
      altId: number | null;
      limitNow: number | null;
      /** (14단계 N3 (b)) 지금 처음 기다리면 걸 기한 — wait 패널(미리 진단 Worker)·miss 패널(패널 Worker). 못 믿는 Worker(distrusted 또는 owing)면 0 */
      next: { wait: number; miss: number };
      distrusted: { panel: boolean; prefetch: boolean };
    };
  } {
    const active = this.prefetchActive();
    const req = this.pf.req;
    const pred = this.pf.pred;
    const state = !active ? 'off' : this.pf.timer ? 'debounce' : req ? 'pending' : pred ? 'ready' : 'idle';
    const fill = this.diagFill;
    const rf = fill && fill.race !== null ? fill : null;
    return {
      on: prefetchOn,
      active,
      state,
      req: req ? { id: req.id, from: req.from, acked: req.acked.length, ageMs: Math.round(performance.now() - req.sentAt) } : null,
      pred: pred ? { from: pred.from, beat: pred.beat } : null,
      cache: prefetchCache.size,
      worker: prefetchWorker.info(),
      stats: { ...this.diagStats.prefetch },
      // 13단계 M3: 기한(ms)·지금 패널의 경합 상태(wait·race·panel·done — 미리 진단을 기다리지 않는 패널이면 null)·경합으로 보낸 패널 요청 id·연 뒤 ms·마지막 경합
      race: {
        limitMs: prefetchRaceMs,
        fill: rf ? rf.race : null,
        raced: rf ? rf.raced : false,
        raceId: rf ? rf.raceId : null,
        waitMs: rf ? Math.round(performance.now() - rf.openAt) : null,
        last: this.raceLast ? { ...this.raceLast } : null,
        from: rf ? (rf.src === 'prefetch' ? 'wait' : 'miss') : null,
        altId: rf ? rf.altId : null,
        limitNow: rf ? rf.raceLimit : null,
        next: { wait: raceLimitMs(prefetchWorker.distrusted || prefetchWorker.owing, prefetchRaceMs), miss: raceLimitMs(diagWorker.distrusted || diagWorker.owing, prefetchRaceMs) },
        distrusted: { panel: diagWorker.distrusted, prefetch: prefetchWorker.distrusted },
      },
    };
  }

  /** (13단계 M3 측정 훅 __game.diagRace) 미리 진단 기한 덮어쓰기(ms, null = PREFETCH_RACE_MS) — 다음 패널부터. 돌려주는 값 = 지금 값 */
  setDiagRace(ms?: number | null): number {
    if (ms === null) prefetchRaceMs = PREFETCH_RACE_MS;
    else if (typeof ms === 'number' && Number.isFinite(ms) && ms >= 0) prefetchRaceMs = Math.min(ms, 60000);
    return prefetchRaceMs;
  }

  /** (12단계 L7 검수 훅) diagStats(true) — 미리 진단 계측도 0 으로(새 객체 — 앞서 읽은 값은 그대로) */
  resetPrefetchStats(): void {
    this.diagStats.prefetch = emptyPrefetchStats();
    this.diagStats.pf = null;
    this.diagStats.raceAt = null;
    this.diagStats.raceWin = null;
    this.diagStats.raceFrom = null;
    this.diagStats.raceLimit = null;
  }

  /** (12단계 L7 검수 훅) 미리 진단 켜기·끄기 — 끄면 보낸 것을 취소하고 다음 패널부터 11단계 K1 경로, 켜면 지금 계획으로 다시 미리 진단. clear = 결과 캐시 비움 */
  setDiagPrefetch(on: boolean, clear = false): void {
    prefetchOn = on;
    prefetchWorker.disabled = !on;
    if (clear) prefetchCache.clear();
    this.pf.pred = null;
    if (on) {
      prefetchWorker.ensure(this.level.id);
      this.schedulePrefetch();
    } else this.cancelPrefetch();
  }

  /**
   * 진단 캐시 키와 입력: 진단 입력은 그 실패 박까지의 판정으로 고정한다(9단계 H2): 처음 뜬 패널(판정 = 실패 박까지)과, '계속 보기' 뒤 다시 연 패널·
   * 결과 창의 첫 실패 줄이 같은 입력·같은 캐시 키 — 진행한 박 수에 따라 다시 계산하거나 다른 문구를 내지 않는다
   * (8단계 말뭉치 152 패널에서 전체 판정·실패 박까지 판정의 진단 줄은 모두 같았다 — 입력 고정은 앞으로의 진단 변경에도 결과를 묶어 둔다).
   * 10단계 J7: 줄을 미뤄 채워도(그 사이 '한 박'으로 더 진행해도) 같은 입력이다. 계획이 바뀌었으면 캐시를 비운다.
   */
  private diagInput(f: FailRecord): { key: string; reports: readonly BeatReport[] } {
    const s = this.session;
    const planKey = JSON.stringify(s.plan.entries);
    if (planKey !== this.diagPlanKey) {
      this.diagPlanKey = planKey;
      this.diagCache.clear();
    }
    const all = s.reports();
    const reports = all.length > f.beat ? all.slice(0, f.beat) : all;
    return { key: `${reports.length}|${f.beat}|${f.reason}|${f.actorId ?? ''}|${f.roleId ?? ''}|${f.message}`, reports };
  }

  /** 이 실패의 진단 줄이 캐시에 있나(계산하지 않음 — 실패 패널이 바로 채울지 정함, 10단계 J7) */
  private diagCached(f: FailRecord): boolean {
    try {
      return this.diagCache.has(this.diagInput(f).key);
    } catch {
      return false;
    }
  }

  private diag(f: FailRecord): DiagLine[] {
    try {
      const s = this.session;
      const { key, reports } = this.diagInput(f);
      const hit = this.diagCache.get(key);
      const st = this.diagStats;
      st.lastKey = key;
      if (hit) {
        st.hits++;
        return hit;
      }
      const t0 = performance.now();
      const lines = diagnoseFailure(
        this.level,
        f,
        { reports, struct: s.struct, plan: s.plan, issues: s.issues },
        diagBudgetOverride !== undefined ? { budget: diagBudgetOverride } : undefined,
      );
      st.lastMs = performance.now() - t0;
      st.ms += st.lastMs;
      st.calls++;
      st.syncCalls++;
      this.diagCache.set(key, lines);
      return lines;
    } catch {
      return [];
    }
  }

  /** (11단계 K1) Worker 가 계산한 줄을 받아 캐시에 넣는다(같은 키 — 다시 열면 바로). 계측은 Worker 안 시간을 항목 수로 나눠 더함 */
  private takeDiag(f: FailRecord, lines: DiagLine[], share = (this.diagStats.workerMs ?? 0) / Math.max(1, this.diagStats.deferred)): DiagLine[] {
    const st = this.diagStats;
    try {
      const { key } = this.diagInput(f);
      st.lastKey = key;
      this.diagCache.set(key, lines);
    } catch {
      // 캐시만 못 함 — 줄은 그대로 씀
    }
    st.calls++;
    st.workerCalls++;
    st.lastMs = share;
    st.ms += share;
    return lines;
  }

  /** (11단계 K1 검수 훅) 진단 경로·Worker 상태 */
  diagWorkerInfo(): ReturnType<DiagWorkerClient['info']> & { budget: number | null; prefetch: ReturnType<DiagWorkerClient['info']> } {
    return { ...diagWorker.info(), budget: diagBudgetOverride ?? null, prefetch: prefetchWorker.info() };
  }

  /** (11단계 K1 검수 훅) Worker 경로 끄기·켜기(동기 경로와 비교) — 끄면 다음 패널부터 동기 경로 */
  setDiagWorker(on: boolean): void {
    diagWorker.disabled = !on;
    // 12단계 L7: 미리 진단도 Worker 계산이라 함께 끈다(끄면 동기 경로 — 같은 줄인지 비교용)
    if (on) {
      diagWorker.ensure(this.level.id);
      this.schedulePrefetch();
    } else this.cancelPrefetch();
  }

  /** (11단계 K1 검수 훅) 계산된 줄을 넣기 전 기다림(ms, 0 = 없음) — 채우는 중 탭·클릭·키를 사람 반응 시간으로 점검할 때. 돌려주는 값 = 지금 값 */
  setDiagHold(ms?: number): number {
    if (typeof ms === 'number') diagHoldMs = Number.isFinite(ms) && ms > 0 ? Math.min(ms, 10000) : 0;
    return diagHoldMs;
  }

  /** (11단계 K2 측정 훅) 패널 예산 덮어쓰기(null = DIAG_PANEL_BUDGET) — 진단 캐시를 비운다(결과가 예산에 따라 다름) */
  setDiagBudget(n: number | null): void {
    diagBudgetOverride = typeof n === 'number' && n > 0 ? n : undefined;
    this.diagCache.clear();
    this.diagPlanKey = '';
    // 12단계 L7: 미리 진단 결과도 비우고(진단 캐시를 비우는 훅 — 다음 패널은 다시 계산) 지금 예산으로 다시 미리 진단
    prefetchCache.clear();
    this.pf.pred = null;
    this.schedulePrefetch();
  }

  /**
   * 원인·고칠 것 줄(박 보기 버튼 포함) — 결과 창의 첫 실패 줄은 지금처럼 바로 계산해 그린다.
   * 재재검수 O-112: 이 줄의 'N박 보기'는 그 실패 박(결과 창 첫 실패 F)을 실패 맥락으로 넘긴다(결과 창 '↺ 리허설 복원…' 기본값과 같은 F)
   */
  private diagList(f: FailRecord): HTMLElement | null {
    return this.diagListOf(this.diag(f), f.beat);
  }

  /** 줄 목록(줄이 없으면 null). failBeat = 이 줄이 놓인 실패 패널의 박·결과 창 첫 실패 박('N박 보기'의 실패 맥락 — O-112) */
  private diagListOf(all: DiagLine[], failBeat: number | null): HTMLElement | null {
    if (!all.length) return null;
    return h('ul', { class: 'diag-list', 'data-testid': 'diag-list' }, this.diagItems(all, failBeat));
  }

  /**
   * 원인·고칠 것 줄 항목(박 보기 버튼 포함). 표시 순서(E3-9, O-16): 첫 '고칠 것' → 원인들 → 나머지 고칠 것 —
   * 세로 휴대폰에서 첫 고칠 것과 그 [N박 보기]가 패널 스크롤 없이 보이게(DOM 순서 = 읽기·Tab 순서도 같음).
   * 15단계 [V6]: 첫 고칠 것의 '함께 고칠 것' 줄(배우가 다른 둘째 편집)은 첫 고칠 것 바로 다음(diagDisplayOrder — 원인들 앞).
   * 재재검수 O-112: failBeat = 이 줄이 놓인 실패 원인 패널의 박(또는 결과 창 첫 실패 박) — [N박 보기]가 jumpTo 에 실패 맥락으로 넘긴다.
   */
  private diagItems(all: DiagLine[], failBeat: number | null): HTMLElement[] {
    const lines = diagDisplayOrder(all).map((i) => all[i]!);
    const lead = all.find((d) => d.kind === 'fix') ?? null;
    // 15단계 [V6]: 첫 고칠 것 바로 다음에 놓인 '함께 고칠 것' 줄(그 처방의 다른 배우 편집)은 첫 고칠 것과 같은 처방임을 보이게(partner)
    const partners = new Set<DiagLine>();
    if (lead && lines[0] === lead) for (let i = 1; i < lines.length && lines[i]!.kind === 'fix' && isPartnerLine(lines[i]!.text); i++) partners.add(lines[i]!);
    return lines.map((d) => {
      const li = h(
        'li',
        { class: `diag ${d.kind}${d === lead ? ' lead' : ''}${partners.has(d) ? ' partner' : ''}` },
        h('span', { class: 'dmark', 'aria-hidden': 'true' }, d.kind === 'cause' ? '원인' : '고칠 것'),
        h('span', { class: 'dtext' }, d.text),
      );
      if (d.beat !== null && d.beat >= 1 && d.beat <= this.level.totalBeats) {
        const b = h('button', { class: 'chip go', type: 'button', 'data-testid': `diag-go-${d.beat}` }, `${d.beat}박 보기`);
        b.addEventListener('click', () => this.jumpTo(d.beat!, d.actorId, failBeat));
        li.appendChild(b);
      }
      return li;
    });
  }

  /**
   * 원인 박으로 가기: 진행한 박이면 세부 자세 검사, 그 배우를 골라 그 박 계획을 연다.
   * failBeat = [N박 보기]가 놓인 실패 원인 패널의 박·결과 창 첫 실패 박(재재검수 O-112 실패 맥락 — 없으면 null).
   * 지금 커서가 잠겼으면(마지막 퇴장 뒤 — RV2) 그 박은 읽기만이고, 실패 맥락을 기억해 잠금 칩·안내·복원 창 기본값을 그 패널 기본 박 D 로 맞춘다(O-112).
   * 초점(O-115): 잠긴 커서에서 배우의 행동 바를 열면 키보드·마우스·터치 모두 잠금 칩 '↺ {D}박으로 복원…'으로(a11y.ts jumpFocusPlan),
   * 잠기지 않은 커서는 지금 그대로(키보드면 분류 버튼).
   */
  jumpTo(beat: number, actorId: ActorId | null, failBeat: number | null = null): void {
    const s = this.session;
    const kb = keyboardFocused(document.activeElement);
    this.pause();
    this.closeOverlay();
    // RV2: 지금 커서가 잠겼으면(마지막 퇴장 뒤) 그 박은 읽기만 — 고치려면 먼저 잠기기 전 박으로 복원
    const lockAt = this.cursorLocked() ? s.state.lastExitBeat : null;
    // 키보드로 [N박 보기]를 눌렀으면 그 배우의 행동 바(분류 버튼)로 초점을 옮긴다 — 없으면 창을 연 요소에 남음.
    // O-115: 잠긴 커서면 입력과 상관없이 잠금 칩으로(못 찾거나 배우 없는 줄이면 BODY 대신 진행 조작 줄 버튼)
    const fp = jumpFocusPlan({ locked: lockAt !== null, hasActor: !!actorId, keyboard: kb });
    if (fp.intent) this.focusIntent = fp.intent;
    this.jumpFocusGuard = fp.guard;
    s.ensure(Math.min(beat, s.total));
    const rep = s.report(beat);
    this.inspect = rep && beat <= s.cursor ? { beat, q: this.worstQ(rep) } : null;
    if (rep && (rep.errorAdded || rep.exposureAdded || rep.failures.length)) this.guides = true;
    if (actorId) {
      this.selectedActor = actorId;
      this.pick = { ...emptyPick(), gait: this.pick.gait };
      const entry = getAction(s.plan, beat, actorId);
      if (entry) this.pick = { ...emptyPick(), category: categoryOf(entry), sub: this.subFor(entry) };
      this.pending = null;
      this.canvasFocus = -1;
      this.listOpen = false;
    }
    s.setPlanBeat(beat);
    // O-112: 실패 맥락(그 패널 박 F·복원 기본 박 D) — 잠긴 커서에서 실패 패널·결과 창의 [N박 보기]일 때만. 실패 맥락 없는 보기는 지운다
    this.lockFail = lockedFailContext(failBeat, s.cursor, lockAt);
    const nm = actorId ? this.level.actors.find((a) => a.id === actorId)?.name ?? '' : '';
    if (actorId && lockAt !== null) {
      const d = lockRestoreTarget(this.lockFail, s.cursor, lockAt).beat;
      this.showFlash(lockedJumpText({ beat, actorName: nm, lockAt, restoreBeat: d }), 5000, 'info', true);
    } else if (actorId) this.showFlash(`${beat}박 ${nm}: 이 박 계획을 고친 뒤 ‘한 박’으로 다시 확인`, 5000, 'info');
    else toast(`${beat}박 — 세부 자세(누락·돌출·노출)를 확인하세요`, 3000);
    if (!this.isWide()) {
      const r = this.panels.screen.getBoundingClientRect();
      if (r.top < 0) window.scrollBy({ top: r.top - 6, behavior: this.reduceMotion ? 'auto' : 'smooth' });
    }
    this.invalidate(true);
  }

  /**
   * 리허설 복원 창. why = 'lock' 이면 잠긴 커서의 행동 바에서 연 것(RV2 — 기본값 = 마지막 퇴장 직전 박, 빠른 칸 이름 '잠기기 전').
   * 재재검수 O-112: 잠금 칩은 같은 커서의 실패 맥락이 있으면 defaultBeat = 그 실패 박 F 를 넘긴다(기본값 = 그 패널 복원 기본 박 D, 빠른 칸 '잠기기 전(L−1박)'은 그대로).
   * 재검수 RV6: 여는 순간 떠 있던 창으로 연 화면을 기억한다(a11y.ts restoreOrigin). '취소'·Esc·바깥 탭은 그 화면으로 돌아가고
   * (결과 창 → 같은 결과 창, 실패 원인 패널 → 그 박의 패널 — 진단 캐시로 바로 채움, 메뉴·잠금 이유 → 닫기만), 확정한 커서가 마지막 박이면
   * 결과 창을 다시 연다(restoreReturn — resultDue 와 같은 기준). RV7: 재생 중에 열면(메뉴 경유 포함) 먼저 멈추고, 취소해도 다시 재생하지 않는다.
   */
  openRestore(defaultBeat?: number, why: 'fail' | 'lock' = 'fail'): void {
    const s = this.session;
    if (this.playing) this.pause();
    // 연 화면은 overlay() 가 창을 바꾸기 전에 본다(지금 떠 있는 실패 패널·결과 창)
    const origin = restoreOrigin({
      failBeat: this.openFailShown() ? this.openFail!.beat : null,
      resultOpen: !!this.elOverlay.querySelector('[data-testid="result"]'),
      why,
    });
    const max = Math.max(0, s.cursor);
    // RV2: 지금 커서가 잠겼으면(마지막 퇴장 뒤) 그 박 이후로 복원해도 여전히 읽기 전용 — 고를 박이 잠긴 박인지 알리고 '잠기기 전' 빠른 칸을 둔다
    const lockAt = s.state.locked ? s.state.lastExitBeat : null;
    // 기본값 = 직전 박(커서 이하), 잠긴 커서면 잠기기 전 박까지 — 실패 패널 꼬리 문구(RV9 failTail)의 '기본 N박'과 같은 식(a11y.ts restoreDefaultBeat)
    let pickB = restoreDefaultBeat(defaultBeat, s.cursor, lockAt);
    const out = h('output', { class: 'restore-out', 'data-testid': 'restore-out' });
    const range = h('input', { type: 'range', min: '0', max: String(max), value: String(pickB), 'aria-label': '되돌릴 박', 'data-testid': 'restore-range' }) as HTMLInputElement;
    const trunc = h('input', { type: 'checkbox', id: 'restore-trunc', 'data-testid': 'restore-trunc' }) as HTMLInputElement;
    const upd = () => {
      pickB = Number(range.value);
      out.textContent = `${pickB}박 끝 (${clockLabel(this.level, pickB)})으로 되돌리기${lockAt !== null && pickB >= lockAt ? ` — 🔒 ${lockAt}박 마지막 퇴장 뒤라 계획은 읽기만` : ''}`;
      // 슬라이더 값을 숫자만이 아니라 박·시각으로 읽게(O-18)
      range.setAttribute('aria-valuetext', `${pickB}박 끝, ${clockLabel(this.level, pickB)}`);
    };
    range.addEventListener('input', upd);
    upd();
    const quick = h('div', { class: 'row wrap' });
    const quicks: Array<[string, number]> = [['처음(0박)', 0]];
    if (defaultBeat && why === 'fail') quicks.push([`실패 직전(${Math.max(0, defaultBeat - 1)}박)`, Math.max(0, defaultBeat - 1)]);
    if (lockAt !== null && lockAt - 1 >= 0 && lockAt - 1 < max) quicks.push([`잠기기 전(${lockAt - 1}박)`, lockAt - 1]);
    for (const a of this.level.actors) if (a.deadlineBeat !== null && a.deadlineBeat < max) quicks.push([`${a.name} 마감 전(${a.deadlineBeat - 1}박)`, a.deadlineBeat - 1]);
    for (const [label, b] of quicks) {
      const btn = h('button', { class: 'chip', type: 'button' }, label);
      btn.addEventListener('click', () => {
        range.value = String(Math.max(0, Math.min(max, b)));
        upd();
      });
      quick.appendChild(btn);
    }
    const ok = h('button', { class: 'btn primary', type: 'button', 'data-testid': 'btn-restore-ok' }, '↺ 이 박으로 복원');
    ok.addEventListener('click', () => {
      const ret = this.overlayReturn;
      this.closeOverlay();
      this.inspect = null;
      this.pause();
      if (trunc.checked) s.setPlan(truncatePlan(s.plan, pickB), pickB + 1);
      s.goto(pickB);
      this.failPanelBeat = null;
      this.resultShown = false;
      toast(`${pickB}박으로 리허설 복원${trunc.checked ? ' — 이후 계획 지움' : ''}`);
      // RV6: 마지막 박으로 복원했으면 그 결과 창(한 박·재생으로 닿은 것과 같은 창 — 성공이면 '다음 무대'). 닫으면 초점은 복원 창을 연 요소로
      if (restoreReturn(origin, { confirmed: true, cursor: s.cursor, total: s.total }) === 'result') {
        this.showResult();
        if (ret) this.overlayReturn = ret;
      }
      this.invalidate(true);
    });
    // RV6: 취소('취소'·Esc·바깥 탭) = 연 화면으로. 창을 바꿔 열므로(overlay — 창 안에서 다른 창) 초점 되돌릴 곳은 처음 연 요소 그대로
    const back = () => {
      const to = restoreReturn(origin, { confirmed: false, cursor: s.cursor, total: s.total });
      if (to === 'result') this.showResult();
      else if (to === 'fail' && origin.kind === 'fail') this.showFailure(origin.beat, performance.now());
      else this.closeOverlay();
    };
    const cancel = h('button', { class: 'btn ghost', type: 'button', 'data-testid': 'btn-restore-cancel' }, '취소');
    cancel.addEventListener('click', back);
    this.overlay(
      h(
        'div',
        { class: 'card', role: 'dialog', 'aria-label': '리허설 복원', 'data-testid': 'restore-panel' },
        h('h2', null, '리허설 복원'),
        h('p', { class: 'muted' }, '되돌릴 박을 고르세요. 계획은 그대로 두고 그 박부터 다시 고칠 수 있습니다.'),
        range,
        out,
        quick,
        h('label', { class: 'check', for: 'restore-trunc' }, trunc, ' 그 박 이후 계획 지우기'),
        h('div', { class: 'row' }, ok, cancel),
      ),
      true,
      'skip',
      undefined,
      back,
    );
  }

  showResult(): void {
    const s = this.session;
    const L = this.level;
    this.resultShown = true;
    const o = s.outcome();
    const bus = L.busBeat !== null;
    if (o.success) this.host.store.markCleared(L.id);
    const rows = L.actors.map((a) => {
      const eb = o.exitBeats[a.id];
      const b = o.boarded[a.id];
      return h(
        'tr',
        null,
        h('th', { scope: 'row' }, h('span', { class: `glyph shape-${actorShape(L, a.id)}`, style: { background: a.color } }, a.glyph), ` ${a.name}`),
        h('td', null, eb !== null ? `${eb}박` : '—'),
        h('td', null, eb !== null ? clockLabel(L, eb) : '—'),
        h('td', null, a.deadlineBeat === null ? '의무 없음' : b === true ? (bus ? '✓ 탑승' : '✓ 제때') : bus ? '✕ 놓침' : '✕ 늦음'),
      );
    });
    const replay = h('button', { class: 'btn', type: 'button', 'data-testid': 'btn-result-replay' }, '⏵ 처음부터 관람');
    replay.addEventListener('click', () => {
      this.closeOverlay();
      s.goto(0);
      this.play();
    });
    const fix = h('button', { class: 'btn', type: 'button', 'data-testid': 'btn-result-fix' }, '↺ 리허설 복원…');
    fix.addEventListener('click', () => this.openRestore(o.failures[0]?.beat ?? s.cursor));
    const next = this.host.nextLevelId(L.id);
    const nextB = next
      ? (() => {
          const b = h('button', { class: 'btn primary', type: 'button', 'data-testid': 'btn-result-next' }, '다음 무대 ▶');
          b.addEventListener('click', () => this.host.startLevel(next, { tutorial: true }));
          return b;
        })()
      : null;
    const title = h('button', { class: 'btn ghost', type: 'button', 'data-testid': 'btn-result-title' }, '처음 화면');
    title.addEventListener('click', () => this.host.goTitle());
    const fails = o.failures.slice(0, 6).map((f, i) =>
      h('li', null, h('div', null, `✕ ${f.beat}박 ${failLabel(L, f.reason)} — ${f.message}`), i === 0 ? [this.diagList(f), this.failPanelOpener(f.beat)] : null),
    );
    const card = h(
      'div',
      { class: `card result-card ${o.success ? 'win' : 'lose'}`, role: 'dialog', 'aria-label': '결과', 'data-testid': 'result' },
      h('h2', null, o.success ? (bus ? '🎉 성공 — 용은 막차를 탔다' : `🎉 리허설 통과 — ${L.title}`) : '✕ 실패'),
      o.success ? h('p', null, this.successText(o)) : h('p', null, '어느 배우·어느 박을 고칠지 아래 기록과 타임라인 ✕ 칸을 보세요.'),
      h(
        'table',
        { class: 'result-table' },
        h('thead', null, h('tr', null, h('th', null, '배우'), h('th', null, '퇴장 박'), h('th', null, '시각'), h('th', null, bus ? '탑승' : '마감'))),
        h('tbody', null, rows),
      ),
      h(
        'p',
        { class: 'result-stats' },
        `의심 최종 ${o.suspicionFinal} / 최고 ${o.suspicionPeak} (한도 ${L.suspicionLimit})`,
        L.bow ? ` · 인사 ${o.bowCount}회${o.earlyBows ? ` · 이른 인사 ${o.earlyBows}회` : ''} (기준: ${L.bow.windowStart}~${L.bow.windowEnd}박 정확히 1회)` : '',
      ),
      fails.length ? h('ul', { class: 'fail-list' }, fails) : null,
      h('div', { class: 'row wrap' }, nextB, replay, fix, title),
    );
    this.overlay(card, true, 'step');
    this.invalidate(true);
  }

  /** 성공 문구: 종합 무대는 차창 장면, 리허설은 배운 것 */
  private successText(o: DisplayOutcomeLike): string {
    const L = this.level;
    const riders = L.actors.filter((a) => o.boarded[a.id] === true).map((a) => a.name);
    if (L.busBeat !== null) {
      const who = riders.length === L.actors.length ? `${riders.join('·')} 세 배우가` : `${riders.join('·')}이(가)`;
      return `${who} 같은 차창 밖으로, 자기 없이 인사하는 용을 봅니다. 장치만으로 ${L.totalBeats}박까지 공연이 이어졌습니다.`;
    }
    const exited = L.actors.filter((a) => o.exitBeats[a.id] !== null).map((a) => `${a.name}(${o.exitBeats[a.id]}박)`);
    return `${exited.length ? exited.join('·') + ' 퇴장 — ' : ''}남은 ${L.totalBeats}박까지 장치가 공연을 이어갔습니다.`;
  }

  /** 무대 소개·할 일 카드(처음 들어올 때 한 번, 메뉴에서 다시) */
  openBriefing(first: boolean): void {
    const L = this.level;
    const rows = L.actors.map((a) =>
      h(
        'tr',
        null,
        h('th', { scope: 'row' }, h('span', { class: `glyph shape-${actorShape(L, a.id)}`, style: { background: a.color } }, a.glyph), ` ${a.name}`),
        h('td', null, a.roleId ? `${roleName(L, a.roleId)} 역` : '역할 없음'),
        h('td', null, a.deadlineBeat !== null ? `${a.deadlineBeat}박 ${clockLabel(L, a.deadlineBeat)}` : '퇴장 의무 없음'),
        h('td', { class: 'muted wide-only' }, a.afterExit ? `${a.afterExit.label} ${a.afterExit.seconds}초` : '—'),
      ),
    );
    const start = h('button', { class: 'btn primary', type: 'button', 'data-testid': 'btn-briefing-start' }, first ? '시작' : '닫기');
    start.addEventListener('click', () => this.closeOverlay());
    this.overlay(
      h(
        'div',
        { class: 'card briefing-card', role: 'dialog', 'aria-label': `${L.title} 소개`, 'data-testid': 'briefing' },
        h('h2', null, L.kind === 'main' && L.title === '종합 무대' ? '종합 무대' : `${L.kind === 'main' ? '종합 무대' : `리허설 ${L.order}`} · ${L.title}`),
        L.subtitle ? h('p', { class: 'muted small' }, L.subtitle) : null,
        h('ol', { class: 'briefing-list' }, L.briefing.map((t) => h('li', null, t))),
        h(
          'table',
          { class: 'result-table' },
          h('thead', null, h('tr', null, h('th', null, '배우'), h('th', null, '역'), h('th', null, '출구 마감'), h('th', { class: 'wide-only' }, '출구 뒤'))),
          h('tbody', null, rows),
        ),
        h('h3', { class: 'sec small' }, '할 일 (지금 계획 기준)'),
        this.goalsList(),
        h('p', { class: 'muted small' }, '게임은 계획하는 동안 멈춰 있습니다. 배우나 장치를 탭해 박마다 행동을 예약하고 ‘한 박’·‘재생’으로 확인하세요.'),
        h('div', { class: 'row sticky-foot' }, start),
      ),
    );
    if (first) this.host.store.setTutorialDone(L.id);
  }

  openMenu(): void {
    const s = this.session;
    const L = this.level;
    const btn = (label: string, testid: string, fn: () => void, cls = 'btn') => {
      const b = h('button', { class: cls, type: 'button', 'data-testid': testid }, label);
      b.addEventListener('click', fn);
      return b;
    };
    const sound = this.host.store.extras.sound;
    const items: HTMLElement[] = [
      btn('↺ 리허설 복원…', 'menu-restore', () => this.openRestore(s.cursor + 1)),
      btn('⇅ 계획 내보내기 / 가져오기', 'menu-export', () => this.openExport()),
      btn(sound ? '🔊 박 소리 끄기' : '🔈 박 소리 켜기', 'menu-sound', () => {
        this.host.store.setExtras({ sound: !sound });
        if (!sound) click('accent');
        this.closeOverlay();
      }),
      btn(this.reduceMotion ? '◉ 움직임 줄이기 켬 — 끄기' : '○ 움직임 줄이기 켜기', 'menu-motion', () => {
        this.reduceMotion = !this.reduceMotion;
        this.host.store.setSettings({ reduceMotion: this.reduceMotion });
        document.documentElement.classList.toggle('reduce-motion', this.reduceMotion);
        toast(this.reduceMotion ? '움직임 줄이기 켬 — 박 애니메이션·깜빡임·부드러운 스크롤을 끕니다' : '움직임 줄이기 끔');
        this.closeOverlay();
        this.invalidate(true);
      }),
    ];
    items.unshift(btn('📋 목표·할 일', 'menu-briefing', () => this.openBriefing(false)));
    if (L.tutorial?.length) items.push(btn('? 안내 다시 보기', 'menu-tutorial', () => {
      // 메뉴를 닫고 안내를 다시 띄운 뒤 초점은 안내 주 버튼('다음')으로(7단계 E3-3) — 메뉴 버튼에 남아 Shift+Tab 으로 찾지 않게
      this.closeOverlay(false);
      this.replayTutorial();
      const t = this.tutorial?.mainButton() ?? null;
      (t && this.focusUsable(t) ? t : this.skipLink).focus({ preventScroll: true });
    }));
    const sols = this.host.solutions(L.id).filter((x) => x.expect === 'pass');
    for (const sol of sols) {
      items.push(
        btn(`📜 참조 해법 불러오기: ${sol.name}`, `menu-sol-${sol.id}`, () => {
          if (!window.confirm(`참조 해법 "${sol.name}"으로 계획을 바꿉니다. 지금 계획은 사라집니다. (스포일러)`)) return;
          this.closeOverlay();
          this.pause();
          s.setPlan(sol.plan, 1);
          s.goto(0);
          toast(`참조 해법 "${sol.name}"을 불러왔습니다 — 재생해 보세요`);
        }),
      );
    }
    items.push(btn('⌂ 처음 화면', 'menu-title', () => this.host.goTitle(), 'btn ghost'));
    items.push(btn('닫기', 'menu-close', () => this.closeOverlay(), 'btn ghost'));
    this.overlay(
      h(
        'div',
        { class: 'card menu-card', role: 'dialog', 'aria-label': '메뉴', 'data-testid': 'menu' },
        h('h2', null, '메뉴'),
        h('p', { class: 'muted small', 'data-testid': 'menu-keys' }, menuKeysText()),
        h('div', { class: 'col' }, items),
      ),
    );
  }

  openExport(): void {
    const s = this.session;
    const ta = h('textarea', { class: 'plan-text', rows: '6', readonly: true, 'aria-label': '현재 계획 JSON', 'data-testid': 'export-text' }) as HTMLTextAreaElement;
    ta.value = serializePlan(s.plan);
    const copy = h('button', { class: 'btn', type: 'button', 'data-testid': 'btn-copy' }, '복사');
    copy.addEventListener('click', async () => {
      ta.select();
      try {
        await navigator.clipboard.writeText(ta.value);
        toast('복사했습니다');
      } catch {
        try {
          document.execCommand('copy');
          toast('복사했습니다');
        } catch {
          toast('복사하지 못했습니다 — 글자를 직접 선택해 복사하세요');
        }
      }
    });
    const inp = h('textarea', { class: 'plan-text', rows: '6', placeholder: '여기에 계획 JSON 을 붙여 넣으세요', 'aria-label': '가져올 계획 JSON', 'data-testid': 'import-text' }) as HTMLTextAreaElement;
    const imp = h('button', { class: 'btn primary', type: 'button', 'data-testid': 'btn-import' }, '가져오기');
    const err = h('p', { class: 'err', role: 'alert' });
    imp.addEventListener('click', () => {
      try {
        const plan = parsePlan(inp.value);
        if (plan.levelId !== this.level.id) {
          if (this.host.levelExists(plan.levelId)) {
            this.host.startLevel(plan.levelId, { plan });
            return;
          }
          err.textContent = `알 수 없는 무대: ${plan.levelId}`;
          return;
        }
        this.closeOverlay();
        this.pause();
        s.setPlan(plan, 1);
        s.goto(0);
        toast(`계획을 가져왔습니다 (${plan.entries.length}개 행동)`);
      } catch (e) {
        err.textContent = `가져오기 실패: ${(e as Error).message}`;
      }
    });
    const close = h('button', { class: 'btn ghost', type: 'button' }, '닫기');
    close.addEventListener('click', () => this.closeOverlay());
    this.overlay(
      h(
        'div',
        { class: 'card', role: 'dialog', 'aria-label': '계획 내보내기와 가져오기', 'data-testid': 'export-panel' },
        h('h2', null, '계획 내보내기 / 가져오기'),
        h('label', null, '현재 계획 (복사용)'),
        ta,
        h('div', { class: 'row' }, copy),
        h('label', null, '가져오기'),
        inp,
        err,
        h('div', { class: 'row' }, imp, close),
      ),
    );
  }

  /**
   * 화면 진입 초점(O-17): 겹침 창(소개 카드)이 떠 있으면 그 창(창이 이미 초점을 가짐), 안내 카드가 있으면 그 주 버튼('다음'),
   * 없으면 '행동 바로 건너뛰기'. 초점이 BODY 로 남아 문서 맨 앞부터 Tab 을 다시 세지 않게 한다. 앱이 화면을 바꾼 직후 부른다.
   */
  focusEntry(): void {
    if (this.disposed) return;
    if (this.elOverlay.firstChild) return;
    const t = this.tutorial?.mainButton() ?? null;
    (t && this.focusUsable(t) ? t : this.skipLink).focus({ preventScroll: true });
  }

  // ───────────────────────────── 튜토리얼 ─────────────────────────────

  startTutorial(): void {
    const steps = this.level.tutorial;
    if (!steps?.length) return;
    this.tutorial?.finish(true);
    this.tutorial = new TutorialRunner(steps, {
      // 좁은 화면에서 '타임라인' 강조는 늘 보이는 미니 타임라인에(전체 타임라인으로 스크롤하면 스크린·도면이 밀려난다)
      focusEl: (f) => (f === 'timeline' && this.mode !== 'wide' ? this.mini.el : f ? this.panels[f] ?? null : null),
      visibleBottom: (r) => this.visibleBottomFor(r),
      cursor: () => this.session.cursor,
      cellName: (c) => cellLabel(this.level, c),
      // 지금 계획이 직접 예약 단계를 이미 만족하면 그 단계는 자동으로 넘긴다(G8-4)
      planSatisfied: (st) => plannedStepSatisfied(st, this.session.plan.entries),
      // 박 진행 단계('▶ 한 박' 강조·N박까지 진행)로 넘어가면 키보드 사용자의 초점을 '한 박'으로(6단계 D3)
      onStep: (st) => {
        if (this.lastKb && (st.focus === 'controls' || st.until.kind === 'beat')) this.focusStepNext = true;
        // 다시 그리기: 위 초점 이동과, 진행 버튼의 보류 표시(aria-disabled·title, E3-8)를 단계에 맞추기
        this.invalidate(true);
      },
      onDone: (_skipped, hadFocus) => {
        this.host.store.setTutorialDone(this.level.id);
        this.tutorial = null;
        this.invalidate(true);
        // 말풍선의 '건너뛰기'·'시작'을 키보드로 눌렀으면 초점을 행동 바(배우)로 — 본문으로 떨어지지 않게
        if (hadFocus) this.focusActionBar();
      },
    });
    if (this.root.isConnected) this.mountTutorialEl();
    requestAnimationFrame(() => this.tutorial?.position());
  }

  /**
   * 메뉴 '안내 다시 보기'(G8-4): 진행한 박이 있으면 0박으로 되감고 안내를 처음부터. 잠긴 박(퇴장 뒤)에서 '예약하세요' 단계에
   * 갇히지 않게 하고, 지금 계획이 이미 만족하는 예약 단계(옮기기 2레일·1열·연결·조정)는 안내가 자동으로 넘긴다.
   */
  private replayTutorial(): void {
    const s = this.session;
    const from = tutorialReplayFrom(s.cursor);
    if (from !== null) {
      this.pause();
      this.anim = null;
      this.inspect = null;
      s.goto(from);
      this.resultShown = false;
      this.failPanelBeat = null;
      toast(`${from}박으로 되감고 안내를 처음부터 봅니다 — 계획은 그대로`);
    }
    this.startTutorial();
  }

  // ───────────────────────────── QA 훅 ─────────────────────────────

  /** 판정 캐시에서 n박 보고서(필요하면 계산) */
  reportAt(n: number): BeatReport | undefined {
    this.session.ensure(n);
    return this.session.report(n);
  }

  scheduleAt(beat: number, actorId: ActorId, action: Action | null): void {
    this.session.schedule(beat, actorId, action);
    this.invalidate(true);
  }

  /** 무대 뒤 대상의 화면(client) 좌표 — QA 스크립트가 실제 탭 위치를 찾을 때 쓴다 */
  targetClientPoint(t: Target): { x: number; y: number } | null {
    const r = this.bsCanvas.getBoundingClientRect();
    const L = this.getLayout(Math.max(1, Math.round(r.width)), Math.max(1, Math.round(r.height)));
    const p = targetCenter(L, this.viewState().state, t);
    return p ? { x: r.left + p.x, y: r.top + p.y } : null;
  }

  /** 현재 무대 뒤에 강조된 후보 대상 */
  candidateTargets(): Target[] {
    const legal = this.legalNow();
    return this.selectedActor ? canvasTargets(this.level, legal, this.pick, this.visibleNow(legal)) : [];
  }

  shapeChar(actorId: ActorId): string {
    return SHAPE_CHAR[actorShape(this.level, actorId)];
  }
}
