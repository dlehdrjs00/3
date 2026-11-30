/**
 * 미래 화면 상태 문구 (순수 함수 — test/future-status.test.ts). [담당: 클라이언트·UX]
 *  - 논문 작성: 실시간 해석 결과의 종류(금지/부정문/사전에 없음/후보)와 한 줄 안내·낭독 요약.
 *  - 심사서: missing 을 '부족한 근거(필수)'와 '정설까지 더 필요한 근거(선택)'로 가른다.
 */
import { NEGATION_NOTE, type ParseResult, type ReviewReport } from '@cage/game';
import type { SafeParse } from './draft.ts';

export type ParseKind = 'forbidden' | 'negation' | 'unknown' | 'candidates' | 'empty';

/** 해석 결과의 종류. 부정문은 파서가 후보 없이 unknown + NEGATION_NOTE 로 알린다 */
export function parseKind(r: ParseResult): ParseKind {
  if (r.forbidden.length > 0) return 'forbidden';
  if (r.candidates.length > 0) return 'candidates';
  if (r.unknown) return r.notes.includes(NEGATION_NOTE) ? 'negation' : 'unknown';
  return 'empty';
}

/** 해석 결과 아래 한 줄 안내(기호 + 글자). 금지 표현·후보는 따로 그리므로 null */
export function parseStatusLine(r: ParseResult): { sym: string; text: string } | null {
  const k = parseKind(r);
  if (k === 'negation') return { sym: '≠', text: '부정문 — 유물이 한 일을 주장하지 않아 후보를 내지 않습니다. 타일로 뜻을 확정하세요.' };
  if (k === 'unknown') return { sym: '?', text: '사전에 없는 표현 — 전시 제목으로 보존합니다. 타일로 뜻을 확정하세요.' };
  return null;
}

/** 화면 낭독기용 한 줄 요약(입력마다 전체를 읽지 않도록) */
export function parseSummary(p: SafeParse | null): string {
  if (!p) return '';
  if (!p.ok) return '사전 준비 중';
  const r = p.result;
  switch (parseKind(r)) {
    case 'forbidden':
      return `금지된 표현 ${r.forbidden.length}개 — 해석 후보 없음`;
    case 'candidates':
      return `해석 후보 ${r.candidates.length}개`;
    case 'negation':
      return '부정문 — 후보 없음';
    case 'unknown':
      return '사전에 없는 표현';
    default:
      return '';
  }
}

type Missing = ReviewReport['missing'][number];

/**
 * 심사서 missing 가르기.
 *  - 기각: 모두 '부족한 근거'(필수 — 이것이 없어서 기각됐다).
 *  - 승인: 승인 요건은 이미 채웠다. 남은 줄(예: 관련 출토 맥락 — 정설 요건)은 모두 '정설까지 더 필요한 근거(선택)'.
 */
export function missingGroups(r: Pick<ReviewReport, 'verdict' | 'missing'>): { required: Missing[]; optional: Missing[] } {
  const list = Array.isArray(r.missing) ? r.missing : [];
  return r.verdict === 'approved' ? { required: [], optional: [...list] } : { required: [...list], optional: [] };
}
