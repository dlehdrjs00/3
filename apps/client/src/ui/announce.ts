/**
 * 중요한 상태 변화 알림 문장 (순수 함수 — 단위 테스트 대상). [담당: ux-tutorial]
 * 승인·기각·관문·되감기·연결 끊김을 화면 읽기 프로그램(aria-live)에 알린다.
 * 입력은 **활성 좌석 한 개의 뷰**뿐이다(본편에서 다른 좌석 뷰를 보지 않는다).
 */
import type { FutureView, GameView, PastView } from '@cage/game';
import type { ConnState } from '../net/roomClient.ts';

export interface Announcement {
  text: string;
  /** 즉시 끼어들어 알릴 것(assertive) */
  urgent: boolean;
}

function latestReviewTick(v: FutureView): { tick: number; paperId: string | null } {
  let best = { tick: -1, paperId: null as string | null };
  for (const p of v.papers) if (p.review && p.review.tick > best.tick) best = { tick: p.review.tick, paperId: p.id };
  return best;
}

function pastDiff(a: PastView, b: PastView): string[] {
  const out: string[] = [];
  if (a.reviewSignal.state !== b.reviewSignal.state) {
    if (b.reviewSignal.state === 'ritual') out.push('미래의 학설이 기각되었다 — 제의용 도구, 재검토 대기.');
    if (b.reviewSignal.state === 'approved' && b.grant) out.push(`학설 승인 — 기능 ${b.grant.icon} ${b.grant.name}이(가) 부여되었다. 현장 시험 시작.`);
  }
  if (b.trial.resets > a.trial.resets) out.push(`시험 되감기 — 시험 시작 상태로 돌아갔다(되감기 ${b.trial.resets}회).`);
  const ra = new Set(a.revealed.map((r) => r.kind));
  for (const r of b.revealed) if (!ra.has(r.kind)) out.push(`${r.label} 드러남: ${r.valueLabel}.`);
  return out;
}

function futureDiff(a: FutureView, b: FutureView): string[] {
  const out: string[] = [];
  const ra = latestReviewTick(a);
  const rb = latestReviewTick(b);
  if (rb.tick > ra.tick && rb.paperId) {
    const p = b.papers.find((x) => x.id === rb.paperId);
    const r = p?.review;
    if (r) {
      out.push(
        r.verdict === 'approved'
          ? `심사 승인${r.orthodox ? ' · 정설' : ''} — 「${p!.title || '제목 없음'}」을(를) 제출할 수 있다.`
          : `심사 기각 — 제의용 도구, 재검토 대기. 심사서의 부족한 근거: ${r.missing.map((m) => m.label).join(', ') || '사유 참고'}.`,
      );
    }
  }
  if (!a.grant && b.grant) out.push(`제출 완료 — 과거에게 ${b.grant.icon} ${b.grant.name} 기능이 부여되었다. 과거의 현장 시험 시작.`);
  if (b.pastStatus.trialResets > a.pastStatus.trialResets) out.push(`과거가 시험을 되감았다(되감기 ${b.pastStatus.trialResets}회).`);
  const staleA = new Set(a.papers.filter((p) => p.reviewStale).map((p) => p.id));
  const newlyStale = b.papers.filter((p) => p.reviewStale && !staleA.has(p.id));
  if (newlyStale.length) out.push('유물 버전이 올라 심사서가 낡았다 — 다시 심사가 필요하다.');
  return out;
}

/** 같은 좌석의 이전 뷰 → 새 뷰 변화 문장 (좌석이 다르면 비교하지 않는다) */
export function viewAnnouncement(prev: GameView | undefined, next: GameView | undefined): string | null {
  if (!prev || !next || prev.role !== next.role || prev.common.roomId !== next.common.roomId) return null;
  if (prev.common.version === next.common.version) return null;
  const out: string[] = [];
  const pc = prev.common.chapter;
  const nc = next.common.chapter;
  if (pc.id !== nc.id) {
    out.push(`${nc.title} 시작 — ${nc.place}, ${nc.timeOfDay}.`);
  } else if (pc.phase !== nc.phase) {
    if (nc.phase === 'gate') out.push(`관문 통과 — ${nc.title} 지층이 고착되었다. 결과는 이제 바꿀 수 없다.`);
    else if (nc.phase === 'ended') out.push('관문 통과 — 모든 지층이 고착되었다. 도록이 열렸다.');
    else if (pc.phase === 'trial' && nc.phase === 'review') out.push('가설 수정 요청 — 기능이 회수되고 시험 시작 지층으로 되돌아갔다.');
    else if (nc.phase === 'excavate') out.push('유물이 받침대에 올라 발굴대에 나타났다.');
  }
  if (prev.role === 'past' && next.role === 'past') out.push(...pastDiff(prev, next as PastView));
  if (prev.role === 'future' && next.role === 'future') out.push(...futureDiff(prev, next as FutureView));
  return out.length ? out.join(' ') : null;
}

