/**
 * 순수 원장 계산(서버 트랜잭션, 클라이언트 연습 모드, 미리보기 표시가 공유).
 * 소유: 팀장. 부수효과 없음. 음수 잔액은 만들 수 없다.
 *
 * 잔액(Pocket)은 표제어 id → 개수다. id는 사용자 입력에서 올 수 있으므로(ARCHITECTURE 9.1 S13)
 * - 잔액은 Object.hasOwn으로만 읽는다('constructor'·'toString'·'__proto__' 같은 Object.prototype 키를 잔액으로 보지 않는다).
 * - 이 파일이 만드는 잔액 객체는 null-prototype이다('__proto__' 키에 써도 프로토타입이 바뀌지 않는다).
 */
import {
  INITIAL_PER_SEAT,
  TOTAL_PER_LEXEME,
  otherSeat,
  type Analysis,
  type MoveLine,
  type Seat,
  type Shortage,
} from '../contracts.ts';

export type Pocket = Record<string, number>;
export interface Balances {
  A: Pocket;
  B: Pocket;
}

/** 프로토타입 없는 빈 주머니 */
function emptyPocket(): Pocket {
  return Object.create(null) as Pocket;
}

/** 주머니 사본(null-prototype, 자기 속성만) */
function copyPocket(p: Pocket): Pocket {
  const out = emptyPocket();
  for (const k of Object.keys(p)) out[k] = p[k];
  return out;
}

/**
 * Object.hasOwn. 클라이언트 빌드 대상(es2020, 예: iOS 15.4 미만 Safari)에 없을 수 있어 같은 뜻의
 * Object.prototype.hasOwnProperty.call로 대신한다(연습 모드·작성기 칩이 이 파일을 쓴다).
 */
const hasOwn: (o: object, k: PropertyKey) => boolean =
  typeof Object.hasOwn === 'function' ? Object.hasOwn : (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/** 주머니에서 표제어 잔액을 읽는다. 자기 속성이 아니면 undefined */
function own(p: Pocket, id: string): number | undefined {
  return hasOwn(p, id) ? p[id] : undefined;
}

export function initialBalances(movingIds: readonly string[]): Balances {
  const A: Pocket = emptyPocket();
  const B: Pocket = emptyPocket();
  for (const id of movingIds) {
    A[id] = INITIAL_PER_SEAT;
    B[id] = INITIAL_PER_SEAT;
  }
  return { A, B };
}

/** 같은 표제어가 여러 줄이면 합치고, 0 이하 줄은 버리고, id 오름차순으로 정렬한다. */
export function normalizeMoves(moves: readonly MoveLine[]): MoveLine[] {
  const acc = new Map<string, number>();
  for (const m of moves) {
    if (!Number.isInteger(m.count) || m.count <= 0) continue;
    acc.set(m.lexemeId, (acc.get(m.lexemeId) ?? 0) + m.count);
  }
  return [...acc.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([lexemeId, count]) => ({ lexemeId, count }));
}

export function sameMoves(a: readonly MoveLine[], b: readonly MoveLine[]): boolean {
  const x = normalizeMoves(a);
  const y = normalizeMoves(b);
  if (x.length !== y.length) return false;
  return x.every((m, i) => m.lexemeId === y[i].lexemeId && m.count === y[i].count);
}

/** 보낸 사람 잔액으로 전부 충당할 수 있는지. 하나라도 부족하면 부족 목록을 돌려준다. */
export function checkMoves(
  bal: Balances,
  from: Seat,
  moves: readonly MoveLine[],
): { ok: true } | { ok: false; shortages: Shortage[] } {
  const shortages: Shortage[] = [];
  for (const m of normalizeMoves(moves)) {
    const have = own(bal[from], m.lexemeId);
    if (have === undefined) {
      shortages.push({ lexemeId: m.lexemeId, need: m.count, have: 0 });
    } else if (have < m.count) {
      shortages.push({ lexemeId: m.lexemeId, need: m.count, have });
    }
  }
  return shortages.length ? { ok: false, shortages } : { ok: true };
}

/** 전부 충분할 때만 새 잔액을 돌려준다. 부족하면 예외(호출자는 먼저 checkMoves). */
export function applyMoves(bal: Balances, from: Seat, moves: readonly MoveLine[]): Balances {
  const check = checkMoves(bal, from, moves);
  if (!check.ok) throw new Error('INSUFFICIENT');
  const to = otherSeat(from);
  const next: Balances = { A: copyPocket(bal.A), B: copyPocket(bal.B) };
  for (const m of normalizeMoves(moves)) {
    next[from][m.lexemeId] -= m.count;
    next[to][m.lexemeId] = (own(next[to], m.lexemeId) ?? 0) + m.count;
  }
  return next;
}

/** 불변식: 모든 표제어 A+B === 총량, 음수 없음 */
export function invariantViolations(bal: Balances, movingIds: readonly string[]): string[] {
  const bad: string[] = [];
  for (const id of movingIds) {
    const a = own(bal.A, id);
    const b = own(bal.B, id);
    if (a === undefined || b === undefined || a < 0 || b < 0 || a + b !== TOTAL_PER_LEXEME) {
      bad.push(`${id}: A=${a} B=${b}`);
    }
  }
  return bad;
}

// ---------------------------------------------------------------------------
// 작성 중 상태 표시(원문 밑 칩): '무료' · '1개 사용' · '부족' · '뜻 선택' · '수정 필요'
// ---------------------------------------------------------------------------

export type MorphStatus = 'free' | 'use' | 'short' | 'sense' | 'error' | 'space';

export interface MorphAnnotation {
  index: number; // analysis.morphs 인덱스
  status: MorphStatus;
  /** 화면 글자(색 외에도 글자·형상으로 구별) */
  label: string;
  /** use/short일 때: 이 표제어를 이 메시지에서 몇 번째로 쓰는지(1부터) */
  ordinal?: number;
}

export const STATUS_LABEL: Record<MorphStatus, string> = {
  free: '무료',
  use: '1개 사용',
  short: '부족',
  sense: '뜻 선택',
  error: '수정 필요',
  space: '',
};

/** 기호(색맹·흑백에서도 구별): ○ 무료, ● 1개 사용, ✕ 부족, ? 뜻 선택, ! 수정 필요 */
export const STATUS_GLYPH: Record<MorphStatus, string> = {
  free: '○',
  use: '●',
  short: '✕',
  sense: '?',
  error: '!',
  space: '',
};

/**
 * 내 주머니 기준으로 각 형태의 상태를 붙인다.
 * 같은 표제어를 잔액보다 많이 쓰면 잔액을 넘는 차례부터 '부족'이다(전송 시 문장 전체 거절).
 */
export function annotate(analysis: Analysis, mine: Pocket): MorphAnnotation[] {
  const used = new Map<string, number>();
  return analysis.morphs.map((m, index) => {
    if (m.kind === 'space') return { index, status: 'space', label: '' };
    if (m.kind === 'free' || m.kind === 'punct') return { index, status: 'free', label: STATUS_LABEL.free };
    if (m.kind === 'ambiguous') return { index, status: 'sense', label: STATUS_LABEL.sense };
    if (m.kind === 'error') return { index, status: 'error', label: STATUS_LABEL.error };
    const id = m.lexemeId as string;
    const ordinal = (used.get(id) ?? 0) + 1;
    used.set(id, ordinal);
    const have = own(mine, id) ?? 0;
    const status: MorphStatus = ordinal <= have ? 'use' : 'short';
    return { index, status, label: STATUS_LABEL[status], ordinal };
  });
}
