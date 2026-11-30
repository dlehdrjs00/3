/**
 * 한국어 메시지: 행동 설명·거부 사유.
 */
import type { Action, CellRef, ExitRef, LevelData, RejectReason } from './types';

/** '2레일·3열' (1부터 셈) */
export function cellLabel(level: LevelData | null, c: CellRef): string {
  void level;
  if (!c || typeof c.r !== 'number' || typeof c.c !== 'number') return '알 수 없는 칸';
  return `${c.r + 1}레일·${c.c + 1}열`;
}

/** 마지막 글자의 받침 여부(한글·숫자). 알 수 없으면 null */
function batchim(word: string): { has: boolean; rieul: boolean } | null {
  const t = word.trim();
  if (!t) return null;
  const ch = t[t.length - 1]!;
  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) {
    const jong = (code - 0xac00) % 28;
    return { has: jong !== 0, rieul: jong === 8 };
  }
  // 숫자: 영 일 이 삼 사 오 육 칠 팔 구
  const DIGIT: Record<string, [boolean, boolean]> = {
    '0': [true, false],
    '1': [true, true],
    '2': [false, false],
    '3': [true, false],
    '4': [false, false],
    '5': [false, false],
    '6': [true, false],
    '7': [true, true],
    '8': [true, true],
    '9': [false, false],
  };
  const d = DIGIT[ch];
  if (d) return { has: d[0], rieul: d[1] };
  return null;
}

/** 조사 붙이기: josa('집게', '을/를') → '집게를', josa('3열', '(으)로') → '3열로' */
export function josa(word: string, kind: '을/를' | '은/는' | '이/가' | '와/과' | '(으)로'): string {
  const b = batchim(word);
  if (!b) {
    const fallback: Record<string, string> = { '을/를': '을(를)', '은/는': '은(는)', '이/가': '이(가)', '와/과': '와(과)', '(으)로': '(으)로' };
    return word + fallback[kind];
  }
  switch (kind) {
    case '을/를':
      return word + (b.has ? '을' : '를');
    case '은/는':
      return word + (b.has ? '은' : '는');
    case '이/가':
      return word + (b.has ? '이' : '가');
    case '와/과':
      return word + (b.has ? '과' : '와');
    default:
      return word + (b.has && !b.rieul ? '으로' : '로');
  }
}

function isExitRef(x: CellRef | ExitRef): x is ExitRef {
  return typeof (x as ExitRef).exit === 'string';
}

function toolName(level: LevelData, id: string): string {
  return level.tools.find((t) => t.id === id)?.name ?? id;
}

function sourceName(level: LevelData, id: string): string {
  return level.wheels.find((w) => w.id === id)?.name ?? level.cues.find((c) => c.id === id)?.name ?? id;
}

function stepLabel(level: LevelData, s: CellRef | ExitRef): string {
  if (!s || typeof s !== 'object') return '알 수 없는 칸';
  if (isExitRef(s)) return level.exits.find((e) => e.id === s.exit)?.name ?? '출구';
  return cellLabel(level, s);
}

/** 한국어 한 줄 행동 설명 (형식이 깨진 행동도 예외 없이 문구를 돌려준다) */
export function describeAction(level: LevelData, a: Action): string {
  try {
    return describeActionUnsafe(level, a);
  } catch {
    return '알 수 없는 행동';
  }
}