const DOWN: ConnState[] = ['reconnecting', 'closed'];

/**
 * 방·좌석이 서버에서 사라졌음을 뜻하는 오류 코드 — 이 오류로 닫히면 '이어하기'로도 돌아갈 수 없다.
 * (세션은 이 코드로 끝난 좌석의 저장된 표를 지우고, 닫힘 안내를 새 방 만들기로 바꾼다)
 */
export const ROOM_GONE_CODES: ReadonlySet<string> = new Set(['bad_reconnect_key', 'room_not_found', 'room_expired']);

export function isRoomGone(code: string | null | undefined): boolean {
  return typeof code === 'string' && ROOM_GONE_CODES.has(code);
}

const ROOM_GONE_WHY: Record<string, string> = {
  room_not_found: '서버에 이 방이 없습니다(서버가 새로 켜졌거나 방이 정리됨).',
  room_expired: '방의 보관 기한이 지났습니다.',
  bad_reconnect_key: '이 좌석의 재접속 키가 더는 맞지 않습니다(방이 정리되었거나 좌석 키가 바뀜).',
};

/** 방이 사라졌을 때의 안내(토스트·배너 공통) */
export function roomGoneText(code: string | null | undefined): string {
  const why = (code && ROOM_GONE_WHY[code]) || '';
  return `${why ? `${why} ` : ''}방이 사라졌습니다 — 로비로 나가 새 방을 만드세요.`;
}

/** 연결이 닫혔을 때 화면 위쪽 배너 문장 — 마지막 오류가 방이 사라진 경우면 '이어하기' 대신 새 방을 권한다 */
export function closedNote(lastErrorCode?: string | null): string {
  if (isRoomGone(lastErrorCode)) return roomGoneText(lastErrorCode);
  return '연결이 끊겼다. 위쪽 ‘나가기’ 뒤 로비의 ‘이어하기’로 같은 좌석에 돌아올 수 있다.';
}

/** 연결 상태 변화 문장. lastErrorCode: 그 좌석의 마지막 오류 코드(방이 사라졌는지 가르는 데 쓴다) */
export function connAnnouncement(prev: ConnState | undefined, next: ConnState | undefined, lastErrorCode?: string | null): Announcement | null {
  if (!next || prev === next) return null;
  if (next === 'reconnecting') return { text: '연결이 끊겼다 — 다시 연결하는 중. 보낸 행동은 연결되면 같은 번호로 다시 전송된다.', urgent: true };
  if (next === 'closed') {
    // 이 알림 한 문장은 합니다체로 통일한다(뒤에 붙는 roomGoneText 가 합니다체 — 해라체 '닫혔다'와 섞지 않는다)
    if (isRoomGone(lastErrorCode)) return { text: `연결이 닫혔습니다 — ${roomGoneText(lastErrorCode)}`, urgent: true };
    return { text: '연결이 끊겼다. ‘나가기’ 뒤 로비의 ‘이어하기’로 같은 좌석에 돌아올 수 있다.', urgent: true };
  }
  if (next === 'open' && prev && DOWN.includes(prev)) return { text: '다시 연결되었다 — 최신 화면으로 갱신했다.', urgent: false };
  return null;
}

/** 상대 좌석 접속 변화(자기 뷰의 presence 만 본다 — 공개 메타데이터) */
export function presenceAnnouncement(prev: GameView | undefined, next: GameView | undefined): string | null {
  if (!prev || !next || prev.role !== next.role || next.common.practice) return null;
  const other = next.role === 'past' ? 'future' : 'past';
  const a = prev.common.presence[other];
  const b = next.common.presence[other];
  if (!b) return null;
  const name = other === 'past' ? '과거' : '미래';
  if (b.claimed && !a?.claimed) return `${name} 좌석에 상대가 들어왔다.`;
  if (a?.connected && !b.connected && b.claimed) return `${name} 좌석 연결이 끊겼다.`;
  if (a && !a.connected && b.connected) return `${name} 좌석이 다시 연결되었다.`;
  return null;
}
