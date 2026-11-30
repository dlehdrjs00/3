/**
 * 거절·오류를 사람이 읽는 문구로. 서버가 준 한국어 message 를 먼저 쓰고, 코드별 행동 안내를 덧붙인다.
 * 거절 detail 형식(ARCHITECTURE 7장): 코드·구간·표제어 id 만 온다(원문 없음).
 */
import type { CommandOutcome } from '../../../packages/room-core/src/contracts.ts';
import type { CompiledDict, Shortage } from '../../../packages/word-mass/src/contracts.ts';
import { shortName } from './lex.ts';
import { TransportError } from './net.ts';

export interface Reason {
  code: string;
  /** 굵게 보일 첫 줄 */
  headline: string;
  /** 덧붙이는 행동 안내 */
  guidance: string;
  shortages?: Shortage[];
  /** 분석 오류 구간(canonical 기준) */
  errorSpans?: Array<{ code: string; start: number; end: number }>;
  /** 다시 분석해야 하는가(상대가 먼저 보냄 등) */
  reanalyze?: boolean;
  /** 뜻 선택을 지워야 하는가 */
  clearChoices?: boolean;
}

const GUIDE: Record<string, string> = {
  INSUFFICIENT: '모자란 낱말을 빼거나 다른 낱말로 바꿔 보세요. 상대가 그 낱말을 다시 쓰면 내 주머니로 돌아와요.',
  ANALYSIS_ERROR: '표시된 ! 칩을 눌러 고치거나 [낱말로 만들기]에서 골라 주세요.',
  SENSE_REQUIRED: '? 칩 아래에서 뜻을 골라 주세요.',
  SENSE_INVALID: '고른 뜻을 지웠어요. 다시 골라 주세요.',
  EMPTY_MESSAGE: '글을 쓰거나 [낱말로 만들기]로 골라 주세요.',
  ROOM_CLOSED: '대화가 끝나 더 보낼 수 없어요.',
  NOT_ACTIVE: '두 사람 모두 [시작]을 누르면 대화가 열려요.',
  NOT_LOBBY: '대화가 이미 시작되었어요.',
  PARTNER_MISSING: '초대 코드나 링크를 상대에게 보내 주세요.',
  UNKNOWN_LEXEME: '화면을 새로 고친 뒤 다시 해 주세요.',
  SIGNAL_ACTIVE: '지금 내민 손을 먼저 거둔 뒤 다시 내밀어 주세요.',
  NO_SIGNAL: '화면이 곧 최신 상태로 바뀌어요.',
  UNKNOWN_SEQ: '',
  INVALID_PAYLOAD: '화면을 새로 고친 뒤 다시 해 주세요.',
  ROOM_NOT_FOUND: '시작하지 않은 방은 6시간 뒤, 끝난 방은 24시간 뒤 지워져요.',
  ROOM_FULL: '두 사람이 이미 들어온 방이에요. 내가 들어갔던 기기라면 그 기기에서 열어 주세요.',
  BAD_KEY: '이 기기에 남은 좌석 정보가 맞지 않아요. 초대 코드로 새로 들어가 주세요.',
  REMATCH_EXISTS: '이미 열린 새 판에 들어가 주세요.',
  REMATCH_FORBIDDEN: '끝난 방에 앉아 있던 기기에서만 새 판을 열 수 있어요.',
  REMATCH_NOT_ENDED: '대화가 끝난 뒤에 새 판을 열 수 있어요.',
  INVALID_OPTIONS: '화면을 새로 고친 뒤 다시 해 주세요.',
  UNKNOWN_DICT: '화면을 새로 고친 뒤 다시 해 주세요.',
  DISCONNECTED: '연결이 돌아오면 다시 눌러 주세요.',
  CLOSED: '서버가 다시 켜지면 자동으로 이어져요.',
  INTERNAL: '잠시 뒤 다시 눌러 주세요.',
  NOT_BOUND: '잠시 뒤 다시 눌러 주세요.',
  WRONG_ROOM: '화면을 새로 고친 뒤 다시 해 주세요.',
  BAD_REQUEST: '화면을 새로 고친 뒤 다시 해 주세요.',
  BAD_JSON: '화면을 새로 고친 뒤 다시 해 주세요.',
  UNKNOWN_TYPE: '화면을 새로 고친 뒤 다시 해 주세요.',
  RELEASED: '',
};

