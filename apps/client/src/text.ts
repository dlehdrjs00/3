/**
 * 초안 정리: 서버 정규화(canonical)와 같은 방향으로 입력칸 값을 맞춘다.
 * - 보이지 않는 문자(제로폭 등)는 지운다. 판정은 분석기 공개 API normalizeText 로 한다(목록을 따로 두지 않음).
 * - 공백류 연속은 공백 하나, 앞 공백은 지운다. 끝 공백 하나는 남긴다(다음 낱말을 이어 쓰는 중일 수 있음).
 * - 분해형 한글은 NFC 로 합친다.
 * IME 조합 중에는 부르지 않는다(조합이 깨진다).
 */
import { normalizeText } from '../../../packages/word-mass/src/analyzer/index.ts';

const invisibleCache = new Map<string, boolean>();
const WS_RE = /\s/u;

function isInvisible(ch: string): boolean {
  if (WS_RE.test(ch)) return false;
  let v = invisibleCache.get(ch);
  if (v === undefined) {
    v = normalizeText(ch).notices.includes('INVISIBLE_REMOVED');
    invisibleCache.set(ch, v);
  }
  return v;
}

export interface CleanResult {
  value: string;
  caret: number;
  removedInvisible: boolean;
  composedNfc: boolean;
  changed: boolean;
}

export function cleanDraft(value: string, caret: number): CleanResult {
  let out = '';
  let newCaret = -1;
  let removedInvisible = false;
  let i = 0;
  for (const ch of value) {
    if (newCaret < 0 && i >= caret) newCaret = out.length;
    i += ch.length;
    if (isInvisible(ch)) {
      removedInvisible = true;
      continue;
    }
    if (WS_RE.test(ch)) {
      if (out.length === 0 || out.endsWith(' ')) continue;
      out += ' ';
      continue;
    }
    out += ch;
  }
  if (newCaret < 0) newCaret = out.length;
  const nfc = out.normalize('NFC');
  const composedNfc = nfc !== out;
  if (composedNfc) newCaret = out.slice(0, newCaret).normalize('NFC').length;
  return { value: nfc, caret: newCaret, removedInvisible, composedNfc, changed: nfc !== value };
}

/** 커서 자리에 낱말을 넣을 때 앞뒤 띄어쓰기 */
const NO_SPACE_BEFORE = /^[.,?!~…)'"’”]/u;
const PUNCT_NEXT = /^[\s.,?!~…)'"’”]/u;

/**
 * 결과: value(새 값), [start,end) = 넣은 낱말 구간, caret = 넣은 뒤 커서.
 * at·removed·added = 편집 하나로 본 변화(옛 값의 [at, at+removed) 가 길이 added 인 글로 바뀜). 뜻 선택 위치를 옮길 때 쓴다.
 * 문장부호(?, ! 등)는 앞말에 붙인다: 커서 앞 공백을 지우고 붙인다("먹자 " + "?" → "먹자?").
 */
export function insertAt(
  value: string,
  caret: number,
  piece: string,
): { value: string; start: number; end: number; caret: number; at: number; removed: number; added: number } {
  const pos = Math.max(0, Math.min(caret, value.length));
  const attach = NO_SPACE_BEFORE.test(piece);
  const before = attach ? value.slice(0, pos).replace(/[ ]+$/u, '') : value.slice(0, pos);
  const after = value.slice(pos);
  const lead = !attach && before.length > 0 && !/\s$/u.test(before) && !/[('"‘“]$/u.test(before) ? ' ' : '';
  const trail = after.length > 0 && !PUNCT_NEXT.test(after) ? ' ' : '';
  const start = before.length + lead.length;
  const end = start + piece.length;
  const next = before + lead + piece + trail + after;
  return { value: next, start, end, caret: end + trail.length, at: before.length, removed: pos - before.length, added: lead.length + piece.length + trail.length };
}
