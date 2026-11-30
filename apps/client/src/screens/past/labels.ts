/**
 * 과거 화면 문구·기호 (화면 전용). [담당: 과거·로비 UI 작업자]
 * 상태는 색만으로 구별하지 않는다 — 기호(형상)와 글자를 함께 쓴다.
 */
import type { Lighting, Phase, PastView, TraceLocation } from '@cage/game';

/** 행동 묶음 제목과 표시 순서 */
export const GROUP_META: Record<string, { title: string; symbol: string; order: number; note?: string }> = {
  advance: { title: '다음 장', symbol: '▶', order: 0 },
  function: { title: '기능 사용', symbol: '◈', order: 1, note: '엉뚱한 곳에 쓰면 오류가 아니라 낭비다. 막히면 되감기.' },
  debt: { title: '지난 지층의 빚', symbol: '⊖', order: 2 },
  stand: { title: '받침대', symbol: '⊓', order: 3, note: '올려 두면 미래가 이 물건을 파낸다.' },
  trace: { title: '흔적 남기기', symbol: '≈', order: 4, note: '흔적은 미래가 읽는 유일한 증거다.' },
  gate: { title: '관문 통과', symbol: '⊏⊐', order: 5 },
  trial: { title: '시험', symbol: '↺', order: 6 },
};
export const OTHER_GROUP = { title: '그 밖의 행동', symbol: '·', order: 9 };

export function groupMeta(group: string) {
  return GROUP_META[group] ?? OTHER_GROUP;
}

export const LIGHTING_TEXT: Record<Lighting, { symbol: string; text: string }> = {
  lamp: { symbol: '✺', text: '등잔 불빛 칸' },
  dark: { symbol: '☾', text: '어두운 칸' },
  dim: { symbol: '◑', text: '빛이 조금 드는 칸' },
  sun: { symbol: '☼', text: '햇빛 드는 칸' },
};

export const LOCATION_TEXT: Record<TraceLocation, string> = {
  inner: '안쪽',
  outer: '바깥',
  rim: '테두리',
  top: '윗면',
  face: '판면',
  side: '옆면',
};

export const PHASE_SYMBOL: Record<Phase, string> = {
  explore: '◇',
  excavate: '▽',
  review: '✎',
  trial: '▶',
  gate: '⊏⊐',
  ended: '▣',
};

export const SIGNAL_META: Record<PastView['reviewSignal']['state'], { symbol: string; title: string; tone: 'muted' | 'info' | 'warn' | 'good' }> = {
  none: { symbol: '○', title: '신호 없음', tone: 'muted' },
  pending: { symbol: '◔', title: '조사·작성 중', tone: 'info' },
  ritual: { symbol: '△', title: '기각 — 제의용 도구', tone: 'warn' },
  approved: { symbol: '✓', title: '학설 승인', tone: 'good' },
};

export const FEED_SYMBOL: Record<'info' | 'good' | 'warn' | 'bad', string> = {
  info: '◆',
  good: '✓',
  warn: '△',
  bad: '✕',
};

/** 어둠 단위 표시: ◼ 를 단위 수만큼 (많으면 숫자) */
export function darknessGlyph(n: number): string {
  if (n <= 0) return '';
  return n <= 3 ? '◼'.repeat(n) : `◼×${n}`;
}

/** 받침 있는 글자인지(조사 선택용) */
function hasBatchim(word: string): boolean {
  const ch = word.trim().slice(-1);
  const code = ch.charCodeAt(0);
  if (code < 0xac00 || code > 0xd7a3) return false;
  return (code - 0xac00) % 28 !== 0;
}

/** '으로/로' 선택 (ㄹ 받침은 '로') */
export function withRo(word: string): string {
  const ch = word.trim().slice(-1);
  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) {
    const jong = (code - 0xac00) % 28;
    if (jong === 0 || jong === 8) return `${word}로`;
    return `${word}으로`;
  }
  return `${word}(으)로`;
}

export function withEun(word: string): string {
  return hasBatchim(word) ? `${word}은` : `${word}는`;
}