const PARTNER_FIRST = '상대가 먼저 보냈어요. 바뀐 주머니로 다시 확인해 주세요.';
/** 같은 좌석의 다른 탭(또는 다른 기기)이 먼저 보내 버전이 바뀐 경우 */
const SELF_FIRST = '다른 탭에서 먼저 보냈어요. 바뀐 주머니로 다시 확인해 주세요.';
/** 미리보기 이동 내역이 서버 분석과 다를 때: 같은 글·같은 뜻 선택이면 화면 번들과 서버의 분석기·사전이 다를 때만 생긴다 */
const PREVIEW_DIFF_GUIDE = '화면의 사전이 서버와 다를 수 있어요. 새로 고침한 뒤 다시 확인해 주세요.';

export interface OutcomeContext {
  /** STALE_VERSION 직후 받은 새 뷰의 마지막 메시지를 내 좌석이 보냈는가(= 내 다른 탭이 먼저 보냄) */
  lastFromMe?: boolean;
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** 명령 거절 결과 → 문구 */
export function reasonFromOutcome(o: CommandOutcome, dict: CompiledDict | null, inActive = true, ctx: OutcomeContext = {}): Reason {
  const code = o.code ?? 'REJECTED';
  const msg = o.message ?? '요청이 거절되었어요.';
  const d = isObj(o.detail) ? o.detail : {};
  if (code === 'STALE_VERSION') {
    return {
      code,
      headline: inActive ? (ctx.lastFromMe ? SELF_FIRST : PARTNER_FIRST) : '방 상태가 바뀌었어요. 바뀐 내용을 확인한 뒤 다시 눌러 주세요.',
      guidance: msg,
      reanalyze: true,
    };
  }
  if (code === 'PREVIEW_MISMATCH') {
    return { code, headline: msg, guidance: PREVIEW_DIFF_GUIDE, reanalyze: true };
  }
  const r: Reason = { code, headline: msg, guidance: GUIDE[code] ?? '' };
  if (code === 'INSUFFICIENT' && Array.isArray(d.shortages)) {
    r.shortages = (d.shortages as Shortage[]).filter((s) => isObj(s) && typeof s.lexemeId === 'string');
    if (dict && r.shortages.length) {
      const list = r.shortages.map((s) => `${shortName(dict, s.lexemeId)}(필요 ${s.need} · 있음 ${s.have})`).join(', ');
      r.headline = `${msg} 모자란 낱말: ${list}`;
    }
  }
  if (code === 'ANALYSIS_ERROR' && Array.isArray(d.errors)) {
    r.errorSpans = (d.errors as Array<{ code: string; start: number; end: number }>).filter((e) => isObj(e));
    if (r.errorSpans.some((e) => e.code === 'TOO_LONG')) r.guidance = '글이 너무 길어요(200자까지). 줄여 주세요.';
  }
  if (code === 'SENSE_INVALID') r.clearChoices = true;
  if (code === 'SENSE_REQUIRED') r.reanalyze = true;
  return r;
}

/** 전송 계층 오류(TransportError) 또는 그 밖의 예외 → 문구 */
export function reasonFromError(e: unknown): Reason {
  if (e instanceof TransportError) {
    return { code: e.code, headline: e.message, guidance: GUIDE[e.code] ?? '잠시 뒤 다시 해 주세요.' };
  }
  return { code: 'INTERNAL', headline: '알 수 없는 오류가 났어요.', guidance: '잠시 뒤 다시 해 주세요.' };
}

export function reasonText(r: Reason): string {
  return r.guidance ? `${r.headline} ${r.guidance}` : r.headline;
}