function describeActionUnsafe(level: LevelData, a: Action): string {
  if (!a || typeof a !== 'object') return '알 수 없는 행동';
  switch (a.type) {
    case 'wait':
      return '대기';
    case 'perform':
      return '수동 연기';
    case 'handover':
      return '교대 — 마지막 수동 연기 뒤 손 떼기';
    case 'move': {
      const verb = a.gait === 'run' ? '달려서' : '걸어서';
      const path = (Array.isArray(a.path) ? a.path : []).map((s) => stepLabel(level, s)).join(' → ');
      const last = Array.isArray(a.path) ? a.path[a.path.length - 1] : undefined;
      if (last && isExitRef(last)) return `${verb} ${josa(path, '(으)로')} 퇴장`;
      return `${verb} ${josa(path, '(으)로')} 이동`;
    }
    case 'install':
      return `${josa(toolName(level, a.tool), '을/를')} ${cellLabel(level, a.cell)}에 설치`;
    case 'attach':
      return `${josa(toolName(level, a.tool), '을/를')} ${sourceName(level, a.source)}에 고정하고 ${toolName(level, a.actuator)}에 연결`;
    case 'tune':
      return `${josa(sourceName(level, a.wheel), '을/를')} ${josa(`주기 ${a.period}·위상 ${a.phase}`, '(으)로')} 조정`;
    case 'start':
      return `${sourceName(level, a.wheel)} 가동`;
    case 'stop':
      return `${sourceName(level, a.wheel)} 정지`;
    case 'shift':
      return `${josa(toolName(level, a.actuator), '을/를')} ${josa(cellLabel(level, a.cell), '(으)로')} 옮기기`;
    default:
      return '알 수 없는 행동';
  }
}

const REJECT_TEXT: Record<RejectReason, string> = {
  LOCKED: '마지막 배우가 퇴장해 무대 입력이 잠김',
  EXITED: '이미 퇴장한 배우',
  REQUIRED_BEAT_CONFLICT: '필수 박 — 작업과 연기를 동시에 예약할 수 없음',
  NOT_AT_POST: '역할 자리에 있지 않음',
  NOT_BOUND: '쥐고 있는 역할 소품이 없음',
  NOT_REQUIRED_BEAT: '이 박은 그 역할의 필수 박이 아님',
  OUT_OF_REACH: '손이 닿지 않음(한 칸 이내만)',
  NOT_ADJACENT: '이웃한 칸이 아님',
  BLOCKED: '막힌 칸',
  CELL_OCCUPIED: '다른 배우가 있거나 이번 박에 들어갈 칸',
  OUT_OF_GRID: '무대 밖 칸',
  NO_TOOL: '작업대에 그 도구가 없음',
  WRONG_TOOL_TYPE: '그 도구로는 할 수 없는 작업',
  CELL_HAS_DEVICE: '그 칸에 이미 장치가 있음',
  NO_SUCH_SOURCE: '그런 동력원이 없음',
  NO_SUCH_ACTUATOR: '설치된 작동기가 없음',
  ACTUATOR_ALREADY_LINKED: '그 작동기에는 이미 신호가 연결돼 있음',
  CAM_PERIOD_MISMATCH: '캠 주기와 바퀴 주기가 다름',
  CUE_NEEDS_LATCH: '기계식 큐에는 래치만 연결할 수 있음',
  BAD_PERIOD: '허용되지 않은 주기',
  BAD_PHASE: '위상은 0 이상, 주기 미만의 정수',
  FIXED_DEVICE: '무대 고정물은 옮길 수 없음',
  BAD_SHIFT: '같은 열의 다른 레일이나 같은 레일의 이웃 열로만 옮길 수 있음',
  BAD_PATH: '잘못된 이동 경로',
  STILL_BOUND: '역할 소품을 쥔 채로는 나갈 수 없음 — 먼저 교대',
  UNKNOWN_ACTOR: '알 수 없는 배우',
  BAD_ACTION: '할 수 없는 행동',
};

export function rejectMessage(reason: RejectReason): string {
  return REJECT_TEXT[reason] ?? '할 수 없는 행동';
}

/** 역할 소품을 쥔 배우의 퇴장 거부 문구 (R-5.10; 사유 코드 STILL_BOUND) */
export function boundExitMessage(roleName: string): string {
  return `${roleName} 역할 소품을 쥔 채로는 나갈 수 없음 — 먼저 ${roleName} 필수 박에 자리에서 교대해 손을 떼야 함`;
}
