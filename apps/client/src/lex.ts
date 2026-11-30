/**
 * 사전·표제어 이름·이동 내역 글자 만들기. 방마다 고정된 사전 버전(view.dictVersion)으로 고른다.
 */
import { analyze, formOptions, lexemeLabel } from '../../../packages/word-mass/src/analyzer/index.ts';
import { getCompiledDict, getDictDef } from '../../../packages/word-mass/src/dict/registry.ts';
import type { CompiledDict, DictDef, FormOption, MoveLine } from '../../../packages/word-mass/src/contracts.ts';

export { lexemeLabel };

/** 방의 사전(컴파일 캐시). 모르는 버전이면 null */
export function dictFor(version: string): CompiledDict | null {
  try {
    return getCompiledDict(version);
  } catch {
    return null;
  }
}

export function dictDefFor(version: string): DictDef | null {
  try {
    return getDictDef(version);
  } catch {
    return null;
  }
}

/** 화면용 짧은 이름: '저녁', '사과(과일)' */
export function shortName(dict: CompiledDict | DictDef, id: string): string {
  const lx = 'movingIds' in dict ? dict.moving.get(id) : dict.moving.find((m) => m.id === id);
  if (!lx) return id;
  return lx.senseLabel ? `${lx.headword}(${lx.senseLabel})` : lx.headword;
}

/** "저녁 1 · 먹다 1" (unit='개' 면 "저녁 1개 · 먹다 1개") */
export function formatMoves(dict: CompiledDict, moves: readonly MoveLine[], unit = ''): string {
  return moves.map((m) => `${shortName(dict, m.lexemeId)} ${m.count}${unit}`).join(' · ');
}

export function totalCount(moves: readonly MoveLine[]): number {
  return moves.reduce((s, m) => s + m.count, 0);
}

/** 본문(원문)을 키로 쓰는 캐시. 방 화면이 끝나거나 대화가 끝나면 clearOrderCache 로 비운다(원문이 메모리에 남지 않게) */
const orderCache = new Map<string, string[]>();

export function clearOrderCache(): void {
  orderCache.clear();
}

/**
 * 이동 내역을 문장에 처음 나온 순서로 정렬한다(장부는 id 순이지만 사람은 문장 순으로 읽는다).
 * 본문을 다시 분석해 위치를 찾고, 못 찾으면 원래 순서를 지킨다.
 */
export function orderMovesByText(dict: CompiledDict, text: string, moves: readonly MoveLine[]): MoveLine[] {
  if (moves.length < 2) return [...moves];
  const key = `${dict.version}|${text}`;
  let order = orderCache.get(key);
  if (!order) {
    order = [];
    try {
      const a = analyze(text, dict);
      for (const m of a.morphs) {
        const ids = m.lexemeId ? [m.lexemeId] : (m.candidates ?? []);
        for (const id of ids) if (!order.includes(id)) order.push(id);
      }
    } catch {
      order = [];
    }
    if (orderCache.size > 500) orderCache.clear();
    orderCache.set(key, order);
  }
  const pos = (id: string): number => {
    const i = (order as string[]).indexOf(id);
    return i < 0 ? 1e6 : i;
  };
  return [...moves].sort((a, b) => pos(a.lexemeId) - pos(b.lexemeId));
}

const formCache = new Map<string, FormOption[]>();

/** 빌더 선택지(분석으로 검증된 것만). 계산이 조금 무거워 캐시한다 */
export function formsOf(dict: CompiledDict, id: string): FormOption[] {
  const key = `${dict.version}|${id}`;
  let f = formCache.get(key);
  if (!f) {
    f = formOptions(dict, id);
    formCache.set(key, f);
  }
  return f;
}

/** 받침 유무로 조사 고르기: josa('하람', '이', '가') → '하람이' */
export function josa(word: string, withFinal: string, withoutFinal: string): string {
  const last = word.charCodeAt(word.length - 1);
  if (last >= 0xac00 && last <= 0xd7a3) {
    return word + ((last - 0xac00) % 28 !== 0 ? withFinal : withoutFinal);
  }
  return word + withoutFinal;
}

/** 남은 시간 mm:ss (음수는 00:00) */
export function mmss(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

/** 현지 시각(날짜 포함) */
export function localDateTime(ts: number): string {
  try {
    return new Date(ts).toLocaleString('ko-KR', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      weekday: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return new Date(ts).toString();
  }
}

export function localTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' });
  } catch {
    return '';
  }
}

/** 동형어 여부(뜻 이름이 있는 표제어) */
export function hasSense(dict: CompiledDict, id: string): boolean {
  return !!dict.moving.get(id)?.senseLabel;
}
